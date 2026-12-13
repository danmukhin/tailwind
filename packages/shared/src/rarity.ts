import { AIRCRAFT_TYPES } from './aircraftTypes.ts';
import { haversineKm } from './geo.ts';
import { RARITY_TIERS, type Coverage, type RarityTier } from './types.ts';

/**
 * COLD-START rarity: simple rules used until the real rarity engine (week 3) has enough
 * sightings to compute tiers from data. See SPEC.md §1 "Rarity".
 */

/** Everyday US narrowbodies and regionals. */
const COMMON_TYPES = new Set([
  'B737', 'B738', 'B739', 'B38M', 'B39M', 'A319', 'A320', 'A321', 'A20N', 'A21N',
  'E75L', 'E75S', 'E170', 'CRJ2', 'CRJ7', 'CRJ9', 'E145',
]);

/** Types that are a genuine event to see over the Midwest. */
const LEGENDARY_TYPES = new Set(['A388', 'B748', 'B744', 'A35K', 'DC10']);

/** US passenger airlines, their regional partners, and the big US cargo carriers. */
const US_CARRIERS = new Set([
  'AAL', 'DAL', 'UAL', 'SWA', 'JBU', 'ASA', 'NKS', 'FFT', 'AAY', 'SCX', 'MXY', 'BRZ', 'VXP',
  'SKW', 'ENY', 'RPA', 'EDV', 'ASH', 'PDT', 'JIA', 'GJS', 'QXE', 'AWI', 'CPZ', 'UCA', 'HAL',
  'FDX', 'UPS', 'ABX', 'ATN', 'GTI', 'CKS', 'FRG', 'KAP', 'SIL',
]);

/** True for US airlines (passenger, regional and cargo). */
export const isUsCarrier = (airlineIcao: string) => US_CARRIERS.has(airlineIcao);

export function estimateTier(typeCode: string | null, airlineIcao: string): RarityTier {
  const widebody = typeCode ? Boolean(AIRCRAFT_TYPES[typeCode]?.widebody) : false;
  const foreign = !US_CARRIERS.has(airlineIcao);

  if (typeCode && LEGENDARY_TYPES.has(typeCode)) return 'legendary';
  if (widebody && foreign) return 'epic';
  if (widebody || foreign) return 'rare';
  if (!typeCode || !COMMON_TYPES.has(typeCode)) return 'uncommon';
  return 'common';
}

export const TIER_XP: Record<RarityTier, number> = {
  common: 10,
  uncommon: 25,
  rare: 60,
  epic: 150,
  legendary: 400,
};

/** Catch range from SPEC.md. */
export const CATCH_RADIUS_KM = 15;

/**
 * Local rarity (decided 2026-12-13, when the players spread out across the US for break): the rules
 * above were written for the Midwest, so near New York or LA a foreign widebody is an everyday sight.
 * Each watched area counts how often every type + airline combo flies through it (distinct
 * aircraft a day, `area_sightings`). A combo the rules call rare or better that this area sees
 * often drops a tier (3+ a day) or two (10+ a day), never below Uncommon (Legendary: never below
 * Rare). Until an area has `LOCAL_MIN_DAYS` days of counts, the rules stand as they are.
 */
export const LOCAL_MIN_DAYS = 3;
export const LOCAL_WINDOW_DAYS = 30;

/** A stable key for a watched area: its center, to 2 decimals. */
export const areaKey = (a: { lat: number; lon: number }) => `${a.lat.toFixed(2)},${a.lon.toFixed(2)}`;

/** The watched area a position belongs to: the nearest center among the areas that contain it. */
export function areaFor<A extends Coverage>(areas: readonly A[], lat: number, lon: number): A | null {
  let best: A | null = null;
  let bestKm = Infinity;
  for (const a of areas) {
    const km = haversineKm(a.lat, a.lon, lat, lon);
    if (km <= a.radiusKm && km < bestKm) {
      best = a;
      bestKm = km;
    }
  }
  return best;
}

/** The rules' tier, adjusted for how often this area sees the combo (aircraft per day). */
export function localTier(base: RarityTier, perDay: number | undefined): RarityTier {
  const rank = RARITY_TIERS.indexOf(base);
  if (rank < RARITY_TIERS.indexOf('rare') || !perDay) return base;
  const drops = perDay >= 10 ? 2 : perDay >= 3 ? 1 : 0;
  const floor = RARITY_TIERS.indexOf(base === 'legendary' ? 'rare' : 'uncommon');
  return RARITY_TIERS[Math.max(floor, rank - drops)]!;
}
