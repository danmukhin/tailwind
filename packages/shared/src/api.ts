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
  /** From the FAA registry; null for planes registered outside the US. */
  yearBuilt: number | null;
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

export interface RouteEnd {
  iata: string | null;
  icao: string | null;
  name: string | null;
  lat: number | null;
  lon: number | null;
}

export interface AircraftDetail {
  hex: string;
  registration: string | null;
  typeCode: string | null;
  typeName: string;
  airlineIcao: string | null;
  airlineName: string | null;
  photo: { url: string; credit: string | null; link: string | null } | null;
  /** Current position if the plane is in the live snapshot. */
  live: (LiveAircraft & { tier: RarityTier }) | null;
  /** Route for the current callsign. `confirmed` = the plane is actually between the two airports. */
  route: { callsign: string; from: RouteEnd; to: RouteEnd; confirmed: boolean } | null;
  /** Recent positions, oldest first: [lat, lon, altitudeFt, seenAtMs]. */
  trail: [number, number, number, number][];
  /** FAA registry record (US-registered planes only). Owner is null for individuals. */
  registry: {
    nNumber: string;
    serial: string | null;
    yearBuilt: number | null;
    manufacturer: string | null;
    model: string | null;
    seats: number | null;
    engines: number | null;
    owner: string | null;
    ownerPlace: string | null;
    registeredOn: string | null;
    airworthyOn: string | null;
  } | null;
  history: {
    daysSeen: number;
    firstSeen: string | null;
    /** Most recent days this airframe was seen over the region. */
    recent: { day: string; callsign: string; closestKm: number; maxAltitudeFt: number }[];
  };
}

export interface LeaderboardEntry {
  rank: number;
  pilotId: string;
  displayName: string;
  xp: number;
  catches: number;
  bestTier: RarityTier | null;
}

export interface LeaderboardResponse {
  period: 'week' | 'all';
  entries: LeaderboardEntry[];
  /** Your own row, even if you're outside the top list. */
  you: LeaderboardEntry | null;
}

export interface CatchRequest {
  pilotId: string;
  hex: string;
  lat: number;
  lon: number;
  isRemote: boolean;
  xp: number;
}

export interface CatchResponse {
  ok: boolean;
  xp?: number;
  error?: string;
}

export interface IncomingAlert {
  hex: string;
  callsign: string;
  airlineName: string | null;
  typeName: string;
  tier: RarityTier;
  /** Forecast closest distance to you, km. */
  minKm: number;
  /** Seconds until that closest point. */
  etaS: number;
  /** Distance right now, km. */
  nowKm: number;
  /** Unix ms of the position this forecast is based on. */
  seenAt: number;
}

export interface IncomingResponse {
  alerts: IncomingAlert[];
}
