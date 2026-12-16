import { useQuery } from '@tanstack/react-query';
import type { AircraftDetail, ChallengeDay, GameStreaksResponse, LeaderboardResponse, LiveResponse, GroundedResponse, LogbookResponse, PassportResponse, PerkLogResponse, PerksResponse, PilotHangarResponse, StatsResponse, LeaderboardPeriod } from '@tw/shared';
import { pilotId } from './pilot.ts';
import { escapeCount } from './escapes.ts';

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

/** Another pilot's best planes, for the leaderboard's hangar peek, by their leaderboard key (never a pilot id). */
export function usePilotHangar(key: string | null) {
  return useQuery({
    queryKey: ['pilot-hangar', key],
    queryFn: () => getJson<PilotHangarResponse>(`/api/pilots/peek/${key}/hangar`),
    enabled: key != null,
    staleTime: 60_000,
  });
}

/** Best win streak in each catch game and who has it (the Leaderboard's Game streaks). */
export function useGameStreaks(pilotId: string) {
  return useQuery({
    queryKey: ['game-streaks', pilotId],
    queryFn: () => getJson<GameStreaksResponse>(`/api/leaderboard/streaks?pilotId=${pilotId}`),
    staleTime: 60_000,
  });
}

export function useLeaderboard(period: LeaderboardPeriod, pilotId: string) {
  return useQuery({
    queryKey: ['leaderboard', period, pilotId],
    queryFn: () => getJson<LeaderboardResponse>(`/api/leaderboard?period=${period}&pilotId=${pilotId}`),
    refetchInterval: 30_000,
  });
}

export function useStats() {
  return useQuery({
    queryKey: ['stats'],
    queryFn: () => getJson<StatsResponse>('/api/stats'),
    refetchInterval: 30_000,
  });
}

/** Today's challenge for this pilot (the header's Today item). Catches update it straight away. */
export function useChallenge() {
  return useQuery({
    queryKey: ['challenge', pilotId()],
    queryFn: () => getJson<ChallengeDay>(`/api/pilots/${pilotId()}/challenge`),
    refetchInterval: 5 * 60_000,
    staleTime: 60_000,
  });
}

/** Your perk history, last 7 days (the Perks tab in Alerts; only fetched while it's open). */
export function usePerkLog(enabled: boolean) {
  return useQuery({
    queryKey: ['perk-log', pilotId()],
    queryFn: () => getJson<PerkLogResponse>(`/api/pilots/${pilotId()}/perk-log`),
    enabled,
    refetchInterval: enabled ? 30_000 : false,
  });
}

/** How you've done: games won and lost, and your perk record (the Hangar's Logbook). */
export function useLogbook(enabled = true) {
  return useQuery({
    queryKey: ['logbook', pilotId()],
    // This device's all-time count of planes that got away (they were only ever counted here), so the
    // server can work out how many got away before games were tracked.
    queryFn: () => getJson<LogbookResponse>(`/api/pilots/${pilotId()}/logbook?escaped=${escapeCount()}`),
    enabled,
  });
}

/** The Hangar's Airline passport. */
export function usePassport() {
  return useQuery({
    queryKey: ['passport', pilotId()],
    queryFn: () => getJson<PassportResponse>(`/api/pilots/${pilotId()}/passport`),
  });
}

/** Ground stops on you right now (a friend's Airlines perk): those airlines can't be caught. */
export function useGrounded() {
  return useQuery({
    queryKey: ['grounded', pilotId()],
    queryFn: () => getJson<GroundedResponse>(`/api/pilots/${pilotId()}/grounded`),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
}

/** Your record perks (Leaderboard): what you can use, and what's happened to you. */
export function usePerks() {
  return useQuery({
    queryKey: ['perks', pilotId()],
    queryFn: () => getJson<PerksResponse>(`/api/pilots/${pilotId()}/perks`),
    refetchInterval: 60_000,
  });
}
