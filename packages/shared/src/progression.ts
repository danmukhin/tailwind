import type { RarityTier } from './types.ts';
import { TIER_XP } from './rarity.ts';

// ─── Fair-catch rules ───────────────────────────────────────────────────────
//
// Living next to an airport would otherwise mean an endless supply of easy catches.
// 1. Planes on the ground can't be caught at all (enforced in the API's `catchable`).
// 2. Low-altitude traffic (below LOW_ALTITUDE_FT, i.e. taking off or landing) is worth half.
// 3. Repeats: catching the same airline + type again on the same day pays less each time.
// 4. Zone fairness: each detection zone carries an XP multiplier from where it was placed
//    (busy areas and airport corridors pay less, quiet areas a little more). See zones.ts.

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
  /** The part of the modifiers that is My Airport's boost, in percent (0 with none). */
  airportPct: number;
}

/**
 * XP a catch is worth before the radar lock bonus.
 * `repeatsToday` = how many times this airline + type was already caught today.
 */
export function catchXp(
  plane: { tier: RarityTier; altitudeFt: number; onGround: boolean },
  repeatsToday: number,
  /** Multiplier of the best active zone the plane is in (1 when unknown). */
  zoneFactor = 1,
  /** Your airport's boost on this plane, in percent (airportBoost in airportBoost.ts). */
  airportPct = 0,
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
  if (zoneFactor < 0.98) modifiers.push({ label: 'Busy zone', factor: zoneFactor });
  else if (zoneFactor > 1.02) modifiers.push({ label: 'Quiet zone bonus', factor: zoneFactor });
  if (airportPct > 0) modifiers.push({ label: `My Airport +${airportPct}%`, factor: 1 + airportPct / 100 });

  const xp = Math.max(1, Math.round(modifiers.reduce((x, m) => x * m.factor, base)));
  return { base, xp, modifiers, airportPct: Math.max(0, airportPct) };
}

/** Most the radar lock can multiply XP by (the no-miss bonus). The server caps claims at this. */
export const MAX_LOCK_BONUS = 1.5;

// ─── Pilot ranks ────────────────────────────────────────────────────────────

export interface Rank {
  title: string;
  minXp: number;
}

/**
 * 30 levels (2026-12-14, the user: "ive played for like a few days and im already almost at tailwind
 * legend", then "reorganize names overall", "30 levels is good, but i also want to get things at
 * different levels"). A pilot's career from the spotters' fence to Tailwind Legend. Every level
 * unlocks something (levels.ts): zones and reach (zones.ts), faster rooting, card finishes, a bigger
 * daily bonus, an extra miss, a wobble shield. The old 12 thresholds (100, 300, 700, 1,400, 2,300,
 * 3,600, 5,500, 8,000, 11,500, 16,000, 22,000 XP) are all still level boundaries, so at any XP you
 * have at least the zones and reach you had before.
 */
export const RANKS: Rank[] = [
  { title: 'Plane Spotter', minXp: 0 },
  { title: 'Ramp Rookie', minXp: 100 },
  { title: 'Student Pilot', minXp: 300 },
  { title: 'First Solo', minXp: 500 },
  { title: 'Private Pilot', minXp: 700 },
  { title: 'Night Rated', minXp: 1000 },
  { title: 'Instrument Rated', minXp: 1400 },
  { title: 'Multi-Engine', minXp: 1800 },
  { title: 'Commercial Pilot', minXp: 2300 },
  { title: 'Flight Instructor', minXp: 2900 },
  { title: 'Bush Pilot', minXp: 3600 },
  { title: 'Regional First Officer', minXp: 4500 },
  { title: 'Regional Captain', minXp: 5500 },
  { title: 'First Officer', minXp: 6700 },
  { title: 'Senior First Officer', minXp: 8000 },
  { title: 'Captain', minXp: 9600 },
  { title: 'Senior Captain', minXp: 11500 },
  { title: 'Widebody Captain', minXp: 13600 },
  { title: 'Long-Haul Captain', minXp: 16000 },
  { title: 'Check Captain', minXp: 19000 },
  { title: 'Chief Pilot', minXp: 22000 },
  { title: 'Test Pilot', minXp: 26000 },
  { title: 'Airshow Pilot', minXp: 31000 },
  { title: 'Record Breaker', minXp: 37000 },
  { title: 'Flying Ace', minXp: 44000 },
  { title: 'Ace of Aces', minXp: 52000 },
  { title: 'Sky Master', minXp: 62000 },
  { title: 'Stratosphere', minXp: 75000 },
  { title: 'Living Legend', minXp: 95000 },
  { title: 'Tailwind Legend', minXp: 120000 },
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

/**
 * Shoulder boards for 30 levels: stripes up to Captain (level 16, four), then silver stars (levels
 * 21–24), then gold stripes and stars (25–29), and at the top a gold board (Tailwind Legend).
 */
const STRIPES_BY_LEVEL = [0, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4];
const STARS_BY_LEVEL = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 1, 2, 3, 4, 5, 5];

export interface Insignia {
  stripes: number;
  stars: number;
  /** Gold stripes and stars (levels 25 and up). */
  gold: boolean;
  /** The gold board itself (the top level). */
  goldBoard: boolean;
}

export function insigniaFor(level: number): Insignia {
  const l = Math.min(Math.max(level, 1), RANKS.length);
  return { stripes: STRIPES_BY_LEVEL[l - 1]!, stars: STARS_BY_LEVEL[l - 1]!, gold: l >= 25, goldBoard: l >= RANKS.length };
}

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth'];

/**
 * What the next level adds to your shoulder board, in words: "your fourth stripe", "your first star",
 * "gold stripes", or just the rank's name when the board stays the same. Null at the top rank.
 */
export function nextInsigniaText(level: number): string | null {
  if (level >= RANKS.length) return null;
  const now = insigniaFor(level);
  const then = insigniaFor(level + 1);
  if (then.goldBoard && !now.goldBoard) return 'the gold board';
  if (then.gold && !now.gold) return 'gold stripes and your first gold star';
  if (then.stars > now.stars) return `your ${ORDINALS[then.stars - 1]} ${then.gold ? 'gold ' : ''}star`;
  if (then.stripes > now.stripes) return `your ${ORDINALS[then.stripes - 1]} stripe`;
  return RANKS[level]!.title;
}
