import { haversineKm } from './geo.ts';
import { CATCH_RADIUS_KM } from './rarity.ts';
import type { RarityTier } from './types.ts';

// ─── Detection zones ────────────────────────────────────────────────────────
//
// A zone is a circle you place on the map; planes inside an *active* zone can be caught.
// Levels unlock more zones and let you place them farther from home, but every zone is the
// same size, and fairness rules (fairness.ts in the API) lower XP in busy or airport areas.

/** Until the collector reports its area: 250 nm around St. Louis Lambert. */
export const DEFAULT_COVERAGE = { lat: 38.7487, lon: -90.37, radiusKm: 463 };

/** A coverage area is the collector's query circle: 250 nm, adsb.fi's largest. */
export const AREA_RADIUS_KM = 463;
/** A home within this distance of an existing area's center shares that area. */
export const AREA_SNAP_KM = 150;
/** Areas nobody has used for this long stop being watched. */
export const AREA_IDLE_MS = 7 * 24 * 3600 * 1000;
/** New area centers are rounded to this many degrees (~25 km), never a pilot's exact home. */
export const AREA_ROUND_DEG = 0.25;

/** Whether a whole zone fits inside a coverage area. */
export const zoneInCoverage = (z: ZoneCenter, c: { lat: number; lon: number; radiusKm: number }) =>
  haversineKm(z.lat, z.lon, c.lat, c.lon) + z.radiusKm <= c.radiusKm;

/** Every zone has the same radius as the original catch zone. */
export const ZONE_RADIUS_KM = CATCH_RADIUS_KM;

/** Zones allowed at each level (index 0 = level 1). */
// One entry per level (RANKS). Never less than the old 12-level tables gave at the same XP; from
// level 23 the count goes past the old top of 7, up to 10 at Tailwind Legend.
export const ZONES_BY_LEVEL = [1, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 6, 7, 7, 7, 7, 8, 8, 8, 8, 9, 9, 9, 10] as const;

/** How far a zone's center may be from your home, km, at each level. */
// Grows a little at every level up to 440 km (level 17); a coverage area is 463 km across its radius.
export const REACH_BY_LEVEL_KM = [30, 60, 100, 125, 150, 175, 200, 240, 275, 310, 350, 365, 380, 395, 410, 425, 440, 440, 440, 440, 440, 440, 440, 440, 440, 440, 440, 440, 440, 440] as const;

/** A new or moved zone starts catching after this long, so zones can't chase planes. */
export const ZONE_SETTLE_MS = 5 * 60 * 1000;

/**
 * Zones take root by rarity (2026-12-13, so you can't drop a zone in front of a legendary you can
 * see coming): how long after it's placed or moved a zone catches each rarity. Common planes only
 * need the 5-minute settle; no flight lasts long enough to wait out the legendary one.
 */
export const ZONE_ROOT_MS: Record<RarityTier, number> = {
  common: ZONE_SETTLE_MS,
  uncommon: ZONE_SETTLE_MS,
  rare: 60 * 60 * 1000,
  epic: 3 * 3600 * 1000,
  legendary: 12 * 3600 * 1000,
};

/**
 * Higher levels root faster (2026-12-14, levels.ts): [level, rarity, hours]. Rare 45 min from level
 * 12 and 30 min from 22; epic 2 h from 16 and 1.5 h from 25; legendary 8 h from 20 and 6 h from 26.
 */
export const FASTER_ROOTS: readonly (readonly [number, RarityTier, number])[] = [
  [12, 'rare', 0.75],
  [16, 'epic', 2],
  [20, 'legendary', 8],
  [22, 'rare', 0.5],
  [25, 'epic', 1.5],
  [26, 'legendary', 6],
];

/** How long a zone takes to root for a rarity at a level, ms. */
export function rootMsFor(tier: RarityTier, level = 1): number {
  let ms = ZONE_ROOT_MS[tier];
  for (const [l, t, h] of FASTER_ROOTS) if (t === tier && level >= l) ms = Math.min(ms, h * 3600 * 1000);
  return ms;
}

/** When a zone (activeAt = end of its 5-minute settle) starts catching planes of this rarity, ms. */
export const zoneReadyAt = (activeAt: number | string | Date, tier: RarityTier, level = 1) =>
  new Date(activeAt).getTime() - ZONE_SETTLE_MS + rootMsFor(tier, level);

/** activeAt for a zone that counts as fully rooted from now (a brand-new pilot's first zone at home). */
export const rootedActiveAt = (now = Date.now()) => new Date(now - ZONE_ROOT_MS.legendary + ZONE_SETTLE_MS);

/** A new pilot's first zone is rooted at once; after this age, a lone new zone settles like any other. */
export const NEW_PILOT_MS = 24 * 3600 * 1000;

/** Above this share of its area overlapping your other zones, a placement is refused. */
export const MAX_ZONE_OVERLAP = 0.4;

/** Manual home changes (picked on the map) are limited to one per this period. */
export const HOME_CHANGE_COOLDOWN_MS = 12 * 3600 * 1000;

/** Allow for the plane moving between the collector's poll and the tap. */
export const ZONE_SLACK_KM = 3;

export const zonesForLevel = (level: number) => ZONES_BY_LEVEL[Math.min(Math.max(level, 1), ZONES_BY_LEVEL.length) - 1]!;
export const reachForLevel = (level: number) => REACH_BY_LEVEL_KM[Math.min(Math.max(level, 1), REACH_BY_LEVEL_KM.length) - 1]!;

export interface ZoneCenter {
  lat: number;
  lon: number;
  radiusKm: number;
}

/** Area shared by two circles, km² (standard lens formula on the local flat approximation). */
export function circleOverlapKm2(a: ZoneCenter, b: ZoneCenter) {
  const d = haversineKm(a.lat, a.lon, b.lat, b.lon);
  const r = a.radiusKm;
  const R = b.radiusKm;
  if (d >= r + R) return 0;
  if (d <= Math.abs(R - r)) return Math.PI * Math.min(r, R) ** 2;
  const part1 = r * r * Math.acos((d * d + r * r - R * R) / (2 * d * r));
  const part2 = R * R * Math.acos((d * d + R * R - r * r) / (2 * d * R));
  const part3 = 0.5 * Math.sqrt((-d + r + R) * (d + r - R) * (d - r + R) * (d + r + R));
  return part1 + part2 - part3;
}

/** Share (0–1) of zone `a`'s area covered by any of `others` (overlaps summed, capped at 1). */
export function overlapShare(a: ZoneCenter, others: ZoneCenter[]) {
  const area = Math.PI * a.radiusKm ** 2;
  return Math.min(1, others.reduce((s, o) => s + circleOverlapKm2(a, o), 0) / area);
}

/** Size of a traffic-density grid cell, degrees (about 5.5 km north–south). */
export const TRAFFIC_CELL_DEG = 0.05;

/** The density grid cell a point falls in, with the cell's center. */
export function trafficCell(lat: number, lon: number) {
  const i = Math.floor(lat / TRAFFIC_CELL_DEG);
  const j = Math.floor(lon / TRAFFIC_CELL_DEG);
  return { key: `${i}:${j}`, lat: (i + 0.5) * TRAFFIC_CELL_DEG, lon: (j + 0.5) * TRAFFIC_CELL_DEG };
}

/** Below this altitude, traffic counts as airport (terminal-area) traffic in the density grid. */
export const LOW_TRAFFIC_FT = 10_000;

/** "in about 3 hours" / "in about 20 minutes" until an ISO time. */
export function untilText(iso: string, now = Date.now()) {
  const min = Math.max(1, Math.round((new Date(iso).getTime() - now) / 60_000));
  return min < 90 ? `in about ${min} minutes` : `in about ${Math.round(min / 60)} hours`;
}

export const insideZone = (z: ZoneCenter, lat: number, lon: number, slackKm = 0) =>
  haversineKm(z.lat, z.lon, lat, lon) <= z.radiusKm + slackKm;

export type FairnessRating = 'low' | 'moderate' | 'high' | 'blocked';

/** Where a fairness reason comes from, so estimates are never shown as fact. */
export type FairnessSource = 'verified' | 'estimated' | 'measured' | 'rule';

export interface FairnessReason {
  source: FairnessSource;
  severity: 'info' | 'moderate' | 'high' | 'blocked';
  text: string;
}

export interface FairnessReport {
  rating: FairnessRating;
  /** XP multiplier for planes caught in this zone (1 = normal). */
  multiplier: number;
  /**
   * Multiplier for planes below 10,000 ft here: also includes the airport-corridor factor,
   * because low planes near airports are the ones flying approaches and departures.
   */
  lowMultiplier: number;
  reasons: FairnessReason[];
  /** Pieces of the multiplier, for display. */
  factors: { density: number; corridors: number; overlap: number };
}

/** The multiplier that applies to one plane in a zone, by its altitude. */
export const planeZoneFactor = (f: Pick<FairnessReport, 'multiplier' | 'lowMultiplier'>, altitudeFt: number) =>
  altitudeFt < LOW_TRAFFIC_FT ? (f.lowMultiplier ?? f.multiplier) : f.multiplier;

/** Label for a multiplier in the UI, e.g. "×0.6 XP". */
export const fmtMultiplier = (m: number) => `×${+m.toFixed(2)} XP`;
