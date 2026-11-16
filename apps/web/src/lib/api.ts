import { useQuery } from '@tanstack/react-query';
import type { AircraftDetail, LeaderboardResponse, LiveResponse, SkyNowResponse, SkyReportResponse, StatsResponse } from '@tw/shared';
import { pilotId } from './pilot.ts';

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path} → ${res.status}`);
  return res.json() as Promise<T>;
}

/**
 * Live airliners near a point, plus any inside your detection zones ("catchable" means inside
 * one of your active zones). Refreshes every 10s to match the collector's poll rate;
 * useGlide() animates planes smoothly in between.
 */
export function useLive(lat: number, lon: number, radiusKm: number, enabled = true) {
  return useQuery({
    queryKey: ['live', lat.toFixed(3), lon.toFixed(3), radiusKm],
    queryFn: () => getJson<LiveResponse>(`/api/live?lat=${lat}&lon=${lon}&radiusKm=${radiusKm}&pilotId=${pilotId()}`),
    enabled,
    refetchInterval: 10_000,
    placeholderData: (prev) => prev,
  });
}

/** One airframe's route, trail and history. Refreshes with the live data. */
export function useAircraft(hex: string | null) {
  return useQuery({
    queryKey: ['aircraft', hex],
    queryFn: () => getJson<AircraftDetail>(`/api/aircraft/${hex}`),
    enabled: Boolean(hex),
    refetchInterval: 10_000,
    placeholderData: (prev) => prev,
  });
}

export function useLeaderboard(period: 'week' | 'all', pilotId: string) {
  return useQuery({
    queryKey: ['leaderboard', period, pilotId],
    queryFn: () => getJson<LeaderboardResponse>(`/api/leaderboard?period=${period}&pilotId=${pilotId}`),
    refetchInterval: 30_000,
  });
}

/** Home Sky: planes over your home now, today's totals and recent passes. `homeKey` refetches when home moves. */
export function useSkyNow(homeKey: string) {
  return useQuery({
    queryKey: ['sky-now', homeKey],
    queryFn: () => getJson<SkyNowResponse>(`/api/sky/now?pilotId=${pilotId()}`),
    refetchInterval: 10_000,
    placeholderData: (prev) => prev,
  });
}

/** Home Sky report for local dates from..to (inclusive). */
export function useSkyReport(from: string, to: string, homeKey: string) {
  return useQuery({
    queryKey: ['sky-report', from, to, homeKey],
    queryFn: () => getJson<SkyReportResponse>(`/api/sky/report?pilotId=${pilotId()}&from=${from}&to=${to}`),
    refetchInterval: 60_000,
    placeholderData: (prev) => prev,
  });
}

export function useStats() {
  return useQuery({
    queryKey: ['stats'],
    queryFn: () => getJson<StatsResponse>('/api/stats'),
    refetchInterval: 30_000,
  });
}
