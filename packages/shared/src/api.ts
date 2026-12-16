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
  /** Different airlines caught in the period. */
  airlines: number;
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
  /** Different airlines they've caught (2026-12-16). */
  airlines: number;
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
  records: {
    rarest: LeaderboardRecord | null;
    mostCatches: LeaderboardRecord | null;
    mostTypes: LeaderboardRecord | null;
    biggest: LeaderboardRecord | null;
    /** Most different airlines (2026-12-16). */
    mostAirlines: LeaderboardRecord | null;
    /** Tops the most games on the Game streaks board (2026-12-16; all time, whatever the period). */
    mostStreaks: LeaderboardRecord | null;
  };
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
  /** Record perks: the game had a friend's wobble on it. */
  wobbled?: boolean;
}

export interface CatchResponse {
  ok: boolean;
  xp?: number;
  error?: string;
  /** Today's challenge after this catch; `justDone` when this catch finished it (bonus paid). */
  challenge?: ChallengeState & { justDone: boolean };
  /** Record perks: you won a wobbled game anyway (XP paid on top). */
  shrug?: { xp: number; by: string };
  /** Record perks: the Catches holder had sniped your next catch and took this much of its XP. */
  sniped?: { by: string; xp: number };
  /** Record perks: the Top XP holder got a tip from this catch (you lose nothing). */
  tip?: { to: string; xp: number };
  /** Record perks: this catch beat a Rarest holder's call-out (XP paid on top). */
  callout?: { xp: number; by: string };
  /**
   * Perfect streak bonus (2026-12-16): this catch was the `n`th perfect game in a row in its catch
   * game (`game`, a GameKind), so its XP got `pct` more (`xp`, already in the catch's XP). From the 3rd.
   */
  streak?: { n: number; pct: number; xp: number; game: string };
}

/**
 * Record perks (2026-12-14, the user: spicy "but they cant be that intense", then "you should get
 * different boosts from the different records", then "a little bit more spicy" (the Medium set), then
 * 5 wobbles a day, higher call-out stakes and Snipe instead of Borrow a sky, which could give away
 * where friends' zones are). Each record on the Last 7 days board gives its holder one perk.
 */
export const PERKS = {
  /** Tip jar (Top XP): the holder gets this share of a friend's catch XP (at least 1; the friend keeps all of theirs), */
  tipShare: 0.05,
  /** up to this much a day. */
  tipCap: 50,
  /**
   * Wobble (Types): this many a day; each makes a friend's next catch game two rarities harder, with
   * a twist and a speed-up of its own (WOBBLE in apps/web/src/games/index.ts; it was 1.5x faster
   * everywhere until 2026-12-16),
   */
  wobblesPerDay: 5,
  /** winning it anyway pays them this, */
  shrugXp: 15,
  /** and losing it (the plane gets away, or they walk away) moves this from them to the wobbler. */
  wobbleLoss: 15,
  /** Snipe (Catches): this many a day; each takes this share of a friend's next catch XP. They aren't told until that catch. */
  snipesPerDay: 5,
  snipeShare: 0.5,
  /** A snipe their catch hasn't hit within this long runs out (hours). */
  snipeHours: 24,
  /** Call-out (Rarest): the friend has this long to catch a plane as rare as the holder's rarest, */
  calloutHours: 24,
  /** for this much; */
  calloutWin: 100,
  /** if they don't, the holder gets this, */
  calloutHold: 50,
  /** and they lose this. */
  calloutLoss: 50,
  /**
   * Ground stop (Airlines, 2026-12-16, the user: "pick one person and one airline they cant catch for
   * the day"): this many a day; each stops one friend catching one airline for this long (hours).
   */
  groundsPerDay: 1,
  groundHours: 24,
  /**
   * Pressure (Streaks, 2026-12-16, the user: "do pressure but 5 times a day"): this many a day; each
   * makes a friend's next catch game allow one miss instead of three. They find out when it starts.
   */
  pressuresPerDay: 5,
  pressureMisses: 1,
} as const;

/**
 * Perfect streak bonus (2026-12-16, the user: "for perfect streaks you should start adding a little
 * bonus after 3 games", then picked same game in a row and a percentage): a perfect game is a catch
 * game won with no misses. From the 3rd perfect game in a row in the same catch game, that catch
 * earns +10%, then 5% more each time, up to +50% (the 11th on). A miss or a loss in that game ends it.
 */
export const STREAK_BONUS = { from: 3, first: 0.1, step: 0.05, max: 0.5 } as const;
export const streakBonusPct = (n: number) => (n < STREAK_BONUS.from ? 0 : Math.round(Math.min(STREAK_BONUS.max, STREAK_BONUS.first + STREAK_BONUS.step * (n - STREAK_BONUS.from)) * 100) / 100);

/** A Tip jar tip on a catch worth `xp`, before the daily cap. */
export const tipFor = (xp: number) => Math.max(1, Math.round(xp * PERKS.tipShare));

/**
 * mostStreaks (2026-12-16, the user: "the person who has the most streak records in individual
 * minigames ... if im top of the leaderboard in most of the games i would get the perk"): whoever
 * tops the most games on the Game streaks board (all time, not the board's period).
 */
export type RecordKey = 'rarest' | 'mostCatches' | 'mostTypes' | 'biggest' | 'mostAirlines' | 'mostStreaks';
export type PerkKind = 'tip' | 'callout' | 'snipe' | 'wobble' | 'ground' | 'pressure';

/** Which perk each record gives (2026-12-14, the user picked this split). */
export const PERK_OF: Record<RecordKey, PerkKind> = { biggest: 'tip', rarest: 'callout', mostCatches: 'snipe', mostTypes: 'wobble', mostAirlines: 'ground', mostStreaks: 'pressure' };
export const PERK_NAME: Record<PerkKind, string> = { tip: 'Tip jar', callout: 'Call-out', snipe: 'Snipe', wobble: 'Wobble', ground: 'Ground stop', pressure: 'Pressure' };

/** GET /api/pilots/:id/perks: your record perks and what's happened to you. */
export interface PerksResponse {
  /** Records you hold on the Last 7 days board (each gives its own perk; empty: none). */
  records: RecordKey[];
  /** Tip jar XP you've had today. */
  tipsToday: number;
  /** Wobble: who you used it on today, one name per wobble (up to PERKS.wobblesPerDay). */
  wobbledToday: string[];
  /** Snipe: who you sniped today, one name per snipe (up to PERKS.snipesPerDay). */
  snipedToday: string[];
  /** Pressure: who you pressured today, one name per use (up to PERKS.pressuresPerDay). */
  pressuredToday: string[];
  /** Call-out: who you called out today (null: still free, if you hold Rarest). */
  calloutToday: string | null;
  /** Your rarest catch's tier this week: what a call-out dares a friend to match. */
  calloutTier: RarityTier | null;
  /** Friends you could use a perk on (everyone else who played this week), with why not, per perk. */
  friends: { key: string; displayName: string; blocked: { callout?: string } }[];
  /** Call-outs on you, still open: who, the rarity to match, and when it runs out (ISO). */
  calledOut: { by: string; tier: RarityTier; endsAt: string }[];
  /** Ground stop: who and which airline you grounded today (null: still free, if you hold Airlines). */
  groundToday: { friend: string; airline: string } | null;
  /** Airlines to choose from for a ground stop: the ones flying around here most this week. */
  groundAirlines: { icao: string; name: string }[];
}

/**
 * GET /api/pilots/:id/grounded: ground stops on you right now (the Airlines holder picked you and an
 * airline). Planes of that airline show "Ground stop" instead of Catch, and the server won't take them.
 */
export interface GroundedResponse {
  items: { airline: string; airlineName: string; by: string; until: string }[];
}

/**
 * GET /api/pilots/:id/perk-news?after=: record-perk events for you since `after` (a bonus_xp id), shown
 * as toasts (2026-12-14, the user: notifications, "dont add anything underneath leaderboard or record
 * to keep track"); the list is GET /perk-log, in Alerts. Without `after`: just `latest`, to start from now.
 */
export interface PerkNewsResponse {
  latest: number;
  items: {
    id: number;
    /**
     * tip / snipe / callout_held / callout_lost / wobble_won / wobble_lost: XP that came to you (or
     * went) from someone else. shrug / callout_won: a friend beat your wobble or matched your call-out
     * (XP to them).
     */
    kind: 'tip' | 'snipe' | 'callout_held' | 'callout_lost' | 'wobble_won' | 'wobble_lost' | 'shrug' | 'callout_won';
    /** The other pilot. */
    who: string;
    xp: number;
  }[];
}

/**
 * GET /api/pilots/:id/perk-log: your record-perk history for the last 7 days, newest first, for the
 * Perks tab in Alerts (2026-12-16, the user picked a perk log there; the toasts still show each one as
 * it happens). Wobbles and snipes on you only show once your catch has revealed them, as before.
 */
export type PerkLogKind =
  | 'tip'
  | 'snipe'
  | 'sniped'
  | 'wobble_won'
  | 'wobble_lost'
  | 'shrug'
  | 'callout_won'
  | 'callout_held'
  | 'callout_lost'
  | 'landing_fee'
  | 'sent_wobble'
  | 'sent_snipe'
  | 'sent_callout'
  | 'sent_ground'
  | 'sent_pressure';
export interface PerkLogResponse {
  items: {
    id: string;
    /** ISO time. */
    at: string;
    kind: PerkLogKind;
    /** The other pilot. */
    who: string;
    /** XP to you (negative: from you); 0 for a perk you sent. With `mine` false, the XP went to them. */
    xp: number;
    /** False: about you, but the XP went to the other pilot (they beat your wobble or matched your call-out). */
    mine: boolean;
  }[];
}

/** POST /api/pilots/:id/attempts: one real catch game, won or lost (Practice doesn't count). */
export interface AttemptBody {
  game: string;
  tier: RarityTier;
  wobbled: boolean;
  won: boolean;
  misses: number;
  ms: number;
}

/** A count and the XP it came to. */
export interface CountXp {
  n: number;
  xp: number;
}

/**
 * GET /api/pilots/:id/logbook: how you've done, for the Logbook under the Hangar's cards. Games have
 * been tracked won or lost since `trackedSince` (catch_attempts); every catch from before that was a
 * won game, so those count as wins too (`earlier`), but their misses, times and the games that got
 * away then are unknown (2026-12-16, the user: "my record in the logbooks arent there for existing
 * accounts"). Perks come from the perk ledger, all time.
 */
export interface LogbookResponse {
  /** When games started being tracked (ISO). */
  trackedSince: string;
  /** Catches from before then: all wins. */
  earlier: number;
  /**
   * Planes that got away before then. Only ever counted on each device (localStorage), so this is the
   * most any of your devices has reported: at least this many.
   */
  escapedEarlier: number;
  /** Tracked games: played, won, and won with no misses. */
  played: number;
  won: number;
  clean: number;
  /** Wobbles on you, all time (perk ledger): beaten and lost. */
  wobbles: { beaten: number; lost: number };
  /**
   * By game, most caught first. won: earlier catches plus tracked wins; played, lost: tracked games;
   * bestStreak: most perfect games (won, no misses) in a row in that game, tracked games only
   * (replaced the quickest win 2026-12-16: most games run a set time, so everyone's was the same).
   */
  games: { game: string; won: number; played: number; lost: number; bestStreak: number }[];
  perks: {
    snipes: CountXp;
    sniped: CountXp;
    wobblesWon: CountXp;
    wobblesLost: CountXp;
    shrugs: CountXp;
    tips: CountXp;
    calloutsHeld: CountXp;
    calloutsWon: CountXp;
    calloutsLost: CountXp;
    /** Perks you've used on friends. */
    sent: { wobble: number; snipe: number; callout: number };
  };
}

/**
 * The Leaderboard's game streaks (2026-12-16, the user: "make a leaderboard on the leaderboard page
 * for the games"): for each catch game, the best perfect streak (won with no misses) anyone has, who has it (opaque board
 * keys, never pilot ids; more than one on a tie), and yours. All time, tracked games only.
 */
export interface GameStreaksResponse {
  games: { game: string; best: number; holders: { key: string; displayName: string; mine: boolean }[]; you: number }[];
}

/** The Hangar's Airline passport: one stamp per airline you've caught. */
export interface PassportResponse {
  airlines: {
    icao: string;
    name: string;
    country: string | null;
    isCargo: boolean;
    /** How many times you've caught it. */
    count: number;
    /** Your first catch of it (ISO). */
    firstAt: string;
    /** Your rarest catch of it. */
    best: RarityTier;
  }[];
  /** Different countries among them (where the airline's country is known). */
  countries: number;
}

/** One of today's challenges for one pilot. */
export interface ChallengeState {
  /** Local date, "YYYY-MM-DD". */
  day: string;
  /** 1, or 2 for the second challenge (level 29+). */
  slot: number;
  /** This one was rerolled today. */
  rerolled: boolean;
  id: string;
  text: string;
  need: number;
  have: number;
  reward: number;
  done: boolean;
  /** When today ends (local midnight), ISO. */
  endsAt: string;
}

/** GET /api/pilots/:id/challenge: today's challenges (one, or two from level 29). */
export interface ChallengeDay {
  challenges: ChallengeState[];
  /** Level 18+ and today's reroll is still unused. */
  canReroll: boolean;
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
