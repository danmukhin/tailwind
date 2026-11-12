import { useQuery } from '@tanstack/react-query';
import type { IncomingResponse, RarityTier } from '@tw/shared';
import { BellRing } from 'lucide-react';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router';
import { useToast } from '../components/Toaster.tsx';
import { fmtKm, TIER_HEX, TIER_LABEL } from './format.ts';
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

/** Rare planes forecast to pass within catch range of your spot in the next 20 minutes. */
export function useIncoming() {
  const { spot } = useSpot();
  const { enabled, minTier } = useAlertSettings();
  return useQuery({
    queryKey: ['incoming', spot.lat.toFixed(3), spot.lon.toFixed(3), minTier],
    queryFn: async () => {
      const res = await fetch(`/api/alerts/incoming?lat=${spot.lat}&lon=${spot.lon}&minTier=${minTier}`);
      if (!res.ok) throw new Error(`incoming → ${res.status}`);
      return (await res.json()) as IncomingResponse;
    },
    enabled,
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

  // A new spot means new forecasts; let planes be announced again there.
  useEffect(() => announced.current.clear(), [spot.id]);

  useEffect(() => {
    if (!enabled) return;
    for (const a of incoming.data?.alerts ?? []) {
      if (announced.current.has(a.hex)) continue;
      announced.current.add(a.hex);
      show({
        id: `incoming-${a.hex}`,
        icon: BellRing,
        accent: TIER_HEX[a.tier],
        title: `${TIER_LABEL[a.tier]} plane incoming`,
        body: (
          <>
            <span className="font-medium text-ink">
              {a.airlineName ?? a.callsign} {a.typeName}
            </span>{' '}
            should pass {fmtKm(a.minKm)} from {spot.label} {fmtEta(a.etaS)}.
          </>
        ),
        action: { label: 'Show on map', onClick: () => navigate(`/map?plane=${a.hex}`) },
      });
    }
  }, [incoming.data, enabled, show, navigate, spot.label]);
}
