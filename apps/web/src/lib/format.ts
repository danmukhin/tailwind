import type { RarityTier } from '@tw/shared';

export const TIER_LABEL: Record<RarityTier, string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  epic: 'Epic',
  legendary: 'Legendary',
};

/**
 * Per-tier colors (match theme.colors.tier in tailwind.config.js).
 * solid: marks, icons and charts (validated: dataviz validate_palette.js, light mode).
 * soft: pastel backgrounds. ink: text on light surfaces.
 */
export const TIER_HEX: Record<RarityTier, string> = {
  common: '#8B96B0',
  uncommon: '#1BAF7A',
  rare: '#2A78D6',
  epic: '#E87BA4',
  legendary: '#EDA100',
};
export const TIER_SOFT: Record<RarityTier, string> = {
  common: '#EDF0F5',
  uncommon: '#DDF5EC',
  rare: '#DDEBFB',
  epic: '#FBE4EE',
  legendary: '#FDF0D2',
};
export const TIER_INK: Record<RarityTier, string> = {
  common: '#56617F',
  uncommon: '#12734F',
  rare: '#1C5CAB',
  epic: '#A3355F',
  legendary: '#8A5D00',
};

export const TIER_RANK: Record<RarityTier, number> = {
  common: 0,
  uncommon: 1,
  rare: 2,
  epic: 3,
  legendary: 4,
};

export const SKY = '#F3F6FC';
export const SKY_100 = '#E8EDFA';
export const SKY_200 = '#DCE3F5';
export const INK = '#1E2A4A';
export const INK_MUTED = '#56617F';
export const INK_FAINT = '#8590AA';
export const CORAL = '#FF8E72';
export const CORAL_DARK = '#F5704F';
/** Failure only (lost contact, misses). */
export const DANGER = '#E5484D';

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const compass = (deg: number) => COMPASS[Math.round(deg / 45) % 8]!;

export const fmtAlt = (ft: number, onGround: boolean) => (onGround ? 'On ground' : `${ft.toLocaleString()} ft`);

export const fmtKm = (km: number) => (km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`);

export const fmtDate = (ms: number | string) =>
  new Date(typeof ms === 'string' ? `${ms}T12:00:00` : ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/** Whole years since the build year (this calendar year counts as 0). */
export const ageYears = (yearBuilt: number) => Math.max(0, new Date().getFullYear() - yearBuilt);

/** "18 yrs", "1 yr", "New" */
export const fmtAge = (yearBuilt: number | null | undefined) => {
  if (yearBuilt == null) return null;
  const y = ageYears(yearBuilt);
  return y === 0 ? 'New' : `${y} ${y === 1 ? 'yr' : 'yrs'}`;
};

/** A word for notably old or new airframes, else null. */
export const ageTag = (yearBuilt: number | null | undefined) =>
  yearBuilt == null ? null : ageYears(yearBuilt) >= 25 ? 'Vintage' : ageYears(yearBuilt) <= 2 ? 'Brand new' : null;

/** Material Design "flight" icon path (Apache 2.0), 24×24, nose pointing up. */
export const PLANE_PATH =
  'M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z';
