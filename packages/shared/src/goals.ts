import { isUsCarrier } from './rarity.ts';
import type { RarityTier } from './types.ts';

/**
 * Longer goals on top of catching: collection sets, type mastery, boosts and events.
 * Pure rules, shared by the API (which enforces them) and the web app (which shows them).
 */

// ─── Boosts ─────────────────────────────────────────────────────────────────

export type BoostKind = 'lure' | 'tailwind' | 'quick-settle';
export const BOOST_KINDS: readonly BoostKind[] = ['lure', 'tailwind', 'quick-settle'] as const;

/** Catch-chance points a Lure adds (the 97% cap still applies). */
export const LURE_CHANCE_BONUS = 0.15;
/** XP multiplier while a Tailwind boost runs. */
export const TAILWIND_XP = 1.5;
/** How long a timed boost runs. */
export const BOOST_MINUTES = 30;

export const BOOSTS: Record<BoostKind, { name: string; effect: string; timed: boolean }> = {
  lure: { name: 'Lure', effect: `+${Math.round(LURE_CHANCE_BONUS * 100)} points catch chance for ${BOOST_MINUTES} min`, timed: true },
  tailwind: { name: 'Tailwind', effect: `×${TAILWIND_XP} XP on every catch for ${BOOST_MINUTES} min`, timed: true },
  'quick-settle': { name: 'Quick settle', effect: 'Pending zones start catching right away', timed: false },
};

/** Boosts a pilot gets with their first catch, to try them out. */
export const WELCOME_BOOSTS: BoostKind[] = ['lure', 'tailwind'];
/** Every this many days in a row with a catch earns a Tailwind. */
export const STREAK_BOOST_EVERY = 3;

// ─── Collection sets ────────────────────────────────────────────────────────

export interface SetMember {
  label: string;
  /** Type designators or airline ICAO codes that count as this member. */
  codes: string[];
}

export interface CollectionSet {
  id: string;
  name: string;
  description: string;
  /** What members are matched against. 'foreign-airline' counts any non-US airline. */
  by: 'type' | 'airline' | 'foreign-airline';
  members: SetMember[];
  /** How many members complete the set. */
  need: number;
  reward: { xp: number; boost: BoostKind };
}

const m = (label: string, ...codes: string[]): SetMember => ({ label, codes: codes.length ? codes : [label] });

export const COLLECTION_SETS: CollectionSet[] = [
  {
    id: 'big-four',
    name: 'The big four',
    description: 'One plane from each of the largest US airlines.',
    by: 'airline',
    members: [m('American', 'AAL'), m('Delta', 'DAL'), m('United', 'UAL'), m('Southwest', 'SWA')],
    need: 4,
    reward: { xp: 100, boost: 'tailwind' },
  },
  {
    id: '737-generations',
    name: '737 generations',
    description: 'Boeing’s workhorse, from the 737-700 to the MAX.',
    by: 'type',
    members: [m('737-700', 'B737'), m('737-800', 'B738'), m('737-900', 'B739'), m('737 MAX 8', 'B38M'), m('737 MAX 9', 'B39M')],
    need: 5,
    reward: { xp: 150, boost: 'lure' },
  },
  {
    id: 'a320-family',
    name: 'A320 family',
    description: 'Airbus’s single-aisle jets, classic and neo.',
    by: 'type',
    members: [m('A319', 'A319', 'A19N'), m('A320', 'A320'), m('A321', 'A321'), m('A320neo', 'A20N'), m('A321neo', 'A21N')],
    need: 5,
    reward: { xp: 150, boost: 'lure' },
  },
  {
    id: 'regional',
    name: 'Regional jets',
    description: 'The small jets that connect smaller cities to the hubs.',
    by: 'type',
    members: [m('CRJ-200', 'CRJ2'), m('CRJ-700', 'CRJ7'), m('CRJ-900', 'CRJ9'), m('E170', 'E170'), m('E175', 'E75L', 'E75S'), m('ERJ-145', 'E145', 'E135')],
    need: 5,
    reward: { xp: 150, boost: 'quick-settle' },
  },
  {
    id: 'low-cost',
    name: 'Low-cost carriers',
    description: 'Budget airlines. Any four of them.',
    by: 'airline',
    members: [m('Southwest', 'SWA'), m('Spirit', 'NKS'), m('Frontier', 'FFT'), m('Allegiant', 'AAY'), m('JetBlue', 'JBU'), m('Sun Country', 'SCX'), m('Breeze', 'MXY')],
    need: 4,
    reward: { xp: 150, boost: 'tailwind' },
  },
  {
    id: 'cargo',
    name: 'Cargo haulers',
    description: 'Freight airlines, often flying at night. Any three.',
    by: 'airline',
    members: [m('FedEx', 'FDX'), m('UPS', 'UPS'), m('Atlas Air', 'GTI'), m('ABX Air', 'ABX'), m('Kalitta', 'CKS'), m('ATI', 'ATN')],
    need: 3,
    reward: { xp: 250, boost: 'lure' },
  },
  {
    id: 'boeing-twins',
    name: 'Boeing twin-aisles',
    description: 'The 767, 777 and 787.',
    by: 'type',
    members: [m('767', 'B762', 'B763', 'B764'), m('777', 'B772', 'B77L', 'B773', 'B77W'), m('787', 'B788', 'B789', 'B78X')],
    need: 3,
    reward: { xp: 300, boost: 'tailwind' },
  },
  {
    id: 'airbus-twins',
    name: 'Airbus twin-aisles',
    description: 'Any two of the A300, A330, A340 and A350.',
    by: 'type',
    members: [m('A300', 'A306', 'A310'), m('A330', 'A332', 'A333', 'A339'), m('A340', 'A343', 'A346'), m('A350', 'A359', 'A35K')],
    need: 2,
    reward: { xp: 300, boost: 'lure' },
  },
  {
    id: 'world',
    name: 'Around the world',
    description: 'Planes from five different airlines based outside the US.',
    by: 'foreign-airline',
    members: [],
    need: 5,
    reward: { xp: 300, boost: 'tailwind' },
  },
  {
    id: 'queens',
    name: 'Queens of the sky',
    description: 'Two of the rarest types to see over the Midwest.',
    by: 'type',
    members: [m('A380', 'A388'), m('747-8', 'B748'), m('747-400', 'B744'), m('A350-1000', 'A35K'), m('DC-10', 'DC10')],
    need: 2,
    reward: { xp: 600, boost: 'lure' },
  },
];

export interface Caught {
  types: Set<string>;
  airlines: Set<string>;
}

export interface SetProgress {
  id: string;
  have: number;
  need: number;
  complete: boolean;
  /** Each member and whether you've caught it (for 'foreign-airline': the airlines you have). */
  members: { label: string; caught: boolean }[];
}

export function setProgress(set: CollectionSet, caught: Caught): SetProgress {
  if (set.by === 'foreign-airline') {
    const got = [...caught.airlines].filter((a) => !isUsCarrier(a)).sort();
    return { id: set.id, have: got.length, need: set.need, complete: got.length >= set.need, members: got.map((label) => ({ label, caught: true })) };
  }
  const pool = set.by === 'type' ? caught.types : caught.airlines;
  const members = set.members.map((mem) => ({ label: mem.label, caught: mem.codes.some((c) => pool.has(c)) }));
  const have = members.filter((x) => x.caught).length;
  return { id: set.id, have, need: set.need, complete: have >= set.need, members };
}

/** Does this plane count toward the set (a member you could add)? */
export function planeInSet(set: CollectionSet, plane: { typeCode: string | null; airlineIcao: string }) {
  if (set.by === 'foreign-airline') return !isUsCarrier(plane.airlineIcao);
  const code = set.by === 'type' ? plane.typeCode : plane.airlineIcao;
  return code != null && set.members.some((mem) => mem.codes.includes(code));
}

// ─── Type mastery ───────────────────────────────────────────────────────────

export type MasteryLevel = 'bronze' | 'silver' | 'gold';
export const MASTERY: { level: MasteryLevel; at: number }[] = [
  { level: 'bronze', at: 3 },
  { level: 'silver', at: 10 },
  { level: 'gold', at: 25 },
];
/** Reaching gold on a type earns this boost. */
export const MASTERY_GOLD_BOOST: BoostKind = 'lure';

export function masteryFor(count: number): { level: MasteryLevel | null; next: { level: MasteryLevel; at: number } | null } {
  const reached = MASTERY.filter((x) => count >= x.at);
  return { level: reached.at(-1)?.level ?? null, next: MASTERY.find((x) => count < x.at) ?? null };
}

// ─── Events ─────────────────────────────────────────────────────────────────

export const RUSH_HOUR_XP = 1.5;
export const FEATURED_SET_XP = 1.5;
export const BOUNTY_XP = 2;
/** All bonuses together never multiply a catch by more than this. */
export const MAX_BONUS_XP = 3;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

/** Small stable string hash (FNV-1a), so every client and the server pick the same hours. */
function hash(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Today's rush hour near a longitude: one hour a day, between 8 am and 9 pm local solar time
 * (from the longitude, so no time zone lookup). Every catch in it is worth more.
 */
export function rushHourFor(now: number, lon: number) {
  const offset = Math.round(lon / 15) * HOUR;
  const local = new Date(now + offset);
  const dayStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - offset;
  const startHour = 8 + (hash(local.toISOString().slice(0, 10)) % 13);
  const start = dayStart + startHour * HOUR;
  return { start, end: start + HOUR, active: now >= start && now < start + HOUR };
}

/** This week's featured set (weeks start Monday 00:00 UTC): its planes are worth more all week. */
export function featuredSetFor(now: number) {
  // 1970-01-01 was a Thursday; shifting by 3 days makes weeks start on Monday.
  const week = Math.floor((now + 3 * DAY) / WEEK);
  const set = COLLECTION_SETS[hash(`week-${week}`) % COLLECTION_SETS.length]!;
  return { set, endsAt: (week + 1) * WEEK - 3 * DAY };
}

/** Legendary planes are bounties: worth double while they're around. */
export const isBounty = (tier: RarityTier) => tier === 'legendary';

export interface XpBonus {
  label: string;
  factor: number;
}

/** Every bonus that applies to a catch right now, and the combined (capped) multiplier. */
export function xpBonuses(
  plane: { tier: RarityTier; typeCode: string | null; airlineIcao: string },
  ctx: { now: number; homeLon: number | null; tailwind: boolean },
): { factor: number; bonuses: XpBonus[] } {
  const bonuses: XpBonus[] = [];
  if (isBounty(plane.tier)) bonuses.push({ label: 'Bounty', factor: BOUNTY_XP });
  const featured = featuredSetFor(ctx.now).set;
  if (planeInSet(featured, plane)) bonuses.push({ label: `${featured.name} week`, factor: FEATURED_SET_XP });
  if (ctx.homeLon != null && rushHourFor(ctx.now, ctx.homeLon).active) bonuses.push({ label: 'Rush hour', factor: RUSH_HOUR_XP });
  if (ctx.tailwind) bonuses.push({ label: 'Tailwind boost', factor: TAILWIND_XP });
  const factor = Math.min(MAX_BONUS_XP, bonuses.reduce((f, b) => f * b.factor, 1));
  return { factor, bonuses };
}
