import { useQueryClient } from '@tanstack/react-query';
import { haversineKm, type HomeSource, type ZonesResponse } from '@tw/shared';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ensureRegistered, pilotId } from './pilot.ts';

/**
 * Your home: where you physically are (browser geolocation), or, if you won't share location,
 * a spot you pick on the map yourself. It's the center of the scope and map, and your detection
 * zones are placed relative to it. It's never a made-up location: no home until you give one.
 *
 * Kept on the server (rounded to ~1 km) and cached in this browser so pages open instantly.
 */
export interface Spot {
  id: 'home';
  label: string;
  lat: number;
  lon: number;
  source: HomeSource;
  /** Catches from a hand-picked home are flagged as remote. */
  isRemote: boolean;
}

export type LocateStatus = 'idle' | 'locating' | 'ok' | 'denied' | 'unavailable';

interface SpotContextValue {
  /** Null until we have a real location (GPS, or picked on the map). */
  spot: Spot | null;
  status: LocateStatus;
  /** Still locating after a few seconds: the browser may be waiting on a permission prompt. */
  slow: boolean;
  /** Why the last location request failed, in plain words (null when it worked). */
  locError: string | null;
  /** Where the device is right now (not rounded), for the "you are here" dot. */
  here: { lat: number; lon: number; accuracyM: number } | null;
  /** Ask the device where it is now: the position, or why it couldn't say. */
  locate: () => Promise<{ pos: { lat: number; lon: number } | null; error: string | null }>;
  /** Use a point picked on the map as home (server limits how often). Returns an error or null. */
  setHomeOnMap: (lat: number, lon: number) => Promise<string | null>;
  /** True when a catch should check where you are first (see `checkHere`). */
  needsCheck: () => Promise<boolean>;
  /**
   * Just before a catch: a fresh fix, saved as home as usual, and how far it is from the home you
   * had. Null when there's no fix (blocked, timed out): the catch goes ahead as before.
   */
  checkHere: () => Promise<{ movedKm: number; zonesAway: number } | null>;
}

const SpotContext = createContext<SpotContextValue | null>(null);
/** The startup sync with the server runs once per page load (dev mode mounts effects twice). */
let synced = false;
const KEY = 'tailwind.home.v1';
/** Ignore GPS wobble: only move home when you've really moved this far. */
const MOVE_KM = 1;
/** After this long without an answer, say what the browser may be waiting for. */
const SLOW_MS = 5_000;
/** A press that fails instantly still shows the button working for this long, so it's visibly tried. */
const MIN_TRY_MS = 700;
/**
 * A catch checks where you are first when the last fix is older than this (the user picked it,
 * 2026-12-16: phones pause the location watch in the background and never pick it back up, so you
 * could land in another city and still be catching at home). Only at the moment you catch, and only
 * if location is already allowed, so it never asks and never runs in the background.
 */
const STALE_MS = 60 * 60_000;
/** How long a catch waits for that fix before going ahead with the location it had. */
const CHECK_TIMEOUT_MS = 8_000;

/**
 * Shown while the browser still hasn't answered. Chrome often asks with a small icon in the
 * address bar instead of a popup, and waits (with no timeout) until you click it.
 */
export const WAITING_HINT =
  'Still waiting for the browser. If it didn’t ask you, click the location icon at the end of the address bar and choose Allow, or pick your home on the map.';

/** Turn a geolocation failure into what to actually do about it. */
function explain(err: GeolocationPositionError | null): string {
  if (!window.isSecureContext) {
    return 'Browsers only share location on secure (https) links. Open Tailwind with the link from npm run share, or pick your home on the map.';
  }
  if (!err) return 'This browser can’t share its location. Pick your home on the map instead.';
  if (err.code === err.PERMISSION_DENIED) {
    return 'Location is blocked for this site. Click the icon at the left end of the address bar, switch Location to Allow, and Tailwind will pick it up (on a phone, also check Settings > your browser > Location).';
  }
  if (err.code === err.POSITION_UNAVAILABLE) {
    return 'Your device couldn’t work out where it is. On Windows, turn on Settings > Privacy & security > Location, including “Let desktop apps access your location”. On a phone, turn on Location services.';
  }
  return 'Finding your location took too long. Check that location is on and try again.';
}

const toSpot = (h: { lat: number; lon: number; source: HomeSource }): Spot => ({
  id: 'home',
  label: h.source === 'gps' ? 'your location' : 'your home',
  lat: h.lat,
  lon: h.lon,
  source: h.source,
  isRemote: h.source === 'map',
});

function readCached(): Spot | null {
  try {
    const h = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { lat: number; lon: number; source: HomeSource } | null;
    return h ? toSpot(h) : null;
  } catch {
    return null;
  }
}

async function postHome(lat: number, lon: number, source: HomeSource): Promise<{ state?: ZonesResponse; error?: string }> {
  await ensureRegistered();
  const res = await fetch('/api/pilots/home', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pilotId: pilotId(), lat, lon, source }),
  });
  const data = (await res.json().catch(() => ({}))) as ZonesResponse & { error?: string };
  return res.ok ? { state: data } : { error: data.error ?? 'Could not save your home.' };
}

export function SpotProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [spot, setSpotState] = useState<Spot | null>(readCached);
  const [status, setStatus] = useState<LocateStatus>('idle');
  const [slow, setSlow] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);
  const [here, setHere] = useState<SpotContextValue['here']>(null);
  const spotRef = useRef(spot);
  spotRef.current = spot;
  const statusRef = useRef(status);
  statusRef.current = status;
  /** When the device last told us where it is (0: not this visit). */
  const lastFixAt = useRef(0);

  // Locating for a while: the browser is probably waiting on a permission prompt.
  useEffect(() => {
    setSlow(false);
    if (status !== 'locating') return;
    const t = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(t);
  }, [status]);

  const save = useCallback(
    (state: ZonesResponse | undefined) => {
      if (!state?.home) return;
      const next = toSpot(state.home);
      setSpotState(next);
      try {
        localStorage.setItem(KEY, JSON.stringify({ lat: next.lat, lon: next.lon, source: next.source }));
      } catch {
        // Storage blocked: the server still has it.
      }
      queryClient.setQueryData(['zones', pilotId()], state);
      void queryClient.invalidateQueries({ queryKey: ['live'] });
    },
    [queryClient],
  );

  // A fresh device position: save it as home if it's new or you've moved.
  const onPosition = useCallback(
    (pos: GeolocationPosition) => {
      setStatus('ok');
      setLocError(null);
      lastFixAt.current = Date.now();
      const { latitude: lat, longitude: lon } = pos.coords;
      setHere({ lat, lon, accuracyM: pos.coords.accuracy });
      const cur = spotRef.current;
      if (cur && cur.source === 'gps' && haversineKm(cur.lat, cur.lon, lat, lon) < MOVE_KM) return Promise.resolve(undefined);
      return postHome(lat, lon, 'gps')
        .then((r) => {
          save(r.state);
          return r.state;
        })
        .catch(() => undefined);
    },
    [save],
  );
  const onError = useCallback((err: GeolocationPositionError) => {
    setStatus(err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable');
    setLocError(explain(err));
  }, []);

  // Ask now: a quick network-based fix first, then GPS-grade accuracy if that fails (phones indoors).
  const locate = useCallback(async () => {
    if (!navigator.geolocation || !window.isSecureContext) {
      setStatus('unavailable');
      setLocError(explain(null));
      return { pos: null, error: explain(null) };
    }
    setStatus('locating');
    const started = Date.now();
    const ask = (highAccuracy: boolean, timeout: number) =>
      new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: highAccuracy, timeout, maximumAge: 0 }),
      );
    try {
      let pos: GeolocationPosition;
      try {
        pos = await ask(false, 10_000);
      } catch (err) {
        if ((err as GeolocationPositionError).code === 1) throw err;
        pos = await ask(true, 20_000);
      }
      onPosition(pos);
      return { pos: { lat: pos.coords.latitude, lon: pos.coords.longitude }, error: null };
    } catch (err) {
      // A blocked site fails instantly; without a beat of "trying", the press looks ignored.
      const wait = MIN_TRY_MS - (Date.now() - started);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      onError(err as GeolocationPositionError);
      return { pos: null, error: explain(err as GeolocationPositionError) };
    }
  }, [onPosition, onError]);

  // Location allowed later (from the address-bar icon or site settings): pick it up right away.
  useEffect(() => {
    let perm: PermissionStatus | undefined;
    let cancelled = false;
    navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((p) => {
        if (cancelled) return;
        perm = p;
        p.onchange = () => {
          if (p.state === 'granted' && statusRef.current !== 'locating') void locate();
        };
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (perm) perm.onchange = null;
    };
  }, [locate]);

  // On start: ask for the location, then follow it gently (only real moves update home).
  useEffect(() => {
    if (!navigator.geolocation || !window.isSecureContext) {
      setStatus('unavailable');
      setLocError(explain(null));
      return;
    }
    setStatus('locating');
    const id = navigator.geolocation.watchPosition(onPosition, onError, { enableHighAccuracy: false, timeout: 20_000, maximumAge: 5 * 60_000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [onPosition, onError]);

  // The server is the source of truth: pick up a home saved from another tab or device, and if
  // the server has lost ours (e.g. a reset database), send the one cached here back to it.
  useEffect(() => {
    if (synced) return;
    synced = true;
    void ensureRegistered()
      .then(() => fetch(`/api/zones?pilotId=${pilotId()}`))
      .then((r) => (r.ok ? (r.json() as Promise<ZonesResponse>) : undefined))
      .then(async (s) => {
        const cached = spotRef.current;
        if (s && !s.home && cached) return save((await postHome(cached.lat, cached.lon, cached.source)).state);
        save(s);
      })
      .catch(() => undefined);
  }, [save]);

  const setHomeOnMap = useCallback(
    async (lat: number, lon: number) => {
      const r = await postHome(lat, lon, 'map');
      if (r.error) return r.error;
      save(r.state);
      return null;
    },
    [save],
  );

  const needsCheck = useCallback(async () => {
    if (!navigator.geolocation || !window.isSecureContext) return false;
    if (Date.now() - lastFixAt.current < STALE_MS) return false;
    // Never a permission prompt in the middle of a catch: only when it's already allowed.
    const state = await navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((p) => p.state)
      .catch(() => undefined);
    return state ? state === 'granted' : spotRef.current?.source === 'gps';
  }, []);

  const checkHere = useCallback(async () => {
    const before = spotRef.current;
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: false, timeout: CHECK_TIMEOUT_MS, maximumAge: 60_000 }),
      );
      const state = await onPosition(pos);
      const { latitude: lat, longitude: lon } = pos.coords;
      return {
        movedKm: before ? haversineKm(before.lat, before.lon, lat, lon) : 0,
        // Zones left behind, out of reach of the new home (only known when home actually moved).
        zonesAway: state?.home ? state.zones.filter((z) => !z.inCoverage).length : 0,
      };
    } catch {
      return null;
    }
  }, [onPosition]);

  const value = useMemo(
    () => ({ spot, status, slow, locError, here, locate, setHomeOnMap, needsCheck, checkHere }),
    [spot, status, slow, locError, here, locate, setHomeOnMap, needsCheck, checkHere],
  );
  return <SpotContext.Provider value={value}>{children}</SpotContext.Provider>;
}

export function useSpot() {
  const ctx = useContext(SpotContext);
  if (!ctx) throw new Error('useSpot must be used inside SpotProvider');
  return ctx;
}
