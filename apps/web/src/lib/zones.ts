import { useQuery, useQueryClient } from '@tanstack/react-query';
import { zoneReadyAt, type PlacementReport, type RarityTier, type Zone, type ZonesResponse } from '@tw/shared';
import { useCallback, useEffect, useState } from 'react';
import { ensureRegistered, pilotId } from './pilot.ts';

/** Your detection zones and what your level allows, from the server. */
export function useZones() {
  return useQuery({
    queryKey: ['zones', pilotId()],
    queryFn: async () => {
      await ensureRegistered();
      const res = await fetch(`/api/zones?pilotId=${pilotId()}`);
      if (!res.ok) throw new Error(`zones → ${res.status}`);
      return (await res.json()) as ZonesResponse;
    },
    refetchInterval: 60_000,
  });
}

async function send(method: string, path: string, body?: unknown) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as ZonesResponse & { error?: string };
  if (!res.ok) throw new Error(data.error ?? 'Something went wrong.');
  return data;
}

/** Fairness and placement rules for a proposed zone center (nothing is saved). */
export async function evaluatePlacement(lat: number, lon: number, zoneId?: number) {
  const res = await fetch('/api/zones/evaluate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pilotId: pilotId(), lat, lon, zoneId }),
  });
  if (!res.ok) throw new Error('Could not check that spot.');
  return (await res.json()) as PlacementReport;
}

/** Add / move / remove zones; each returns the new zone state and refreshes live data. */
export function useZoneActions() {
  const qc = useQueryClient();
  const apply = useCallback(
    (state: ZonesResponse) => {
      qc.setQueryData(['zones', pilotId()], state);
      void qc.invalidateQueries({ queryKey: ['live'] });
      void qc.invalidateQueries({ queryKey: ['incoming'] });
      return state;
    },
    [qc],
  );
  return {
    add: (lat: number, lon: number) => send('POST', '/api/zones', { pilotId: pilotId(), lat, lon }).then(apply),
    move: (id: number, lat: number, lon: number) => send('PATCH', `/api/zones/${id}`, { pilotId: pilotId(), lat, lon }).then(apply),
    remove: (id: number) => send('DELETE', `/api/zones/${id}?pilotId=${pilotId()}`).then(apply),
    /** Move every zone left outside your coverage to spots around your new home. */
    bringHome: () =>
      send('POST', '/api/zones/bring-home', { pilotId: pilotId() }).then((r) => {
        apply(r);
        return r as ZonesResponse & { moved: number; left: number };
      }),
  };
}

export const isActive = (z: Zone, now = Date.now()) => new Date(z.activeAt).getTime() <= now;

/** A wait as "12 min", "2 h 20 min" or "11 h". */
export function waitText(ms: number) {
  const min = Math.max(1, Math.ceil(ms / 60_000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

const ROOTING: readonly RarityTier[] = ['rare', 'epic', 'legendary'];

/**
 * Zones take root by rarity: after a move, rare planes need 1 h, epic 3 h, legendary 12 h (sooner at
 * higher levels: `FASTER_ROOTS`).
 * "Taking root: rare in 20 min · epic in 2 h 20 min · legendary in 11 h 20 min", or null once fully rooted.
 * Ticks every 30 s while something is still waiting.
 */
export function useRooting(z: Zone, level: number) {
  const [now, setNow] = useState(() => Date.now());
  const waiting = ROOTING.filter((t) => zoneReadyAt(z.activeAt, t, level) > now);
  useEffect(() => {
    if (waiting.length === 0) return;
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [waiting.length]);
  if (waiting.length === 0) return null;
  return `Taking root: ${waiting.map((t) => `${t} in ${waitText(zoneReadyAt(z.activeAt, t, level) - now)}`).join(' · ')}`;
}

/** "Active" or "Starts in 7 min", ticking every 15 s. */
export function useZoneStatus(z: Zone) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (isActive(z, now)) return;
    const id = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(id);
  }, [z, now]);
  const left = new Date(z.activeAt).getTime() - now;
  return left <= 0 ? 'Active' : `Starts in ${Math.max(1, Math.ceil(left / 60_000))} min`;
}
