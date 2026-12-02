import { AIRCRAFT_TYPES } from '@tw/shared';
import type { LocalCatch } from './catches.ts';
import { ageYears, BRAND_NEW_YEARS, VINTAGE_YEARS } from './format.ts';

/** Achievements, computed from your catches. Ids are stable so they can move server-side later. */
export interface Badge {
  id: string;
  title: string;
  description: string;
  earned: (catches: LocalCatch[]) => boolean;
}

const has = (catches: LocalCatch[], pred: (c: LocalCatch) => boolean) => catches.some(pred);
const distinct = (catches: LocalCatch[], key: (c: LocalCatch) => string | null) =>
  new Set(catches.map(key).filter(Boolean)).size;

const CARGO = new Set(['FDX', 'UPS', 'ABX', 'ATN', 'GTI', 'CKS', 'CLX', 'KAL', 'SIL']);

export const BADGES: Badge[] = [
  { id: 'first', title: 'First catch', description: 'Catch any plane.', earned: (c) => c.length >= 1 },
  { id: 'log10', title: 'Ten in the log', description: 'Catch 10 planes.', earned: (c) => c.length >= 10 },
  {
    id: 'heavy',
    title: 'Heavy',
    description: 'Catch a widebody, like a 767 or A330.',
    earned: (c) => has(c, (x) => Boolean(x.typeCode && AIRCRAFT_TYPES[x.typeCode]?.widebody)),
  },
  {
    id: 'big3',
    title: 'Big three',
    description: 'Catch American, Delta and United.',
    earned: (c) => ['AAL', 'DAL', 'UAL'].every((a) => has(c, (x) => x.airlineIcao === a)),
  },
  { id: 'cargo', title: 'Freight', description: 'Catch a cargo airline.', earned: (c) => has(c, (x) => CARGO.has(x.airlineIcao)) },
  { id: 'airlines5', title: 'Five flags', description: 'Catch 5 different airlines.', earned: (c) => distinct(c, (x) => x.airlineIcao) >= 5 },
  {
    id: 'rare',
    title: 'Rare find',
    description: 'Catch a Rare plane or better.',
    earned: (c) => has(c, (x) => ['rare', 'epic', 'legendary'].includes(x.tier)),
  },
  { id: 'legend', title: 'Legend', description: 'Catch a Legendary plane.', earned: (c) => has(c, (x) => x.tier === 'legendary') },
  {
    id: 'vintage',
    title: 'Vintage',
    description: `Catch a plane that is ${VINTAGE_YEARS} or more years old.`,
    earned: (c) => has(c, (x) => x.yearBuilt != null && ageYears(x.yearBuilt) >= VINTAGE_YEARS),
  },
  {
    id: 'fresh',
    title: 'Fresh off the line',
    description: `Catch a plane built in the last ${BRAND_NEW_YEARS} years.`,
    earned: (c) => has(c, (x) => x.yearBuilt != null && ageYears(x.yearBuilt) <= BRAND_NEW_YEARS),
  },
];
