import type { RarityTier } from '@tw/shared';
import { LOCK_RULES } from '../lib/radarLock.ts';

/**
 * The catch minigames. Each plane gets one (picked from its hex, so it's the same game every
 * time you see that plane). All of them end the same way: a lock (then the catch roll) or three
 * misses (it gets away). Rarer planes make each game a little harder, never punishing.
 */
export type GameKind = 'radar' | 'tune' | 'waypoints' | 'squawk';
export const GAME_KINDS: readonly GameKind[] = ['radar', 'tune', 'waypoints', 'squawk'] as const;

export interface MiniGameProps {
  tier: RarityTier;
  /** A mistake. The host counts them; three and the plane gets away. */
  onMiss: () => void;
  /** Locked on. */
  onWin: () => void;
}

/** Tune in: hold the needle inside a drifting band until the signal locks. */
export const TUNE: Record<RarityTier, { band: number; speed: number; hold: number }> = {
  common: { band: 0.24, speed: 0.55, hold: 1.4 },
  uncommon: { band: 0.21, speed: 0.65, hold: 1.6 },
  rare: { band: 0.18, speed: 0.75, hold: 1.8 },
  epic: { band: 0.15, speed: 0.9, hold: 2 },
  legendary: { band: 0.13, speed: 1, hold: 2.2 },
};
/** Seconds to lock before it counts as a miss and starts over. */
export const TUNE_LIMIT_S = 14;

/** Waypoints: tap the numbered points in order before time runs out. */
export const WAYPOINTS: Record<RarityTier, { count: number; seconds: number; drift: number }> = {
  common: { count: 4, seconds: 8, drift: 0 },
  uncommon: { count: 5, seconds: 8, drift: 0 },
  rare: { count: 5, seconds: 7, drift: 0 },
  epic: { count: 6, seconds: 8, drift: 0.025 },
  legendary: { count: 7, seconds: 9, drift: 0.035 },
};

/** Squawk: memorize a transponder code (digits 0 to 7), then key it in. */
export const SQUAWK: Record<RarityTier, { length: number; showMs: number }> = {
  common: { length: 3, showMs: 2200 },
  uncommon: { length: 4, showMs: 2200 },
  rare: { length: 4, showMs: 1700 },
  epic: { length: 5, showMs: 2000 },
  legendary: { length: 5, showMs: 1600 },
};

export const GAME_INFO: Record<GameKind, { name: string; how: string }> = {
  radar: { name: 'Radar lock', how: 'Tap when the sweep is inside the coral zone.' },
  tune: { name: 'Tune in', how: 'Drag the needle (or hold ← →) into the coral band and keep it there until the signal locks.' },
  waypoints: { name: 'Waypoints', how: 'Tap the waypoints in order, starting at 1, before the time runs out.' },
  squawk: { name: 'Squawk', how: 'Remember the code while it shows, then key it in.' },
};

/** One line on how hard this game is for this rarity. */
export function gameSummary(kind: GameKind, tier: RarityTier): string {
  switch (kind) {
    case 'radar':
      return LOCK_RULES[tier].summary;
    case 'tune':
      return `Hold the signal for ${TUNE[tier].hold} s.`;
    case 'waypoints':
      return `${WAYPOINTS[tier].count} waypoints in ${WAYPOINTS[tier].seconds} s${WAYPOINTS[tier].drift ? ', and they drift' : ''}.`;
    case 'squawk':
      return `A ${SQUAWK[tier].length}-digit code, shown for ${(SQUAWK[tier].showMs / 1000).toFixed(1)} s.`;
  }
}

/** The game a plane gets: fixed per airframe, spread evenly over all four. */
export function gameFor(hex: string): GameKind {
  let h = 0;
  for (const ch of hex) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return GAME_KINDS[h % GAME_KINDS.length]!;
}
