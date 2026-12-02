import { useQuery } from '@tanstack/react-query';
import { COLLECTION_SETS, type ProgressResponse } from '@tw/shared';
import { useEffect, useState } from 'react';
import { ensureRegistered, pilotId } from './pilot.ts';

/** Your progress on every collection set, from the server. */
export function useProgress() {
  return useQuery({
    queryKey: ['progress', pilotId()],
    queryFn: async () => {
      await ensureRegistered();
      const res = await fetch(`/api/pilots/${pilotId()}/progress`);
      if (!res.ok) throw new Error(`progress → ${res.status}`);
      return (await res.json()) as ProgressResponse;
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}

/** A clock that ticks every `ms`, for countdowns. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export const setById = (id: string) => COLLECTION_SETS.find((s) => s.id === id)!;
