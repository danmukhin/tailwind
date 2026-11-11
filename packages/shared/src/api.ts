import type { LiveAircraft, RarityTier } from './types.ts';

/** Response types shared by apps/api and apps/web. */

export interface NearbyAircraft extends LiveAircraft {
  distanceKm: number;
  /** Compass bearing from the user to the plane, degrees. */
  bearingDeg: number;
  typeName: string;
  airlineName: string | null;
  /** Only present when the cached route passes the plausibility check. */
  route: { from: string; to: string; fromName: string | null; toName: string | null } | null;
  photo: { url: string; credit: string | null; link: string | null } | null;
  tier: RarityTier;
  xp: number;
  catchable: boolean;
}

export interface LiveResponse {
  /** False when the collector isn't running (no fresh snapshot in Redis). */
  collectorOnline: boolean;
  generatedAt: number | null;
  center: { lat: number; lon: number };
  radiusKm: number;
  aircraft: NearbyAircraft[];
}

export interface StatsResponse {
  airframesSeen: number;
  sightingsToday: number;
  airlinesSeen: number;
  topTypesToday: { typeCode: string; typeName: string; count: number }[];
}
