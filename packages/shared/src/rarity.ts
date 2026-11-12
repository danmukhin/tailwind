import { AIRCRAFT_TYPES } from './aircraftTypes.ts';
import type { RarityTier } from './types.ts';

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
