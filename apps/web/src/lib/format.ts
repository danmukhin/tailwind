import { planeShapeFor, type PlaneShape, type RarityTier } from '@tw/shared';

export const TIER_LABEL: Record<RarityTier, string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  epic: 'Epic',
  legendary: 'Legendary',
};

/**
 * Per-tier colors (match theme.colors.tier in tailwind.config.js).
 * The "Sea glass" scheme. solid: marks, icons and charts (checked for colour blindness).
 * soft: pastel backgrounds. ink: text on light surfaces.
 */
export const TIER_HEX: Record<RarityTier, string> = {
  common: '#B6C7C6',
  uncommon: '#55A69C',
  rare: '#2A8C95',
  epic: '#18506A',
  legendary: '#E0A410',
};
export const TIER_SOFT: Record<RarityTier, string> = {
  common: '#F3F6F6',
  uncommon: '#E4F1EF',
  rare: '#DDEDEE',
  epic: '#DAE3E7',
  legendary: '#FAF0D9',
};
export const TIER_INK: Record<RarityTier, string> = {
  common: '#607175',
  uncommon: '#3A7471',
  rare: '#23717A',
  epic: '#18506A',
  legendary: '#826819',
};

/** Rarity text that follows the light and dark theme (the tier ink, lightened in the dark theme). */
export const TIER_TEXT: Record<RarityTier, string> = {
  common: 'rgb(var(--common-ink))',
  uncommon: 'rgb(var(--uncommon-ink))',
  rare: 'rgb(var(--rare-ink))',
  epic: 'rgb(var(--epic-ink))',
  legendary: 'rgb(var(--legendary-ink))',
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
/** Brand jade: the action colour (catching, XP, zones). */
export const JADE = '#0F7A68';
export const JADE_DARK = '#0C6354';
/** The radar scope: a soft jade disc, jade rings, ring labels dark enough to read (4.8:1). */
export const SCOPE_BG = '#F2F8F6';
export const SCOPE_LINE = '#D3E5E0';
export const SCOPE_TEXT = '#47766D';
/**
 * The brand ink or jade as the theme's own colour (it follows light and dark), for text and icons
 * drawn on the page; any other colour is kept as it is.
 */
export const themeColor = (c: string) => (c === INK ? 'rgb(var(--ink))' : c === JADE ? 'rgb(var(--jade-text))' : c);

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
/** An airframe this old or older is Vintage (card note, badge and ribbon). */
export const VINTAGE_YEARS = 30;
/** An airframe this young or younger is Brand new. */
export const BRAND_NEW_YEARS = 2;

export const ageTag = (yearBuilt: number | null | undefined) =>
  yearBuilt == null ? null : ageYears(yearBuilt) >= VINTAGE_YEARS ? 'Vintage' : ageYears(yearBuilt) <= BRAND_NEW_YEARS ? 'Brand new' : null;

/**
 * Tailwind's planes ("Classic" style, chosen 2026-12-02): one silhouette per aircraft shape, nose up
 * on a 24x24 grid, each with a cut-out cockpit window. Every solid part is wound the same way and the
 * window the other way, so one path fills correctly in SVG, canvas and map icons (nonzero rule).
 * Generated from the design board; planePath() picks the right one for a type code.
 */
export const PLANE_PATHS: Record<PlaneShape, string> = {
  narrowbody:
    'M12 1.5 12.35 1.55 12.65 1.71 12.91 1.95 13.12 2.27 13.29 2.65 13.4 3.08 13.48 3.55 13.5 4.05 13.5 18 13.46 18.72 13.36 19.38 13.2 19.99 13 20.52 12.77 21 12.52 21.4 12.26 21.74 12 22 11.74 21.74 11.48 21.4 11.23 21 11 20.52 10.8 19.99 10.64 19.38 10.54 18.72 10.5 18 10.5 4.05 10.52 3.55 10.6 3.08 10.71 2.65 10.88 2.27 11.09 1.95 11.35 1.71 11.65 1.55ZM13.35 8.5 22.25 13.75 22.25 15.35 13.35 12.75ZM13.35 18.25 17.25 20.4 17.25 21.6 13.35 20.55ZM15.65 10 15.74 9.65 16 9.39 16.35 9.3 16.7 9.39 16.96 9.65 17.05 10 17.05 11.6 16.96 11.95 16.7 12.21 16.35 12.3 16 12.21 15.74 11.95 15.65 11.6ZM10.65 12.75 1.75 15.35 1.75 13.75 10.65 8.5ZM10.65 20.55 6.75 21.6 6.75 20.4 10.65 18.25ZM6.95 10 7.04 9.65 7.3 9.39 7.65 9.3 8 9.39 8.26 9.65 8.35 10 8.35 11.6 8.26 11.95 8 12.21 7.65 12.3 7.3 12.21 7.04 11.95 6.95 11.6ZM11.52 4.6 11.76 4.51 12 4.47 12.24 4.51 12.48 4.6 12.73 4.75 12.93 4.1 12.62 3.88 12.31 3.74 12 3.7 11.69 3.74 11.38 3.88 11.07 4.1Z',
  widebody:
    'M12 1.25 12.43 1.32 12.8 1.51 13.12 1.81 13.38 2.2 13.59 2.67 13.73 3.2 13.82 3.78 13.85 4.39 13.85 18.5 13.8 19.22 13.68 19.88 13.48 20.49 13.24 21.02 12.95 21.5 12.64 21.9 12.32 22.24 12 22.5 11.68 22.24 11.36 21.9 11.05 21.5 10.76 21.02 10.52 20.49 10.32 19.88 10.2 19.22 10.15 18.5 10.15 4.39 10.18 3.78 10.27 3.2 10.41 2.67 10.62 2.2 10.88 1.81 11.2 1.51 11.57 1.32ZM13.7 8 22.75 14 22.75 15.5 13.7 13ZM13.7 18.25 17.75 20.75 17.75 21.95 13.7 20.85ZM15.85 9.45 15.96 9.02 16.27 8.71 16.7 8.6 17.12 8.71 17.44 9.02 17.55 9.45 17.55 11.25 17.44 11.68 17.12 11.99 16.7 12.1 16.27 11.99 15.96 11.68 15.85 11.25ZM10.3 13 1.25 15.5 1.25 14 10.3 8ZM10.3 20.85 6.25 21.95 6.25 20.75 10.3 18.25ZM6.45 9.45 6.56 9.02 6.88 8.71 7.3 8.6 7.73 8.71 8.04 9.02 8.15 9.45 8.15 11.25 8.04 11.68 7.73 11.99 7.3 12.1 6.88 11.99 6.56 11.68 6.45 11.25ZM11.4 4.84 11.7 4.75 12 4.71 12.3 4.75 12.6 4.84 12.89 4.99 13.15 4.34 12.76 4.12 12.38 3.98 12 3.94 11.62 3.98 11.24 4.12 10.85 4.34Z',
  jumbo:
    'M12 1 12.46 1.07 12.87 1.28 13.21 1.6 13.5 2.03 13.72 2.53 13.87 3.11 13.97 3.74 14 4.4 14 18.5 13.95 19.22 13.81 19.88 13.6 20.49 13.34 21.02 13.03 21.5 12.69 21.9 12.34 22.24 12 22.5 11.66 22.24 11.31 21.9 10.97 21.5 10.66 21.02 10.4 20.49 10.19 19.88 10.05 19.22 10 18.5 10 4.4 10.03 3.74 10.13 3.11 10.28 2.53 10.5 2.03 10.79 1.6 11.13 1.28 11.54 1.07ZM13.85 7.75 23 14.25 23 15.75 13.85 13ZM13.85 18 18 20.7 18 22 13.85 20.8ZM15.2 8.9 15.29 8.55 15.55 8.29 15.9 8.2 16.25 8.29 16.51 8.55 16.6 8.9 16.6 10.6 16.51 10.95 16.25 11.21 15.9 11.3 15.55 11.21 15.29 10.95 15.2 10.6ZM18.65 10.95 18.74 10.63 18.98 10.39 19.3 10.3 19.62 10.39 19.86 10.63 19.95 10.95 19.95 12.55 19.86 12.88 19.62 13.11 19.3 13.2 18.98 13.11 18.74 12.88 18.65 12.55ZM10.15 13 1 15.75 1 14.25 10.15 7.75ZM10.15 20.8 6 22 6 20.7 10.15 18ZM7.4 8.9 7.49 8.55 7.75 8.29 8.1 8.2 8.45 8.29 8.71 8.55 8.8 8.9 8.8 10.6 8.71 10.95 8.45 11.21 8.1 11.3 7.75 11.21 7.49 10.95 7.4 10.6ZM4.05 10.95 4.14 10.63 4.37 10.39 4.7 10.3 5.02 10.39 5.26 10.63 5.35 10.95 5.35 12.55 5.26 12.88 5.02 13.11 4.7 13.2 4.37 13.11 4.14 12.88 4.05 12.55ZM11.36 4.8 11.68 4.71 12 4.67 12.32 4.71 12.64 4.8 12.97 4.95 13.24 4.3 12.83 4.08 12.41 3.94 12 3.9 11.59 3.94 11.17 4.08 10.76 4.3Z',
  rearEngine:
    'M12 2 12.31 2.05 12.59 2.19 12.82 2.41 13.01 2.69 13.16 3.03 13.26 3.42 13.33 3.85 13.35 4.29 13.35 17.5 13.32 18.22 13.22 18.88 13.08 19.49 12.9 20.02 12.69 20.5 12.47 20.9 12.23 21.24 12 21.5 11.77 21.24 11.53 20.9 11.31 20.5 11.1 20.02 10.92 19.49 10.78 18.88 10.68 18.22 10.65 17.5 10.65 4.29 10.67 3.85 10.74 3.42 10.84 3.03 10.99 2.69 11.18 2.41 11.41 2.19 11.69 2.05ZM13.2 9.25 21 13.5 21 14.9 13.2 12.55ZM12 19.6 16.2 20.9 16.2 22 12 20.9ZM13.5 15.25 13.6 14.88 13.88 14.6 14.25 14.5 14.62 14.6 14.9 14.88 15 15.25 15 17.35 14.9 17.73 14.62 18 14.25 18.1 13.88 18 13.6 17.73 13.5 17.35ZM10.8 12.55 3 14.9 3 13.5 10.8 9.25ZM12 20.9 7.8 22 7.8 20.9 12 19.6ZM9 15.25 9.1 14.88 9.38 14.6 9.75 14.5 10.12 14.6 10.4 14.88 10.5 15.25 10.5 17.35 10.4 17.73 10.12 18 9.75 18.1 9.38 18 9.1 17.73 9 17.35ZM11.56 4.89 11.78 4.8 12 4.76 12.22 4.8 12.44 4.89 12.65 5.04 12.84 4.39 12.56 4.17 12.28 4.03 12 3.99 11.72 4.03 11.44 4.17 11.16 4.39Z',
  turboprop:
    'M12 2.5 12.3 2.55 12.57 2.68 12.79 2.89 12.97 3.17 13.11 3.5 13.22 3.87 13.28 4.28 13.3 4.71 13.3 17.7 13.27 18.42 13.18 19.08 13.04 19.69 12.87 20.22 12.67 20.7 12.45 21.1 12.22 21.44 12 21.7 11.78 21.44 11.55 21.1 11.33 20.7 11.13 20.22 10.96 19.69 10.82 19.08 10.73 18.42 10.7 17.7 10.7 4.71 10.72 4.28 10.78 3.87 10.89 3.5 11.03 3.17 11.21 2.89 11.43 2.68 11.7 2.55ZM13.15 9.3 22.3 9.8 22.3 11.4 13.15 12ZM13.15 18.5 17.25 18.7 17.25 19.8 13.15 20.1ZM15.3 8.05 15.4 7.68 15.68 7.4 16.05 7.3 16.43 7.4 16.7 7.68 16.8 8.05 16.8 11.05 16.7 11.43 16.43 11.7 16.05 11.8 15.68 11.7 15.4 11.43 15.3 11.05ZM14.3 6.8 17.8 6.8 17.8 7.4 14.3 7.4ZM10.85 12 1.7 11.4 1.7 9.8 10.85 9.3ZM10.85 20.1 6.75 19.8 6.75 18.7 10.85 18.5ZM7.2 8.05 7.3 7.68 7.57 7.4 7.95 7.3 8.32 7.4 8.6 7.68 8.7 8.05 8.7 11.05 8.6 11.43 8.32 11.7 7.95 11.8 7.57 11.7 7.3 11.43 7.2 11.05ZM6.2 6.8 9.7 6.8 9.7 7.4 6.2 7.4ZM11.58 5.32 11.79 5.23 12 5.2 12.21 5.23 12.42 5.32 12.63 5.47 12.81 4.82 12.54 4.6 12.27 4.46 12 4.42 11.73 4.46 11.46 4.6 11.19 4.82Z',
};
/** The generic plane (narrowbody), for the logo and anywhere without a real aircraft. */
export const PLANE_PATH = PLANE_PATHS.narrowbody;
export const planePath = (typeCode: string | null | undefined) => PLANE_PATHS[planeShapeFor(typeCode)];

/** A call-out's dare: "an Epic or rarer", "a Legendary" (nothing is rarer than legendary). */
export const dareText = (t: RarityTier | null) =>
  t ? `${t === 'epic' || t === 'uncommon' ? 'an' : 'a'} ${TIER_LABEL[t]}${t === 'legendary' ? '' : ' or rarer'}` : 'a plane as rare as their rarest';
