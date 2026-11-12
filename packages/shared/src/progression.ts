import type { RarityTier } from './types.ts';
import { TIER_XP } from './rarity.ts';

// ─── Fair-catch rules ───────────────────────────────────────────────────────
//
// Living next to an airport would otherwise mean an endless supply of easy catches.
// 1. Planes on the ground can't be caught at all (enforced in the API's `catchable`).
// 2. Low-altitude traffic (below LOW_ALTITUDE_FT, i.e. taking off or landing) is worth half.
// 3. Repeats: catching the same airline + type again on the same day pays less each time.

export const LOW_ALTITUDE_FT = 3000;
export const LOW_ALTITUDE_FACTOR = 0.5;
/** XP factor for the 1st, 2nd, 3rd+ catch of the same airline + type in one day. */
export const REPEAT_FACTORS = [1, 0.5, 0.25] as const;

export interface XpModifier {
  label: string;
  factor: number;
}

export interface CatchXp {
  base: number;
  xp: number;
  modifiers: XpModifier[];
}

/**
 * XP a catch is worth before the radar lock bonus.
 * `repeatsToday` = how many times this airline + type was already caught today.
 */
export function catchXp(
  plane: { tier: RarityTier; altitudeFt: number; onGround: boolean },
  repeatsToday: number,
): CatchXp {
  const base = TIER_XP[plane.tier];
  const modifiers: XpModifier[] = [];

  if (!plane.onGround && plane.altitudeFt < LOW_ALTITUDE_FT) {
    modifiers.push({ label: 'Airport traffic', factor: LOW_ALTITUDE_FACTOR });
  }
  const repeatFactor = REPEAT_FACTORS[Math.min(repeatsToday, REPEAT_FACTORS.length - 1)]!;
  if (repeatFactor < 1) {
    modifiers.push({ label: `Caught ${repeatsToday}× today`, factor: repeatFactor });
  }

  const xp = Math.max(1, Math.round(modifiers.reduce((x, m) => x * m.factor, base)));
  return { base, xp, modifiers };
}

/** Most the radar lock can multiply XP by (the no-miss bonus). The server caps claims at this. */
export const MAX_LOCK_BONUS = 1.5;

// ─── Pilot ranks ────────────────────────────────────────────────────────────

export interface Rank {
  title: string;
  minXp: number;
}

export const RANKS: Rank[] = [
  { title: 'Cadet', minXp: 0 },
  { title: 'Student Pilot', minXp: 100 },
  { title: 'Private Pilot', minXp: 300 },
  { title: 'Instrument Rated', minXp: 700 },
  { title: 'Commercial Pilot', minXp: 1500 },
  { title: 'First Officer', minXp: 3000 },
  { title: 'Captain', minXp: 6000 },
  { title: 'Chief Pilot', minXp: 12000 },
];

export interface RankProgress {
  level: number;
  rank: Rank;
  next: Rank | null;
  /** 0–1 progress toward the next rank (1 at max rank). */
  progress: number;
  xpToNext: number;
}

export function rankFor(xp: number): RankProgress {
  let i = 0;
  while (i + 1 < RANKS.length && xp >= RANKS[i + 1]!.minXp) i++;
  const rank = RANKS[i]!;
  const next = RANKS[i + 1] ?? null;
  const progress = next ? (xp - rank.minXp) / (next.minXp - rank.minXp) : 1;
  return { level: i + 1, rank, next, progress, xpToNext: next ? next.minXp - xp : 0 };
}
