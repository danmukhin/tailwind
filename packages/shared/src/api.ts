import type { Coverage, LiveAircraft, RarityTier } from './types.ts';
import type { FairnessReport } from './zones.ts';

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
  /**
   * An opaque key for the pilot (a short hash), never their pilot id: a pilot id works like a
   * password (2026-12-13). Open their hangar with GET /api/pilots/peek/:key/hangar.
   */
  key: string;
  /** This row is the pilot who asked (the request's ?pilotId=). */
  mine: boolean;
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
  /** The holder's opaque key, as in LeaderboardEntry. */
  key: string;
  mine: boolean;
  displayName: string;
  value: string;
  detail: string;
  /**
   * Others with the same value, when it's a tie, and what gave it to the holder: fewer catches,
   * then more XP, then getting there first (2026-12-14, the user: "fewer catches wins").
   */
  tie: { with: { displayName: string; mine: boolean }[]; by: TieBreak } | null;
}

/** What split two pilots level on XP (or on a record): fewer catches, more XP, or who got there first. */
export type TieBreak = 'catches' | 'xp' | 'first';

/** A look into another pilot's hangar from the leaderboard: who they are and their best planes. */
export interface PilotHangarResponse {
  displayName: string;
  avatar: string | null;
  level: number;
  xp: number;
  catches: number;
  types: number;
  /** Their best airframes (rarest first, then newest), up to six. */
  planes: {
    hex: string;
    callsign: string;
    typeName: string;
    airlineName: string | null;
    tier: RarityTier;
    caughtAt: string;
    photo: { url: string; credit: string | null } | null;
  }[];
}

/** Today (since midnight in the region), the last 7 days, or all time. */
export type LeaderboardPeriod = 'day' | 'week' | 'all';

export interface LeaderboardResponse {
  period: LeaderboardPeriod;
  entries: LeaderboardEntry[];
  /** Your own row, even if you're outside the top list. */
  you: LeaderboardEntry | null;
  /** The pilot one place above you and the XP between you (null when you lead or aren't ranked). */
  above: { displayName: string; gap: number; /** Set when you're level on XP: what puts them ahead. */ tie: TieBreak | null } | null;
  records: { rarest: LeaderboardRecord | null; mostCatches: LeaderboardRecord | null; mostTypes: LeaderboardRecord | null; biggest: LeaderboardRecord | null };
}

export interface CatchRequest {
  pilotId: string;
  hex: string;
  lat: number;
  lon: number;
  isRemote: boolean;
  xp: number;
  /** Misses during the minigame (0 = a clean catch, which earns the no-miss bonus). */
  misses: number;
}

export interface CatchResponse {
  ok: boolean;
  xp?: number;
  error?: string;
  /** Today's challenge after this catch; `justDone` when this catch finished it (bonus paid). */
  challenge?: ChallengeState & { justDone: boolean };
}

/** GET /api/pilots/:id/challenge: today's challenge for one pilot. */
export interface ChallengeState {
  /** Local date, "YYYY-MM-DD". */
  day: string;
  id: string;
  text: string;
  need: number;
  have: number;
  reward: number;
  done: boolean;
  /** When today ends (local midnight), ISO. */
  endsAt: string;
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

/** POST /api/pilots/link-code: a one-time code to sign another device in as you. */
export interface LinkCodeResponse {
  /** "K7P-4QX": six letters and digits, no lookalikes (0/O, 1/I/L). */
  code: string;
  expiresAt: string;
}

/** POST /api/pilots/link: the pilot a code belongs to (the code is used up). */
export interface LinkResponse {
  pilotId: string;
  displayName: string | null;
}

/** GET /api/pilots/:id/catches: every catch the server has, for the hangar on any device. */
export interface PilotCatch {
  hex: string;
  callsign: string;
  typeCode: string | null;
  typeName: string;
  airlineIcao: string;
  airlineName: string | null;
  registration: string | null;
  photoUrl: string | null;
  photoCredit: string | null;
  yearBuilt: number | null;
  tier: RarityTier;
  xp: number;
  isRemote: boolean;
  /** Epoch ms. */
  caughtAt: number;
}

/**
 * Global chat (2026-12-13, the user: "a global chat for everyone to talk in"). Each message stays
 * for 6 hours and then disappears on its own (rolling; it was fixed 6-hour windows at first). Pilots
 * can share one of their latest catches, which comes with a fun line.
 */
export const CHAT_MAX_LENGTH = 280;
export const CHAT_TTL_MS = 6 * 60 * 60 * 1000;

/** A catch shown in the chat: the plane, its rarity and photo. */
export interface ChatPlane {
  typeName: string;
  airlineName: string | null;
  callsign: string;
  tier: RarityTier;
  photo: { url: string; credit: string | null } | null;
}

export interface ChatMessage {
  id: number;
  /** Who wrote it: a key into `authors` (not the pilot id, which signs a pilot in). */
  author: string;
  text: string;
  /** A shared catch, if this message is one. */
  plane: ChatPlane | null;
  /** ISO time it was sent; it disappears CHAT_TTL_MS later. */
  at: string;
  /** Sent by the pilot asking. */
  mine: boolean;
  /** Emoji reactions, in CHAT_REACTIONS order (only ones someone used). */
  reactions: ChatReaction[];
}

/** Reactions anyone can put on someone else's message (added 2026-12-13, the user: "add reactions in the chat, like emojis to other peoples chats"). */
export const CHAT_REACTIONS = ['👍', '❤️', '😂', '🔥', '😮', '✈️'] as const;
export type ChatReactionEmoji = (typeof CHAT_REACTIONS)[number];

export interface ChatReaction {
  emoji: ChatReactionEmoji;
  count: number;
  /** Whether the pilot asking is one of them. */
  mine: boolean;
}

export interface ChatAuthor {
  name: string;
  /** Small photo data URL, or null for the default avatar. */
  avatar: string | null;
  level: number;
}

export interface ChatResponse {
  /** Oldest first, at most the last 150 of the past 6 hours. */
  messages: ChatMessage[];
  authors: Record<string, ChatAuthor>;
  /** The newest message id (0 if empty). */
  latest: number;
  /** Goes up with every message and reaction: send it back as `since` to ask only for changes. */
  rev: number;
  /** True when nothing changed since `since`; `messages` and `authors` are then empty. */
  unchanged?: boolean;
}

/** One of your latest catches, offered for sharing in the chat. */
export interface ShareableCatch extends ChatPlane {
  catchId: number;
  caughtAt: string;
}
