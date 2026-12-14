import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { AirportBoardEntry, AirportPeek, AirportState, PieceId } from '@tw/shared';
import { ensureRegistered, pilotId } from './pilot.ts';

/**
 * My Airport's data (2026-12-13). The airport lives on the server, so it follows the pilot to every
 * device; building and parking go through it and come back as the whole new state.
 */
const key = () => ['airport', pilotId()] as const;

export function useAirport() {
  return useQuery({
    queryKey: key(),
    queryFn: async (): Promise<AirportState> => {
      const res = await fetch(`/api/pilots/${pilotId()}/airport`);
      if (!res.ok) throw new Error(`airport → ${res.status}`);
      return (await res.json()) as AirportState;
    },
    staleTime: 30_000,
    // Uncollected cash is worked out on the server; refetch now and then so a left-open page stays honest.
    refetchInterval: 5 * 60_000,
  });
}

async function post(path: string, body: unknown): Promise<{ state?: AirportState; error?: string }> {
  await ensureRegistered();
  try {
    const res = await fetch(`/api/pilots/${pilotId()}/airport/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as AirportState & { error?: string };
    if (!res.ok) return { error: data.error ?? 'That didn’t work. Try again.' };
    return { state: data };
  } catch {
    return { error: 'No connection. Try again.' };
  }
}

/** Build or upgrade, park or clear, and collect: each returns an error to show, or null when it worked. */
export function useAirportActions() {
  const qc = useQueryClient();
  const apply = (r: { state?: AirportState; error?: string }) => {
    if (r.state) qc.setQueryData(key(), r.state);
    return r.error ?? null;
  };
  return {
    build: async (plot: string, piece: PieceId) => apply(await post('build', { plot, piece })),
    park: async (spot: string, catchId: number | null) => apply(await post('park', { spot, catchId })),
    collect: async () => apply(await post('collect', {})),
  };
}

/**
 * Uncollected cash, ticking up live between server reads: what the server said, plus the airport's
 * $/hour since then, up to the cap. Whole dollars, like the server.
 */
export function usePending(data: AirportState | undefined): { amount: number; full: boolean } {
  const [now, setNow] = useState(() => Date.now());
  const rate = data?.sim.cashPerHour ?? 0;
  useEffect(() => {
    if (!data || rate <= 0) return;
    // Tick about once per dollar, at most once a second.
    const every = Math.max(1000, Math.min(60_000, 3_600_000 / rate));
    const t = window.setInterval(() => setNow(Date.now()), every);
    return () => window.clearInterval(t);
  }, [data, rate]);
  if (!data) return { amount: 0, full: false };
  const hours = Math.max(0, (now - new Date(data.pendingAt).getTime()) / 3_600_000);
  const amount = Math.floor(Math.min(data.pending + rate * hours, data.pendingCap));
  return { amount, full: data.pendingCap > 0 && amount >= data.pendingCap };
}

/** The Airports board: everyone's airport, busiest first. */
export function useAirportBoard(enabled: boolean) {
  return useQuery({
    queryKey: ['airport-board', pilotId()],
    queryFn: async (): Promise<AirportBoardEntry[]> => {
      const res = await fetch(`/api/airports/leaderboard?pilotId=${pilotId()}`);
      if (!res.ok) throw new Error(`airport board → ${res.status}`);
      return (await res.json()) as AirportBoardEntry[];
    },
    enabled,
    staleTime: 60_000,
  });
}

/** A read-only look at someone's airport, by its board key. */
export function useAirportPeek(key: string | null) {
  return useQuery({
    queryKey: ['airport-peek', key],
    queryFn: async (): Promise<AirportPeek> => {
      const res = await fetch(`/api/airports/${key}`);
      if (!res.ok) throw new Error(`airport peek → ${res.status}`);
      return (await res.json()) as AirportPeek;
    },
    enabled: key != null,
    staleTime: 60_000,
  });
}
