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
  common: '#829AB1',
  uncommon: '#2E9E83',
  rare: '#2F6FDB',
  epic: '#7C4DDB',
  legendary: '#D99A00',
};

export const TIER_RANK: Record<RarityTier, number> = {
  common: 0,
  uncommon: 1,
  rare: 2,
  epic: 3,
  legendary: 4,
};

export const INK = '#102A43';
export const WINDSOCK = '#FF5A1F';

const DIRECTIONS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
export const direction = (deg: number) => DIRECTIONS[Math.round(deg / 45) % 8]!;

export const fmtAlt = (ft: number) => `${ft.toLocaleString()} ft`;

export const fmtKm = (km: number) => (km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`);

/** "12 km northwest, 6,550 ft up" — one plain sentence about where the plane is. */
export function whereIsIt(p: { distanceKm: number; bearingDeg: number; altitudeFt: number; onGround: boolean }) {
  const where = `${fmtKm(p.distanceKm)} ${direction(p.bearingDeg)}`;
  return p.onGround ? `On the ground, ${where}` : `${where}, ${fmtAlt(p.altitudeFt)} up`;
}

export function secondsAgo(ms: number | null | undefined) {
  if (!ms) return null;
  return Math.max(0, Math.round((Date.now() - ms) / 1000));
}

/** Material Design "flight" icon path (Apache 2.0), 24×24, nose pointing up. */
export const PLANE_PATH =
  'M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z';
