import { bearingDeg, haversineKm, projectPosition } from '@tw/shared';
import { useEffect, useRef, useState } from 'react';
import type { FlightPose } from './flight.ts';

interface Landmark {
  id: number;
  title: string;
  extract: string;
  lat: number;
  lon: number;
  thumb: string | null;
}

export interface Caption {
  id: number;
  title: string;
  extract: string;
  thumb: string | null;
  where: string;
}

const CHECK_MS = 3000;
const CAPTION_MS = 12_000;
const MIN_GAP_MS = 16_000;

/**
 * "Window seat" narration: looks ahead along the flight path, fetches notable places
 * (Wikipedia via our API, cached), and announces the nearest new one with which side it's on.
 */
export function useNarrator(getPose: () => FlightPose | null, enabled: boolean, onNew?: () => void) {
  const [caption, setCaption] = useState<Caption | null>(null);
  const pool = useRef(new Map<number, Landmark>());
  const said = useRef(new Set<number>());
  const lastQuery = useRef<{ lat: number; lon: number } | null>(null);
  const lastSaidAt = useRef(0);
  const inFlight = useRef(false);
  const onNewRef = useRef(onNew);
  onNewRef.current = onNew;

  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(async () => {
      const pose = getPose();
      if (!pose || pose.onGround) return;
      // Look further ahead the higher you are: you can see further.
      const aheadKm = Math.min(16, Math.max(2, pose.altFt / 2400));
      const ahead = projectPosition(pose.lat, pose.lon, pose.heading, aheadKm / 1.852, 3600);

      const lq = lastQuery.current;
      if (!inFlight.current && (!lq || haversineKm(lq.lat, lq.lon, ahead.lat, ahead.lon) > 6)) {
        inFlight.current = true;
        lastQuery.current = ahead;
        try {
          const res = await fetch(`/api/landmarks?lat=${ahead.lat.toFixed(4)}&lon=${ahead.lon.toFixed(4)}`);
          const body = (await res.json()) as { items?: Landmark[] };
          for (const l of body.items ?? []) pool.current.set(l.id, l);
        } catch {
          // Narration is a bonus; ignore network hiccups.
        } finally {
          inFlight.current = false;
        }
      }

      const now = Date.now();
      if (now - lastSaidAt.current < MIN_GAP_MS) return;
      const reach = aheadKm + 8;
      let best: { l: Landmark; km: number } | null = null;
      for (const l of pool.current.values()) {
        if (said.current.has(l.id)) continue;
        const km = haversineKm(pose.lat, pose.lon, l.lat, l.lon);
        if (km > reach) continue;
        const score = km - (l.thumb ? 1.5 : 0);
        if (!best || score < best.km) best = { l, km: score };
      }
      if (!best) return;

      const l = best.l;
      said.current.add(l.id);
      lastSaidAt.current = now;
      const km = haversineKm(pose.lat, pose.lon, l.lat, l.lon);
      const rel = ((((bearingDeg(pose.lat, pose.lon, l.lat, l.lon) - pose.heading) % 360) + 540) % 360) - 180;
      const where = km < 1.5 ? 'Directly below' : Math.abs(rel) < 25 ? 'Just ahead' : rel < 0 ? 'On your left' : 'On your right';
      setCaption({ id: l.id, title: l.title, extract: l.extract, thumb: l.thumb, where });
      onNewRef.current?.();
    }, CHECK_MS);
    return () => clearInterval(id);
  }, [enabled, getPose]);

  // Captions clear themselves.
  useEffect(() => {
    if (!caption) return;
    const t = setTimeout(() => setCaption(null), CAPTION_MS);
    return () => clearTimeout(t);
  }, [caption]);

  return caption;
}
