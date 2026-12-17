import { AIRCRAFT_TYPES } from './aircraftTypes.ts';
import { isUsCarrier } from './rarity.ts';
import type { RarityTier } from './types.ts';

/**
 * The daily challenge (decided 2026-12-12): one goal a day for each pilot, picked from their
 * pilot id and the date, so everyone gets a different one and reloading never rerolls it. It completes
 * through normal catching and the server pays the bonus once. Every goal is checked only against what
 * a stored catch row holds (type, airline, rarity), so the server can verify it.
 */

/** What a challenge looks at in each of today's catches. */
export interface ChallengeCatch {
  typeCode: string | null;
  airlineIcao: string;
  tier: RarityTier;
}

interface ChallengeDef {
  id: string;
  text: string;
  need: number;
  reward: number;
  /** Progress from today's catches (capped at `need` by the caller). */
  progress: (catches: ChallengeCatch[]) => number;
}

const maker = (c: ChallengeCatch) => (c.typeCode ? AIRCRAFT_TYPES[c.typeCode]?.manufacturer : undefined);
const atLeast = (tier: RarityTier) => (c: ChallengeCatch) => TIER_ORDER.indexOf(c.tier) >= TIER_ORDER.indexOf(tier);
const TIER_ORDER: RarityTier[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
const distinct = (values: (string | null | undefined)[]) => new Set(values.filter(Boolean)).size;

/**
 * Harder since 2026-12-17 (the user: "the daily challenges are too easy, make them harder"): about
 * twice the old targets, with bigger rewards. Same goals in the same order, so the pick for a pilot
 * and day (an index into this list) doesn't change; only how much it asks.
 */
export const CHALLENGES: ChallengeDef[] = [
  { id: 'planes8', text: 'Catch 8 planes', need: 8, reward: 150, progress: (cs) => cs.length },
  { id: 'planes12', text: 'Catch 12 planes', need: 12, reward: 250, progress: (cs) => cs.length },
  { id: 'airbus5', text: 'Catch 5 Airbus planes', need: 5, reward: 200, progress: (cs) => cs.filter((c) => maker(c) === 'Airbus').length },
  { id: 'boeing5', text: 'Catch 5 Boeing planes', need: 5, reward: 200, progress: (cs) => cs.filter((c) => maker(c) === 'Boeing').length },
  {
    id: 'regional3',
    text: 'Catch 3 Embraer or Bombardier jets',
    need: 3,
    reward: 160,
    progress: (cs) => cs.filter((c) => maker(c) === 'Embraer' || maker(c) === 'Bombardier').length,
  },
  { id: 'types6', text: 'Catch 6 different plane types', need: 6, reward: 200, progress: (cs) => distinct(cs.map((c) => c.typeCode)) },
  { id: 'airlines5', text: 'Catch planes from 5 airlines', need: 5, reward: 200, progress: (cs) => distinct(cs.map((c) => c.airlineIcao)) },
  { id: 'uncommon3', text: 'Catch 3 uncommon or rarer planes', need: 3, reward: 180, progress: (cs) => cs.filter(atLeast('uncommon')).length },
  { id: 'rare2', text: 'Catch 2 rare or rarer planes', need: 2, reward: 280, progress: (cs) => cs.filter(atLeast('rare')).length },
  { id: 'foreign2', text: 'Catch 2 planes from airlines outside the US', need: 2, reward: 220, progress: (cs) => cs.filter((c) => !isUsCarrier(c.airlineIcao)).length },
  {
    id: 'widebody2',
    text: 'Catch 2 widebodies',
    need: 2,
    reward: 240,
    progress: (cs) => cs.filter((c) => Boolean(c.typeCode && AIRCRAFT_TYPES[c.typeCode]?.widebody)).length,
  },
];

/** FNV-1a: a small, stable string hash (the same on the server and in the browser). */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Today's challenges for one pilot. `day` is the local date, "YYYY-MM-DD". The first is the same one
 * every pilot has always had for the day; from level 29 there's a second, never the same goal
 * (levels.ts). From level 18 one of them can be rerolled once a day: `rerolled` is its slot (1 or 2,
 * 0 for none), and it gets a goal different from both of today's.
 */
export function dailyChallenges(pilotId: string, day: string, count = 1, rerolled = 0): ChallengeDef[] {
  const n = CHALLENGES.length;
  const at = (salt: string) => hash(`${pilotId}|${day}${salt}`) % n;
  const picks = [at('')];
  if (count > 1) {
    let i = at('|2');
    while (picks.includes(i)) i = (i + 1) % n;
    picks.push(i);
  }
  if (rerolled >= 1 && rerolled <= picks.length) {
    let i = at(`|r${rerolled}`);
    while (picks.includes(i)) i = (i + 1) % n;
    picks[rerolled - 1] = i;
  }
  return picks.map((i) => CHALLENGES[i]!);
}

/** How far along a challenge is, from today's catches. */
export function challengeProgress(c: ChallengeDef, catches: ChallengeCatch[]) {
  return { id: c.id, text: c.text, need: c.need, reward: c.reward, have: Math.min(c.need, c.progress(catches)) };
}
