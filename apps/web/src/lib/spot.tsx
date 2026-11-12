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
  /** Ask for the device location again (e.g. after the user allowed it). */
  locate: () => void;
  /** Use a point picked on the map as home (server limits how often). Returns an error or null. */
  setHomeOnMap: (lat: number, lon: number) => Promise<string | null>;
}

const SpotContext = createContext<SpotContextValue | null>(null);
/** The startup sync with the server runs once per page load (dev mode mounts effects twice). */
let synced = false;
const KEY = 'tailwind.home.v1';
/** Ignore GPS wobble: only move home when you've really moved this far. */
const MOVE_KM = 1;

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
  const spotRef = useRef(spot);
  spotRef.current = spot;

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
      const { latitude: lat, longitude: lon } = pos.coords;
      const cur = spotRef.current;
      if (cur && cur.source === 'gps' && haversineKm(cur.lat, cur.lon, lat, lon) < MOVE_KM) return;
      void postHome(lat, lon, 'gps').then((r) => save(r.state));
    },
    [save],
  );
  const onError = useCallback((err: GeolocationPositionError) => {
    setStatus(err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable');
  }, []);

  const locate = useCallback(() => {
    if (!navigator.geolocation) return setStatus('unavailable');
    setStatus('locating');
    navigator.geolocation.getCurrentPosition(onPosition, onError, { enableHighAccuracy: false, timeout: 15_000, maximumAge: 60_000 });
  }, [onPosition, onError]);

  // On start: ask for the location, then follow it gently (only real moves update home).
  useEffect(() => {
    if (!navigator.geolocation) return setStatus('unavailable');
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

  const value = useMemo(() => ({ spot, status, locate, setHomeOnMap }), [spot, status, locate, setHomeOnMap]);
  return <SpotContext.Provider value={value}>{children}</SpotContext.Provider>;
}

export function useSpot() {
  const ctx = useContext(SpotContext);
  if (!ctx) throw new Error('useSpot must be used inside SpotProvider');
  return ctx;
}
