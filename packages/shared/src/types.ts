/** One airliner as currently seen in the sky. Shared by collector, API, and web. */
export interface LiveAircraft {
  /** ICAO 24-bit address, lowercase hex, e.g. "a0b889". Unique per airframe. */
  hex: string;
  /** Trimmed callsign, e.g. "UAL2472". */
  callsign: string;
  /** 3-letter ICAO airline code parsed from the callsign, e.g. "UAL". */
  airlineIcao: string;
  /** Registration / tail number, e.g. "N14563". */
  registration: string | null;
  /** ICAO type designator, e.g. "A21N". */
  typeCode: string | null;
  lat: number;
  lon: number;
  /** Barometric altitude in feet; 0 when on the ground. */
  altitudeFt: number;
  onGround: boolean;
  /** Ground speed in knots. */
  groundSpeedKt: number | null;
  /** Track over ground in degrees (0 = north). */
  trackDeg: number | null;
  /** Vertical rate in feet/minute. */
  verticalRateFpm: number | null;
  /** Unix ms when this position was observed. */
  seenAt: number;
}

export type RarityTier = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export const RARITY_TIERS: readonly RarityTier[] = [
  'common',
  'uncommon',
  'rare',
  'epic',
  'legendary',
] as const;

/** Snapshot the collector publishes to Redis after each poll. */
/** The circle the collector watches (its center and radius). */
export interface Coverage {
  lat: number;
  lon: number;
  radiusKm: number;
}

export interface LiveSnapshot {
  generatedAt: number;
  aircraft: LiveAircraft[];
  /** The home region. */
  coverage?: Coverage;
  /** Every area the collector watched for this snapshot (home region first). */
  areas?: Coverage[];
}

/** Redis keys/channels shared between collector and API. */
export const REDIS_KEYS = {
  liveSnapshot: 'live:snapshot',
  liveChannel: 'live:updates',
  /** List of "lat,lon,altFt,seenAtMs" strings, oldest first. */
  trail: (hex: string) => `trail:${hex}`,
  /** Row id of the open overflight pass for a plane near a home cell (expires after PASS_GAP_S). */
  pass: (cell: string, hex: string) => `pass:${cell}:${hex}`,
} as const;

/** Points kept per trail: 180 polls × 10s ≈ 30 minutes. */
export const TRAIL_POINTS = 180;
