import { projectPosition, type NearbyAircraft } from '@tw/shared';
import { useEffect, useMemo, useState } from 'react';

/** Don't extrapolate further than this past the last real position. */
const MAX_GLIDE_S = 30;

/**
 * Positions only arrive every ~10s, so planes would jump. Between updates we move each
 * plane along its track at its ground speed ("dead reckoning"), re-rendering once a second.
 */
export function useGlide(planes: NearbyAircraft[], intervalMs = 1000): NearbyAircraft[] {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);

  return useMemo(
    () =>
      planes.map((p) => {
        if (p.onGround || p.groundSpeedKt == null || p.trackDeg == null) return p;
        const seconds = Math.min(MAX_GLIDE_S, Math.max(0, (now - p.seenAt) / 1000));
        if (seconds === 0) return p;
        const { lat, lon } = projectPosition(p.lat, p.lon, p.trackDeg, p.groundSpeedKt, seconds);
        return { ...p, lat, lon };
      }),
    [planes, now],
  );
}
