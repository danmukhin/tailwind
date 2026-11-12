import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BOOSTS,
  COLLECTION_SETS,
  LURE_CHANCE_BONUS,
  RUSH_HOUR_XP,
  xpBonuses,
  type BoostKind,
  type Bounty,
  type NearbyAircraft,
  type ProgressResponse,
} from '@tw/shared';
import { Clock, Rocket } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useToast } from '../components/Toaster.tsx';
import { ensureRegistered, pilotId } from './pilot.ts';
import { useSpot } from './spot.tsx';

/** Your sets, mastery, boosts and today's events, from the server. */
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

/** Legendary planes in your coverage right now: worth double while they're around. */
export function useBounties(enabled = true) {
  return useQuery({
    queryKey: ['bounties', pilotId()],
    queryFn: async () => {
      const res = await fetch(`/api/events/bounties?pilotId=${pilotId()}`);
      if (!res.ok) throw new Error(`bounties → ${res.status}`);
      return ((await res.json()) as { bounties: Bounty[] }).bounties;
    },
    enabled,
    refetchInterval: 30_000,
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

/** Is a timed boost running, and until when. */
export function useActiveBoost(kind: BoostKind) {
  const active = useProgress().data?.active.find((a) => a.kind === kind);
  const now = useNow(5000);
  const endsAt = active ? new Date(active.endsAt).getTime() : 0;
  return endsAt > now ? endsAt : null;
}

/** Use a boost. Returns an error message, or null. */
export function useActivateBoost() {
  const queryClient = useQueryClient();
  const { show } = useToast();
  const [busy, setBusy] = useState<BoostKind | null>(null);
  const activate = useCallback(
    async (kind: BoostKind): Promise<string | null> => {
      setBusy(kind);
      try {
        const res = await fetch('/api/boosts/activate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pilotId: pilotId(), kind }),
        });
        const data = (await res.json().catch(() => ({}))) as ProgressResponse & { error?: string };
        if (!res.ok) return data.error ?? 'That boost could not be used.';
        queryClient.setQueryData(['progress', pilotId()], data);
        if (kind === 'quick-settle') void queryClient.invalidateQueries({ queryKey: ['zones'] });
        void queryClient.invalidateQueries({ queryKey: ['live'] });
        show({ id: `boost-${kind}-${Date.now()}`, icon: Rocket, title: `${BOOSTS[kind].name} on`, body: BOOSTS[kind].effect + '.' });
        return null;
      } catch {
        return 'Can’t reach the server.';
      } finally {
        setBusy(null);
      }
    },
    [queryClient, show],
  );
  return { activate, busy };
}

/** What catching this plane is worth right now on top of its base XP, and the catch-chance lure. */
export function useCatchBonus(plane: Pick<NearbyAircraft, 'tier' | 'typeCode' | 'airlineIcao'>) {
  const { spot } = useSpot();
  const tailwind = useActiveBoost('tailwind') != null;
  const lure = useActiveBoost('lure') != null;
  const now = useNow(30_000);
  const { factor, bonuses } = xpBonuses(plane, { now, homeLon: spot?.lon ?? null, tailwind });
  return { factor, bonuses, lure: lure ? LURE_CHANCE_BONUS : 0 };
}

export const setById = (id: string) => COLLECTION_SETS.find((s) => s.id === id)!;

/** Tell the pilot when rush hour starts while the app is open. */
export function useEventToasts() {
  const progress = useProgress().data;
  const now = useNow(15_000);
  const { show } = useToast();
  const shown = useRef<string | null>(null);
  const rush = progress?.events.rushHour;
  useEffect(() => {
    if (!rush?.active || now >= rush.end) return;
    const key = String(rush.start);
    if (shown.current === key) return;
    shown.current = key;
    show({
      id: `rush-${key}`,
      icon: Clock,
      title: 'Rush hour is on',
      body: `Every catch is worth ×${RUSH_HOUR_XP} XP until ${new Date(rush.end).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`,
      durationMs: 12_000,
    });
  }, [rush, now, show]);
}
