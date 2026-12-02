/**
 * Collection sets: longer goals on top of catching. Pure rules, shared by the API (which awards
 * them) and the web app (which shows them).
 *
 * Every plane in a set is needed (no "any three of these"), and sets range from easy to very hard
 * (redesigned 2026-12-02). A set whose rules changed got a new id, so it pays once under its new
 * rules; XP already earned from the old version stays.
 */

// ─── Collection sets ────────────────────────────────────────────────────────

export interface SetMember {
  label: string;
  /** Type designators or airline ICAO codes that count as this member. */
  codes: string[];
}

/** How hard a set is to finish from the Midwest, roughly. */
export type SetDifficulty = 'easy' | 'medium' | 'hard' | 'very-hard';

export const DIFFICULTY_LABEL: Record<SetDifficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  'very-hard': 'Very hard',
};

/** 1 to 4, for drawing difficulty as bars. */
export const DIFFICULTY_RANK: Record<SetDifficulty, number> = { easy: 1, medium: 2, hard: 3, 'very-hard': 4 };

export interface CollectionSet {
  id: string;
  name: string;
  description: string;
  /** What members are matched against. */
  by: 'type' | 'airline';
  members: SetMember[];
  difficulty: SetDifficulty;
  reward: { xp: number };
}

const m = (label: string, ...codes: string[]): SetMember => ({ label, codes: codes.length ? codes : [label] });

/** Easiest first. */
export const COLLECTION_SETS: CollectionSet[] = [
  {
    id: 'big-four',
    name: 'The big four',
    description: 'One plane from each of the largest US airlines.',
    by: 'airline',
    members: [m('American', 'AAL'), m('Delta', 'DAL'), m('United', 'UAL'), m('Southwest', 'SWA')],
    difficulty: 'easy',
    reward: { xp: 100 },
  },
  {
    id: 'regional-jets',
    name: 'Regional jets',
    description: 'The small jets that connect smaller cities to the hubs.',
    by: 'type',
    members: [m('CRJ-700', 'CRJ7'), m('CRJ-900', 'CRJ9'), m('E175', 'E75L', 'E75S')],
    difficulty: 'easy',
    reward: { xp: 100 },
  },
  {
    id: '737-generations',
    name: '737 generations',
    description: 'Boeing’s workhorse, from the 737-700 to the MAX.',
    by: 'type',
    members: [m('737-700', 'B737'), m('737-800', 'B738'), m('737-900', 'B739'), m('737 MAX 8', 'B38M'), m('737 MAX 9', 'B39M')],
    difficulty: 'medium',
    reward: { xp: 200 },
  },
  {
    id: 'a320-family',
    name: 'A320 family',
    description: 'Airbus’s single-aisle jets, classic and neo.',
    by: 'type',
    members: [m('A319', 'A319'), m('A320', 'A320'), m('A321', 'A321'), m('A320neo', 'A20N'), m('A321neo', 'A21N')],
    difficulty: 'medium',
    reward: { xp: 200 },
  },
  {
    id: 'northern-neighbours',
    name: 'Northern neighbours',
    description: 'Canada’s three big airlines.',
    by: 'airline',
    members: [m('Air Canada', 'ACA', 'JZA', 'ROU'), m('WestJet', 'WJA'), m('Porter', 'POE')],
    difficulty: 'medium',
    reward: { xp: 200 },
  },
  {
    id: 'low-cost-five',
    name: 'Low-cost carriers',
    description: 'Five budget airlines.',
    by: 'airline',
    members: [m('Southwest', 'SWA'), m('Spirit', 'NKS'), m('Frontier', 'FFT'), m('Allegiant', 'AAY'), m('JetBlue', 'JBU')],
    difficulty: 'medium',
    reward: { xp: 250 },
  },
  {
    id: 'boeing-twins',
    name: 'Boeing twin-aisles',
    description: 'The 767, 777 and 787.',
    by: 'type',
    members: [m('767', 'B762', 'B763', 'B764'), m('777', 'B772', 'B77L', 'B773', 'B77W'), m('787', 'B788', 'B789', 'B78X')],
    difficulty: 'medium',
    reward: { xp: 250 },
  },
  {
    id: 'cargo-four',
    name: 'Cargo haulers',
    description: 'Four freight airlines, often flying at night.',
    by: 'airline',
    members: [m('FedEx', 'FDX'), m('UPS', 'UPS'), m('Atlas Air', 'GTI'), m('Kalitta', 'CKS')],
    difficulty: 'hard',
    reward: { xp: 350 },
  },
  {
    id: 'across-the-atlantic',
    name: 'Across the Atlantic',
    description: 'Five European airlines that fly to the US.',
    by: 'airline',
    members: [m('British Airways', 'BAW'), m('Lufthansa', 'DLH'), m('Air France', 'AFR'), m('KLM', 'KLM'), m('Aer Lingus', 'EIN')],
    difficulty: 'hard',
    reward: { xp: 400 },
  },
  {
    id: 'airbus-widebodies',
    name: 'Airbus twin-aisles',
    description: 'The A300, A330, A340 and A350.',
    by: 'type',
    members: [m('A300', 'A306', 'A310'), m('A330', 'A332', 'A333', 'A339'), m('A340', 'A343', 'A346'), m('A350', 'A359', 'A35K')],
    difficulty: 'hard',
    reward: { xp: 450 },
  },
  {
    id: 'queens-three',
    name: 'Queens of the sky',
    description: 'The A380 and both 747s still flying: rare over the Midwest.',
    by: 'type',
    members: [m('A380', 'A388'), m('747-8', 'B748'), m('747-400', 'B744')],
    difficulty: 'very-hard',
    reward: { xp: 800 },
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
  /** Each member and whether you've caught it. */
  members: { label: string; caught: boolean }[];
}

export function setProgress(set: CollectionSet, caught: Caught): SetProgress {
  const pool = set.by === 'type' ? caught.types : caught.airlines;
  const members = set.members.map((mem) => ({ label: mem.label, caught: mem.codes.some((c) => pool.has(c)) }));
  const have = members.filter((x) => x.caught).length;
  return { id: set.id, have, need: members.length, complete: have === members.length, members };
}

/** Does this plane count toward the set (a member you could add)? */
export function planeInSet(set: CollectionSet, plane: { typeCode: string | null; airlineIcao: string }) {
  const code = set.by === 'type' ? plane.typeCode : plane.airlineIcao;
  return code != null && set.members.some((mem) => mem.codes.includes(code));
}
