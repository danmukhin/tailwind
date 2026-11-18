import type { GuideAirport } from '@tw/shared';
import { useEffect, useState } from 'react';

/** One airport's map from the API (cached there; the first ever load can take up to a minute). */
export function useAirport(iata: string) {
  const [data, setData] = useState<GuideAirport | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setData(null);
    setError(null);
    // Always check with the server (a 304 when unchanged), so a rebuilt map is never hidden by an old copy.
    fetch(`/api/guide/airports/${iata}`, { cache: 'no-cache' })
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error((body as { error?: string }).error ?? `Couldn't load ${iata}`);
        return body as GuideAirport;
      })
      .then((d) => live && setData(d))
      .catch((e: Error) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [iata]);
  return { data, error };
}
