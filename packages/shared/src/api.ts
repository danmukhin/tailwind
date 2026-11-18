import type { Coverage, LiveAircraft, RarityTier } from './types.ts';
import type { BoostKind, SetProgress, XpBonus } from './goals.ts';
import type { FairnessReport } from './zones.ts';
import type { SpotterRuleKind } from './sky.ts';

/** Response types shared by apps/api and apps/web. */

export interface NearbyAircraft extends LiveAircraft {
  distanceKm: number;
  /** Compass bearing from the user to the plane, degrees. */
  bearingDeg: number;
  typeName: string;
  airlineName: string | null;
  /** Only present when the cached route passes the plausibility check. */
  route: { from: string; to: string; fromName: string | null; toName: string | null } | null;
  /** `similar`: this airframe has no photo yet, so it's another plane of the same type (and airline when possible). */
  photo: { url: string; credit: string | null; link: string | null; similar?: boolean } | null;
  tier: RarityTier;
  xp: number;
  catchable: boolean;
  /** XP multiplier of the best active zone the plane is in (only when catchable). */
  zoneFactor: number | null;
  /** When the plane is only inside zones that are still settling: when the first one starts (ISO). */
  zoneStartsAt: string | null;
  /** From the FAA registry; null for planes registered outside the US. */
  yearBuilt: number | null;
}

export interface LiveResponse {
  /** False when the collector isn't running (no fresh snapshot in Redis). */
  collectorOnline: boolean;
  generatedAt: number | null;
  center: { lat: number; lon: number };
  radiusKm: number;
  /** The area the collector covers; planes outside it are never shown. */
  coverage: Coverage | null;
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
  /** Small photo data URL, or null for the default avatar. */
  avatar: string | null;
  /** Overall level (from all-time XP), whatever the period. */
  level: number;
  /** Different aircraft types caught in the period. */
  types: number;
  /** Their rarest catch in the period. */
  best: { tier: RarityTier; typeName: string; airlineName: string | null } | null;
}

/** A record for the period and who holds it. */
export interface LeaderboardRecord {
  pilotId: string;
  displayName: string;
  value: string;
  detail: string;
}

export interface LeaderboardResponse {
  period: 'week' | 'all';
  entries: LeaderboardEntry[];
  /** Your own row, even if you're outside the top list. */
  you: LeaderboardEntry | null;
  /** The pilot one place above you and the XP between you (null when you lead or aren't ranked). */
  above: { displayName: string; gap: number } | null;
  records: { rarest: LeaderboardRecord | null; mostCatches: LeaderboardRecord | null; mostTypes: LeaderboardRecord | null; biggest: LeaderboardRecord | null };
}

export interface CatchRequest {
  pilotId: string;
  hex: string;
  lat: number;
  lon: number;
  isRemote: boolean;
  xp: number;
  /** Misses during the lock (0 = clean lock, which raises the catch chance). */
  misses: number;
}

export interface CatchResponse {
  ok: boolean;
  xp?: number;
  error?: string;
  /** The catch chance that was rolled. */
  chance?: number;
  /** The roll failed (or failed earlier): the plane got away. */
  fled?: boolean;
  /** Event and boost multipliers applied to this catch. */
  bonuses?: XpBonus[];
  /** Sets completed and boosts earned with this catch. */
  awards?: Award[];
}

/** Something a catch earned on top of its XP. */
export interface Award {
  id: string;
  title: string;
  detail: string;
  xp: number;
  boosts: BoostKind[];
}

/** Your collection goals, boosts and today's events (GET /pilots/:id/progress). */
export interface ProgressResponse {
  sets: SetProgress[];
  boosts: Record<BoostKind, number>;
  /** Timed boosts running now. */
  active: { kind: BoostKind; endsAt: string }[];
  events: {
    rushHour: { start: number; end: number; active: boolean } | null;
    featuredSetId: string;
    featuredEndsAt: number;
  };
}

/** Legendary planes in your coverage right now (GET /events/bounties). */
export interface Bounty {
  hex: string;
  callsign: string;
  airlineName: string | null;
  typeName: string;
  /** Seconds until it enters one of your active zones (0 = inside), or null if it won't soon. */
  etaS: number | null;
  /** km from your home. */
  distanceKm: number;
}

export interface IncomingAlert {
  hex: string;
  callsign: string;
  airlineName: string | null;
  typeName: string;
  tier: RarityTier;
  /** Forecast closest distance to the zone's center, km. */
  minKm: number;
  /** Seconds until it enters your zone (0 = it's in your zone now). */
  etaS: number;
  /** Which of your zones (null when you have none and the 15 km circle around you is used). */
  zoneId: number | null;
  /** Distance right now, km. */
  nowKm: number;
  /** Unix ms of the position this forecast is based on. */
  seenAt: number;
}

export interface IncomingResponse {
  alerts: IncomingAlert[];
}

// ─── Home, zones and profile ────────────────────────────────────────────────

export type HomeSource = 'gps' | 'map';

export interface Home {
  lat: number;
  lon: number;
  source: HomeSource;
  setAt: string;
}

export interface Zone {
  id: number;
  lat: number;
  lon: number;
  radiusKm: number;
  /** When it starts catching (ISO). In the past = active. */
  activeAt: string;
  /** False when it's outside your current coverage area (after you moved): it must be moved to catch again. */
  inCoverage: boolean;
  fairness: FairnessReport;
}

export interface ZonesResponse {
  home: Home | null;
  /** Level from server-verified XP (what unlocks zones). */
  level: number;
  verifiedXp: number;
  allowed: number;
  reachKm: number;
  /** Your live coverage area (follows your home), and whether live data has arrived for it yet. */
  coverage: (Coverage & { ready: boolean }) | null;
  zones: Zone[];
  /** When the home can next be changed by picking on the map (ISO), or null if now. */
  homeChangeAt: string | null;
}

/** Placement check for a proposed zone (also the rules it would break). */
export interface PlacementReport extends FairnessReport {
  allowed: boolean;
  /** Why it can't be placed (reach, zone count, restricted area, overlap). */
  problems: string[];
}

export interface ProfileResponse {
  id: string;
  displayName: string | null;
  avatar: string | null;
  verifiedXp: number;
  verifiedCatches: number;
  joinedAt: string;
}

/** A plane within OVERFLIGHT_RANGE_KM of your home right now (Home Sky). */
export interface SkyPlane {
  hex: string;
  callsign: string;
  airlineName: string | null;
  typeCode: string | null;
  typeName: string;
  registration: string | null;
  /** Horizontal distance from your home cell's center, metres. */
  distanceM: number;
  altitudeFt: number;
  verticalRateFpm: number | null;
  trackDeg: number | null;
  /** Compass bearing from your home to the plane. */
  bearingDeg: number;
  route: { from: string; to: string; fromName: string | null; toName: string | null } | null;
}

/** One logged pass over your home cell (from `overflights`). */
export interface SkyPass {
  id: number;
  hex: string;
  callsign: string;
  airlineName: string | null;
  typeCode: string | null;
  typeName: string;
  startedAt: string;
  endedAt: string;
  closestM: number;
  altAtClosestFt: number;
  trackDeg: number | null;
}

/** Home Sky report for a range of local dates (inclusive). Night is NIGHT_START_H to NIGHT_END_H. */
export interface SkyReportResponse {
  home: { cell: string; lat: number; lon: number } | null;
  from: string;
  to: string;
  /** When logging began for this home cell (ISO), so partial periods can be flagged. Null if nothing logged. */
  loggingSince: string | null;
  totals: {
    passes: number;
    overhead: number;
    night: number;
    nightOverhead: number;
    lowestOverheadFt: number | null;
    medianOverheadFt: number | null;
  };
  /** All 24 hours, local time, summed over the range. */
  byHour: { hour: number; passes: number; overhead: number }[];
  /** Every date in the range, oldest first. */
  byDay: { date: string; passes: number; overhead: number; night: number }[];
  /** The lowest overhead passes, lowest first. */
  lowest: SkyPass[];
  topTypes: { typeCode: string; typeName: string; passes: number }[];
  topAirlines: { airlineIcao: string; airlineName: string | null; passes: number }[];
}

export interface SkyNowResponse {
  /** Your home cell; null until you've set a home. */
  home: { cell: string; lat: number; lon: number } | null;
  collectorOnline: boolean;
  generatedAt: number | null;
  /** Planes in range now, closest first. */
  now: SkyPlane[];
  /** Today so far (local time): passes in range, how many came overhead, the lowest overhead altitude. */
  today: { passes: number; overhead: number; lowestOverheadFt: number | null };
  /** Latest finished passes, newest first (planes still in range are in `now`). */
  recent: SkyPass[];
}

/** One spotter alert rule, with a plain-words label ("Any Boeing 747-8 (B748)"). */
export interface SpotterRule {
  id: number;
  kind: SpotterRuleKind;
  value: string;
  radiusKm: number;
  label: string;
}

/** A live plane matching one of your rules, within that rule's distance of home. */
export interface SpotterMatch {
  ruleId: number;
  ruleLabel: string;
  hex: string;
  callsign: string;
  airlineName: string | null;
  typeCode: string | null;
  typeName: string;
  registration: string | null;
  tier: RarityTier;
  altitudeFt: number;
  /** Distance and compass bearing from home right now. */
  distanceKm: number;
  bearingDeg: number;
  /** Forecast closest approach to home in the next 20 minutes (null when it's moving away or unknown). */
  closestKm: number | null;
  /** Seconds until it comes within OVERFLIGHT_RANGE_KM of home (0 = already there; null = not forecast to). */
  overheadInS: number | null;
}

export interface SpotterResponse {
  rules: SpotterRule[];
  matches: SpotterMatch[];
}

// ─── Connection Guide ─────────────────────────────────────────────────────────

/** What each map feature is. Terminals and bridges are extruded in 3D; gates are points. */
export type GuideFeatureKind = 'terminal' | 'bridge' | 'gate' | 'runway' | 'taxiway' | 'apron' | 'train' | 'station';

export interface GuideFeatureProps {
  kind: GuideFeatureKind;
  /** OSM id, e.g. "way/25487580". */
  id: string;
  name: string | null;
  /** Gate number ("C30") or terminal letter ("C"). */
  ref: string | null;
  /** Terminals and bridges: building height in metres (OSM value, or a default). */
  heightM?: number;
  /** Gates: which terminal they belong to (its ref, e.g. "C"), or null if unknown. */
  terminal?: string | null;
}

export interface GuideAirport {
  iata: string;
  name: string;
  center: { lat: number; lon: number };
  /** Terminals (ref + name) in display order, with their gate counts. */
  terminals: { ref: string; name: string; gates: number }[];
  geojson: { type: 'FeatureCollection'; features: { type: 'Feature'; geometry: unknown; properties: GuideFeatureProps }[] };
  /** "© OpenStreetMap contributors" must be shown with the map. */
  attribution: string;
  fetchedAt: string;
}
