import { useQuery } from '@tanstack/react-query';
import type { IncomingResponse, RarityTier } from '@tw/shared';
import { IncomingIcon } from '../components/IncomingIcon.tsx';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router';
import { useToast } from '../components/Toaster.tsx';
import { TIER_HEX, TIER_LABEL } from './format.ts';
import { pilotId } from './pilot.ts';
import { useSpot } from './spot.tsx';

/** Rare-plane alert preferences, per browser. */
export interface AlertSettings {
  enabled: boolean;
  minTier: Exclude<RarityTier, 'common'>;
}

const KEY = 'tailwind.alerts.v1';
const DEFAULTS: AlertSettings = { enabled: true, minTier: 'rare' };
const listeners = new Set<() => void>();
let cache: AlertSettings | null = null;

function read(): AlertSettings {
  if (cache) return cache;
  try {
    cache = { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<AlertSettings>) };
  } catch {
    cache = DEFAULTS;
  }
  return cache;
}

export function setAlertSettings(patch: Partial<AlertSettings>) {
  cache = { ...read(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // Storage blocked: keep in memory.
  }
  listeners.forEach((l) => l());
}

export function useAlertSettings() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    read,
  );
}

/** Rare planes forecast to pass through one of your zones in the next 20 minutes. */
/**
 * Every plane (any rarity) forecast to fly into your zones in the next 20 minutes, soonest first.
 * Drives the countdown on the radar page when nothing is in your zones; always on, unlike alerts.
 */
export function useNextIntoZones(enabled: boolean) {
  const { spot } = useSpot();
  return useQuery({
    queryKey: ['incoming-all', spot?.lat.toFixed(3), spot?.lon.toFixed(3)],
    queryFn: async () => {
      const res = await fetch(`/api/alerts/incoming?lat=${spot!.lat}&lon=${spot!.lon}&minTier=common&pilotId=${pilotId()}`);
      if (!res.ok) throw new Error(`incoming → ${res.status}`);
      return (await res.json()) as IncomingResponse;
    },
    enabled: enabled && spot != null,
    refetchInterval: 10_000,
    placeholderData: (prev) => prev,
  });
}

export function useIncoming() {
  const { spot } = useSpot();
  const { enabled, minTier } = useAlertSettings();
  return useQuery({
    queryKey: ['incoming', spot?.lat.toFixed(3), spot?.lon.toFixed(3), minTier],
    queryFn: async () => {
      const res = await fetch(`/api/alerts/incoming?lat=${spot!.lat}&lon=${spot!.lon}&minTier=${minTier}&pilotId=${pilotId()}`);
      if (!res.ok) throw new Error(`incoming → ${res.status}`);
      return (await res.json()) as IncomingResponse;
    },
    enabled: enabled && spot != null,
    refetchInterval: 10_000,
    placeholderData: (prev) => prev,
  });
}

/** "in under a minute" / "in about 8 min" */
export const fmtEta = (s: number) => (s < 60 ? 'in under a minute' : `in about ${Math.round(s / 60)} min`);

/** Mount once (in App): shows a toast the first time each rare plane is forecast to come close. */
export function useRareAlertToasts() {
  const { spot } = useSpot();
  const { enabled } = useAlertSettings();
  const incoming = useIncoming();
  const { show } = useToast();
  const navigate = useNavigate();
  const announced = useRef(new Set<string>());

  // A new home means new forecasts; let planes be announced again there.
  useEffect(() => announced.current.clear(), [spot?.lat, spot?.lon]);

  useEffect(() => {
    if (!enabled) return;
    for (const a of incoming.data?.alerts ?? []) {
      if (announced.current.has(a.hex)) continue;
      announced.current.add(a.hex);
      show({
        id: `incoming-${a.hex}`,
        icon: IncomingIcon,
        accent: TIER_HEX[a.tier],
        title: `${TIER_LABEL[a.tier]} plane incoming`,
        body: (
          <>
            <span className="font-medium text-ink">
              {a.airlineName ?? a.callsign} {a.typeName}
            </span>{' '}
            {a.etaS === 0 ? 'is in your zone now.' : `should enter your zone ${fmtEta(a.etaS)}.`}
          </>
        ),
        action: { label: 'Show on map', onClick: () => navigate(`/map?plane=${a.hex}`) },
      });
    }
  }, [incoming.data, enabled, show, navigate]);
}

// ─── Seen alerts (so the bell's badge only counts new ones) ─────────────────

const SEEN_KEY = 'tailwind.alertsSeen.v1';
const seenListeners = new Set<() => void>();
let seenCache: Record<string, number> | null = null;

function readSeen(): Record<string, number> {
  if (seenCache) return seenCache;
  try {
    seenCache = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}') as Record<string, number>;
  } catch {
    seenCache = {};
  }
  return seenCache;
}

/** Mark these alerts as seen (opening the bell panel does this). Old entries are dropped. */
export function markAlertsSeen(hexes: string[]) {
  const now = Date.now();
  const next: Record<string, number> = {};
  for (const [hex, at] of Object.entries(readSeen())) if (now - at < 3 * 3600_000) next[hex] = at;
  for (const hex of hexes) next[hex] = now;
  seenCache = next;
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(next));
  } catch {
    // Storage blocked: remember for this page load only.
  }
  seenListeners.forEach((l) => l());
}

export function useSeenAlerts() {
  return useSyncExternalStore(
    (l) => {
      seenListeners.add(l);
      return () => seenListeners.delete(l);
    },
    readSeen,
    readSeen,
  );
}
