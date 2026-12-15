import { PERKS } from './api.ts';
import { RANKS } from './progression.ts';
import { FASTER_ROOTS, REACH_BY_LEVEL_KM, ZONES_BY_LEVEL } from './zones.ts';

/**
 * What levels unlock besides zones and reach (2026-12-14, the user: "i also want to get things at
 * different levels that would make the game more interesting"). Every level from 2 to 30 unlocks at
 * least one thing; the full list is `unlocksAt`.
 *
 * - Faster rooting (zones.ts `FASTER_ROOTS`): moved zones catch rarer planes sooner. Server-checked.
 * - Daily challenge bonus: +25% from level 10, +50% from 24. Server-paid.
 * - Steady hands: a fourth miss before a plane gets away, from level 14.
 * - Wobble shield: a friend's wobble speeds your game up less: 25% from level 18, 10% from 29.
 * - Card finishes: your trading cards get an edge: silver (6), gold (13), prism (21), and black and
 *   gold at Tailwind Legend (30); from 28 every card shines like a legendary.
 */

const clampLevel = (level: number) => Math.min(Math.max(Math.round(level) || 1, 1), RANKS.length);

export const CHALLENGE_BONUS_LEVELS = [
  [10, 1.25],
  [24, 1.5],
] as const;
/** The daily challenge's XP multiplier at a level. */
export function challengeBonusFor(level: number): number {
  let m = 1;
  for (const [l, x] of CHALLENGE_BONUS_LEVELS) if (clampLevel(level) >= l) m = x;
  return m;
}

export const STEADY_HANDS_LEVEL = 14;
/** Misses before a plane gets away in a real catch. */
export const missesFor = (level: number) => (clampLevel(level) >= STEADY_HANDS_LEVEL ? 4 : 3);

export const WOBBLE_SHIELD_LEVELS = [
  [18, 1.25],
  [29, 1.1],
] as const;
/** How much faster a wobbled catch game runs for you. */
export function wobblePaceFor(level: number): number {
  let pace: number = PERKS.wobblePace;
  for (const [l, p] of WOBBLE_SHIELD_LEVELS) if (clampLevel(level) >= l) pace = p;
  return pace;
}

export type CardEdge = 'none' | 'silver' | 'gold' | 'prism' | 'legend';
export const CARD_EDGES: readonly (readonly [number, Exclude<CardEdge, 'none'>, string])[] = [
  [6, 'silver', 'Silver-edged cards'],
  [13, 'gold', 'Gold-edged cards'],
  [21, 'prism', 'Prism-edged cards'],
  [30, 'legend', 'Black and gold Legend cards'],
];
/** From this level every card shines like a legendary, whatever its rarity. */
export const FULL_SHINE_LEVEL = 28;
export interface CardFinish {
  edge: CardEdge;
  fullShine: boolean;
}
/** The finish on your trading cards at a level. */
export function cardFinishFor(level: number): CardFinish {
  const l = clampLevel(level);
  let edge: CardEdge = 'none';
  for (const [at, name] of CARD_EDGES) if (l >= at) edge = name;
  return { edge, fullShine: l >= FULL_SHINE_LEVEL };
}

const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
const hoursText = (h: number) => (h < 1 ? `${Math.round(h * 60)} minutes` : `${h} ${h === 1 ? 'hour' : 'hours'}`);
const shortHours = (h: number) => (h < 1 ? `${Math.round(h * 60)} MIN` : `${h} H`);
const pct = (x: number) => `${Math.round((x - 1) * 100)}%`;

export interface Unlock {
  /** What it is, in a few words ("A 4th detection zone"). */
  text: string;
  /** A short tag for the level ladder ("ZONE 4", "RARE 45 MIN"). */
  tag: string;
  kind: 'zone' | 'reach' | 'root' | 'challenge' | 'misses' | 'wobble' | 'finish';
}

/** Everything reaching a level unlocks. */
export function unlocksAt(level: number): Unlock[] {
  const l = clampLevel(level);
  if (l <= 1) return [];
  const i = l - 1;
  const out: Unlock[] = [];
  if (ZONES_BY_LEVEL[i]! > ZONES_BY_LEVEL[i - 1]!)
    out.push({ kind: 'zone', tag: `ZONE ${ZONES_BY_LEVEL[i]}`, text: `A ${ordinal(ZONES_BY_LEVEL[i]!)} detection zone` });
  if (REACH_BY_LEVEL_KM[i]! > REACH_BY_LEVEL_KM[i - 1]!)
    out.push({ kind: 'reach', tag: `${REACH_BY_LEVEL_KM[i]} KM`, text: `Zones up to ${REACH_BY_LEVEL_KM[i]} km from home` });
  for (const [at, tier, h] of FASTER_ROOTS)
    if (at === l) out.push({ kind: 'root', tag: `${tier} ${shortHours(h)}`.toUpperCase(), text: `Moved zones catch ${tier} planes after ${hoursText(h)}` });
  for (const [at, x] of CHALLENGE_BONUS_LEVELS)
    if (at === l) out.push({ kind: 'challenge', tag: `CHALLENGE +${pct(x)}`, text: `Daily challenge pays ${pct(x)} more XP` });
  if (l === STEADY_HANDS_LEVEL) out.push({ kind: 'misses', tag: '4 MISSES', text: 'Steady hands: 4 misses before a plane gets away' });
  for (const [at, p] of WOBBLE_SHIELD_LEVELS)
    if (at === l) out.push({ kind: 'wobble', tag: `WOBBLE ${pct(p)}`, text: `Wobble shield: wobbled games only ${pct(p)} faster` });
  if (l === FULL_SHINE_LEVEL) out.push({ kind: 'finish', tag: 'FULL SHINE', text: 'Full shine: every card shines like a legendary' });
  for (const [at, edge, name] of CARD_EDGES) if (at === l) out.push({ kind: 'finish', tag: edge === 'legend' ? 'LEGEND CARDS' : `${edge} EDGE`.toUpperCase(), text: name });
  return out;
}

/** The next level that unlocks something, and what (null at the top). */
export function nextUnlockAfter(level: number): { level: number; unlocks: Unlock[] } | null {
  for (let l = clampLevel(level) + 1; l <= RANKS.length; l++) {
    const u = unlocksAt(l);
    if (u.length) return { level: l, unlocks: u };
  }
  return null;
}
