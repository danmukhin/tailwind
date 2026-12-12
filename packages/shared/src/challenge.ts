import { AIRCRAFT_TYPES } from './aircraftTypes.ts';
import { isUsCarrier } from './rarity.ts';
import type { RarityTier } from './types.ts';

/**
 * The daily challenge (decided 2026-12-12): one small goal a day for each pilot, picked from their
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

export const CHALLENGES: ChallengeDef[] = [
  { id: 'planes3', text: 'Catch 3 planes', need: 3, reward: 60, progress: (cs) => cs.length },
  { id: 'planes5', text: 'Catch 5 planes', need: 5, reward: 120, progress: (cs) => cs.length },
  { id: 'airbus2', text: 'Catch 2 Airbus planes', need: 2, reward: 100, progress: (cs) => cs.filter((c) => maker(c) === 'Airbus').length },
  { id: 'boeing2', text: 'Catch 2 Boeing planes', need: 2, reward: 100, progress: (cs) => cs.filter((c) => maker(c) === 'Boeing').length },
  {
    id: 'regional',
    text: 'Catch an Embraer or Bombardier jet',
    need: 1,
    reward: 70,
    progress: (cs) => cs.filter((c) => maker(c) === 'Embraer' || maker(c) === 'Bombardier').length,
  },
  { id: 'types3', text: 'Catch 3 different plane types', need: 3, reward: 100, progress: (cs) => distinct(cs.map((c) => c.typeCode)) },
  { id: 'airlines3', text: 'Catch planes from 3 airlines', need: 3, reward: 100, progress: (cs) => distinct(cs.map((c) => c.airlineIcao)) },
  { id: 'uncommon', text: 'Catch an uncommon or rarer plane', need: 1, reward: 90, progress: (cs) => cs.filter(atLeast('uncommon')).length },
  { id: 'rare', text: 'Catch a rare or rarer plane', need: 1, reward: 150, progress: (cs) => cs.filter(atLeast('rare')).length },
  { id: 'foreign', text: 'Catch a plane from an airline outside the US', need: 1, reward: 120, progress: (cs) => cs.filter((c) => !isUsCarrier(c.airlineIcao)).length },
  {
    id: 'widebody',
    text: 'Catch a widebody',
    need: 1,
    reward: 130,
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

/** Today's challenge for one pilot. `day` is the local date, "YYYY-MM-DD". */
export function dailyChallenge(pilotId: string, day: string): ChallengeDef {
  return CHALLENGES[hash(`${pilotId}|${day}`) % CHALLENGES.length]!;
}

/** How far along today's challenge is, from today's catches. */
export function challengeProgress(pilotId: string, day: string, catches: ChallengeCatch[]) {
  const c = dailyChallenge(pilotId, day);
  return { id: c.id, text: c.text, need: c.need, reward: c.reward, have: Math.min(c.need, c.progress(catches)) };
}
