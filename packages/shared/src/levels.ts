import { RANKS } from './progression.ts';
import { REACH_BY_LEVEL_KM, ZONES_BY_LEVEL } from './zones.ts';

/**
 * What levels unlock besides zones and reach (2026-12-14, the user: "i also want to get things at
 * different levels that would make the game more interesting"). Every level from 2 to 30 unlocks at
 * least one thing; the full list is `unlocksAt`. Nothing here changes how catching works (the user
 * turned down an extra miss, a wobble shield and faster rooting for moved zones: "the moved zones is
 * there for a reason"):
 *
 * - Daily challenge: +25% XP from level 10, +50% from 24; a reroll once a day from 18; a second
 *   challenge every day from 29. Server-paid.
 * - Radar skins: amber (12), night vision (20), blueprint (26). Picked in Settings.
 * - Leaderboard mark by your name, seen by friends: bronze (14), silver (22), gold (30).
 * - Card edges: silver (6), gold (13), prism (21), black and gold Legend cards (30); full shine on
 *   every card from 28.
 * - Card backs: logbook (16), gold (25).
 */

const clampLevel = (level: number) => Math.min(Math.max(Math.round(level) || 1, 1), RANKS.length);
/** The last entry of a [level, value] table reached at a level, or `none`. */
function reached<T>(table: readonly (readonly [number, T, ...unknown[]])[], level: number, none: T): T {
  let v = none;
  for (const [at, x] of table) if (clampLevel(level) >= at) v = x;
  return v;
}

// --- Daily challenge -------------------------------------------------------------------------

export const CHALLENGE_BONUS_LEVELS = [
  [10, 1.25],
  [24, 1.5],
] as const;
/** The daily challenge's XP multiplier at a level. */
export const challengeBonusFor = (level: number): number => reached<number>(CHALLENGE_BONUS_LEVELS, level, 1);
/** From this level you can swap today's challenge for another, once a day. */
export const CHALLENGE_REROLL_LEVEL = 18;
/** From this level you get two daily challenges. */
export const SECOND_CHALLENGE_LEVEL = 29;
export const challengesFor = (level: number) => (clampLevel(level) >= SECOND_CHALLENGE_LEVEL ? 2 : 1);
export const canRerollChallenge = (level: number) => clampLevel(level) >= CHALLENGE_REROLL_LEVEL;

// --- Radar skins -----------------------------------------------------------------------------

export type RadarSkin = 'classic' | 'amber' | 'night' | 'blueprint';
/** Every skin, the level it unlocks at and its name. Classic is everyone's from the start. */
export const RADAR_SKINS: readonly (readonly [number, RadarSkin, string])[] = [
  [1, 'classic', 'Classic'],
  [12, 'amber', 'Amber'],
  [20, 'night', 'Night vision'],
  [26, 'blueprint', 'Blueprint'],
];
export const radarSkinUnlocked = (skin: RadarSkin, level: number) => RADAR_SKINS.some(([at, s]) => s === skin && clampLevel(level) >= at);

// --- Leaderboard marks -----------------------------------------------------------------------

export type RankMark = 'none' | 'bronze' | 'silver' | 'gold';
export const RANK_MARKS: readonly (readonly [number, Exclude<RankMark, 'none'>, string])[] = [
  [14, 'bronze', 'Bronze wings by your name on the leaderboard'],
  [22, 'silver', 'Silver wings by your name on the leaderboard'],
  [30, 'gold', 'Gold wings by your name on the leaderboard'],
];
/** The mark friends see by your name. */
export const rankMarkFor = (level: number): RankMark => reached<RankMark>(RANK_MARKS, level, 'none');

// --- Cards -----------------------------------------------------------------------------------

export type CardEdge = 'none' | 'silver' | 'gold' | 'prism' | 'legend';
export const CARD_EDGES: readonly (readonly [number, Exclude<CardEdge, 'none'>, string])[] = [
  [6, 'silver', 'Silver-edged cards'],
  [13, 'gold', 'Gold-edged cards'],
  [21, 'prism', 'Prism-edged cards'],
  [30, 'legend', 'Black and gold Legend cards'],
];
export type CardBack = 'plain' | 'logbook' | 'gold';
export const CARD_BACKS: readonly (readonly [number, Exclude<CardBack, 'plain'>, string])[] = [
  [16, 'logbook', 'Logbook card backs'],
  [25, 'gold', 'Gold card backs'],
];
/** From this level every card shines like a legendary, whatever its rarity. */
export const FULL_SHINE_LEVEL = 28;
export interface CardFinish {
  edge: CardEdge;
  back: CardBack;
  fullShine: boolean;
}
/** The finish on your trading cards at a level. */
export function cardFinishFor(level: number): CardFinish {
  return {
    edge: reached<CardEdge>(CARD_EDGES, level, 'none'),
    back: reached<CardBack>(CARD_BACKS, level, 'plain'),
    fullShine: clampLevel(level) >= FULL_SHINE_LEVEL,
  };
}

// --- What each level unlocks ------------------------------------------------------------------

const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
const pct = (x: number) => `${Math.round((x - 1) * 100)}%`;

export interface Unlock {
  /** What it is, in a few words ("A 4th detection zone"). */
  text: string;
  /** A short tag for the level ladder ("ZONE 4", "AMBER RADAR"). */
  tag: string;
  kind: 'zone' | 'reach' | 'challenge' | 'radar' | 'mark' | 'finish' | 'back';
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
  for (const [at, x] of CHALLENGE_BONUS_LEVELS)
    if (at === l) out.push({ kind: 'challenge', tag: `CHALLENGE +${pct(x)}`, text: `Daily challenge pays ${pct(x)} more XP` });
  if (l === CHALLENGE_REROLL_LEVEL) out.push({ kind: 'challenge', tag: 'REROLL', text: 'Reroll the daily challenge, once a day' });
  if (l === SECOND_CHALLENGE_LEVEL) out.push({ kind: 'challenge', tag: '2 CHALLENGES', text: 'A second daily challenge, every day' });
  for (const [at, skin, name] of RADAR_SKINS)
    if (at === l) out.push({ kind: 'radar', tag: `${skin === 'night' ? 'NIGHT' : name.toUpperCase()} RADAR`, text: `${name} radar (pick it in Settings)` });
  for (const [at, mark, text] of RANK_MARKS) if (at === l) out.push({ kind: 'mark', tag: `${mark.toUpperCase()} WINGS`, text });
  if (l === FULL_SHINE_LEVEL) out.push({ kind: 'finish', tag: 'FULL SHINE', text: 'Full shine: every card shines like a legendary' });
  for (const [at, edge, name] of CARD_EDGES)
    if (at === l) out.push({ kind: 'finish', tag: edge === 'legend' ? 'LEGEND CARDS' : `${edge.toUpperCase()} EDGE`, text: name });
  for (const [at, back, name] of CARD_BACKS) if (at === l) out.push({ kind: 'back', tag: `${back.toUpperCase()} BACK`, text: name });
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
