import type { RarityTier } from '@tw/shared';
import { LOCK_RULES } from '../lib/radarLock.ts';

/**
 * The catch minigames. Each plane gets one (picked from its hex, so it's the same game every
 * time you see that plane). All of them end the same way: win and the plane is caught, or three
 * misses and it gets away. There's no dice roll after the game, so the game is the whole
 * challenge: commons are quick, and each tier up asks noticeably more.
 */
export type GameKind = 'radar' | 'tune' | 'waypoints';
export const GAME_KINDS: readonly GameKind[] = ['radar', 'tune', 'waypoints'] as const;

export interface MiniGameProps {
  tier: RarityTier;
  /** A mistake. The host counts them; three and the plane gets away. */
  onMiss: () => void;
  /** Locked on. */
  onWin: () => void;
}

/** Tune in: hold the needle inside a drifting band until the signal locks. */
export const TUNE: Record<RarityTier, { band: number; speed: number; hold: number }> = {
  common: { band: 0.15, speed: 0.9, hold: 2 },
  uncommon: { band: 0.135, speed: 1, hold: 2.2 },
  rare: { band: 0.12, speed: 1.1, hold: 2.4 },
  epic: { band: 0.105, speed: 1.25, hold: 2.6 },
  legendary: { band: 0.095, speed: 1.4, hold: 2.8 },
};
/** Seconds to lock before it counts as a miss and starts over. */
export const TUNE_LIMIT_S = 12;

/** Waypoints: tap the numbered points in order before time runs out. */
export const WAYPOINTS: Record<RarityTier, { count: number; seconds: number; drift: number }> = {
  common: { count: 4, seconds: 7, drift: 0 },
  uncommon: { count: 5, seconds: 7, drift: 0 },
  rare: { count: 5, seconds: 6.5, drift: 0.015 },
  epic: { count: 6, seconds: 7, drift: 0.025 },
  legendary: { count: 7, seconds: 8, drift: 0.035 },
};

export const GAME_INFO: Record<GameKind, { name: string; how: string }> = {
  radar: { name: 'Radar lock', how: 'Tap when the sweep is inside the green zone.' },
  tune: { name: 'Tune in', how: 'Drag the needle (or hold ← →) into the green band and keep it there until the signal locks.' },
  waypoints: { name: 'Waypoints', how: 'Tap the waypoints in order, starting at 1, before the time runs out.' },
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
  }
}

/** The game a plane gets: fixed per airframe, spread evenly over all three. */
export function gameFor(hex: string): GameKind {
  let h = 0;
  for (const ch of hex) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return GAME_KINDS[h % GAME_KINDS.length]!;
}
