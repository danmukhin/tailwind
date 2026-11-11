import type { RarityTier } from '@tw/shared';

export const TIER_LABEL: Record<RarityTier, string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  epic: 'Epic',
  legendary: 'Legendary',
};

/** Hex colors (match theme.colors.tier in tailwind.config.js) for SVG/canvas/map use. */
export const TIER_HEX: Record<RarityTier, string> = {
  common: '#4A5560',
  uncommon: '#2253A3',
  rare: '#0E7C66',
  epic: '#6B3FA0',
  legendary: '#C98A00',
};

export const TIER_RANK: Record<RarityTier, number> = {
  common: 0,
  uncommon: 1,
  rare: 2,
  epic: 3,
  legendary: 4,
};

export const INK = '#000000';
export const PAPER = '#F3F6EE';
export const LOWLAND = '#DCE9D3';
export const AERO = '#2253A3';
export const MAGENTA = '#B0247A';

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const compass = (deg: number) => COMPASS[Math.round(deg / 45) % 8]!;

export const fmtAlt = (ft: number, onGround: boolean) => (onGround ? 'GND' : `${ft.toLocaleString()} ft`);

export const fmtKm = (km: number) => (km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`);

/** Material Design "flight" icon path (Apache 2.0), 24×24, nose pointing up. */
export const PLANE_PATH =
  'M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z';
