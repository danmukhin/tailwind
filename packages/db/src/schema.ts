import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const rarityTier = pgEnum('rarity_tier', [
  'common',
  'uncommon',
  'rare',
  'epic',
  'legendary',
]);

// ─── Reference data ──────────────────────────────────────────────────────────

/** ICAO type designators, e.g. B738 → "Boeing 737-800". Seeded in week 3. */
export const aircraftTypes = pgTable('aircraft_types', {
  code: text('code').primaryKey(),
  name: text('name').notNull(),
  manufacturer: text('manufacturer'),
  isWidebody: boolean('is_widebody').notNull().default(false),
});

export const airlines = pgTable('airlines', {
  icao: text('icao').primaryKey(),
  iata: text('iata'),
  name: text('name').notNull(),
  country: text('country'),
  radioCallsign: text('radio_callsign'),
  isCargo: boolean('is_cargo').notNull().default(false),
});

/** Cached adsbdb lookups: callsign → origin/destination. */
export const routes = pgTable('routes', {
  callsign: text('callsign').primaryKey(),
  airlineIcao: text('airline_icao'),
  originIcao: text('origin_icao'),
  originIata: text('origin_iata'),
  originName: text('origin_name'),
  originLat: real('origin_lat'),
  originLon: real('origin_lon'),
  destinationIcao: text('destination_icao'),
  destinationIata: text('destination_iata'),
  destinationName: text('destination_name'),
  destinationLat: real('destination_lat'),
  destinationLon: real('destination_lon'),
  /** False when adsbdb had no route — so we don't keep re-asking. */
  found: boolean('found').notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * FAA aircraft registry (US-registered, multi-engine airplanes only), keyed by Mode S hex.
 * Imported from the FAA's free ReleasableAircraft.zip with `npm run registry:import`.
 * Owner names are kept only for organizations, never individuals.
 */
export const registry = pgTable('registry', {
  hex: text('hex').primaryKey(),
  nNumber: text('n_number').notNull(),
  serial: text('serial'),
  yearBuilt: integer('year_built'),
  manufacturer: text('manufacturer'),
  model: text('model'),
  seats: integer('seats'),
  engines: integer('engines'),
  ownerName: text('owner_name'),
  ownerCity: text('owner_city'),
  ownerState: text('owner_state'),
  /** FAA type registrant code: 3 corporation, 5 government, 7 LLC, 8 non-citizen corp, … */
  ownerType: integer('owner_type'),
  registeredOn: date('registered_on'),
  airworthyOn: date('airworthy_on'),
});

// ─── Collected data ──────────────────────────────────────────────────────────

/** One row per airframe ever seen. */
export const aircraft = pgTable('aircraft', {
  hex: text('hex').primaryKey(),
  registration: text('registration'),
  typeCode: text('type_code'),
  /** Most recent operator, parsed from callsign. */
  airlineIcao: text('airline_icao'),
  photoUrl: text('photo_url'),
  photoLargeUrl: text('photo_large_url'),
  photoCredit: text('photo_credit'),
  photoLink: text('photo_link'),
  photoCheckedAt: timestamp('photo_checked_at', { withTimezone: true }),
  firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * One row per aircraft per local day in the region. This is what the rarity engine
 * and Sky Report are computed from — we deliberately don't store every position.
 */
export const sightings = pgTable(
  'sightings',
  {
    id: serial('id').primaryKey(),
    hex: text('hex')
      .notNull()
      .references(() => aircraft.hex),
    /** Local date in REGION_TZ, YYYY-MM-DD. */
    day: date('day').notNull(),
    callsign: text('callsign').notNull(),
    airlineIcao: text('airline_icao').notNull(),
    typeCode: text('type_code'),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull(),
    /** Closest distance to the region center during the day, km. */
    closestKm: real('closest_km').notNull(),
    maxAltitudeFt: integer('max_altitude_ft').notNull().default(0),
  },
  (t) => [
    uniqueIndex('sightings_hex_day_uq').on(t.hex, t.day),
    index('sightings_day_idx').on(t.day),
    index('sightings_combo_idx').on(t.typeCode, t.airlineIcao),
  ],
);

// ─── Computed data ───────────────────────────────────────────────────────────

/** Rarity per (type, airline) combo, recomputed hourly from sightings. */
export const rarityStats = pgTable(
  'rarity_stats',
  {
    typeCode: text('type_code').notNull(),
    airlineIcao: text('airline_icao').notNull(),
    sightingCount: integer('sighting_count').notNull(),
    tier: rarityTier('tier').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.typeCode, t.airlineIcao] })],
);

export const skyReports = pgTable('sky_reports', {
  day: date('day').primaryKey(),
  /** Free-form report payload (busiest hour, rarest visitor, etc). */
  data: jsonb('data').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── Users & game ────────────────────────────────────────────────────────────

export const users = pgTable('users', {
  /** Clerk user id. */
  id: text('id').primaryKey(),
  displayName: text('display_name'),
  /** Home location, rounded to ~1 km for privacy. Zones are placed relative to it. */
  homeLat: real('home_lat'),
  homeLon: real('home_lon'),
  /** 'gps' or 'map' (picked by hand, limited to one change per cooldown). */
  homeSource: text('home_source'),
  homeSetAt: timestamp('home_set_at', { withTimezone: true }),
  /** Small JPEG data URL (128 px), or null for the default plane avatar. */
  avatar: text('avatar'),
  /** The live coverage area this pilot's home falls in (see coverageAreas). */
  areaId: integer('area_id'),
  xp: integer('xp').notNull().default(0),
  /**
   * The pilot's IANA time zone from their browser (added 2026-12-13), so "today" (one catch per plane
   * a day, the daily challenge) turns over at their own midnight. Null: the region's (REGION_TZ).
   */
  timeZone: text('time_zone'),
  alertMinTier: rarityTier('alert_min_tier').notNull().default('epic'),
  alertsEnabled: boolean('alerts_enabled').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const catches = pgTable(
  'catches',
  {
    id: serial('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    hex: text('hex')
      .notNull()
      .references(() => aircraft.hex),
    callsign: text('callsign').notNull(),
    typeCode: text('type_code'),
    airlineIcao: text('airline_icao').notNull(),
    tier: rarityTier('tier').notNull(),
    xpEarned: integer('xp_earned').notNull(),
    lat: real('lat').notNull(),
    lon: real('lon').notNull(),
    distanceKm: real('distance_km').notNull(),
    isRemote: boolean('is_remote').notNull().default(false),
    caughtAt: timestamp('caught_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('catches_user_idx').on(t.userId), index('catches_user_hex_idx').on(t.userId, t.hex)],
);

export const userBadges = pgTable(
  'user_badges',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Badge ids are defined in code (packages/shared), not in the DB. */
    badgeId: text('badge_id').notNull(),
    earnedAt: timestamp('earned_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.badgeId] })],
);

/** Detection zones: circles a pilot places on the map; planes inside an active one can be caught. */
export const zones = pgTable(
  'zones',
  {
    id: serial('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    lat: real('lat').notNull(),
    lon: real('lon').notNull(),
    radiusKm: real('radius_km').notNull(),
    /** Fairness report at placement time (multiplier, rating, reasons). */
    fairness: jsonb('fairness').notNull(),
    multiplier: real('multiplier').notNull(),
    /** Starts catching at this time (placement + settle delay). */
    activeAt: timestamp('active_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('zones_user_idx').on(t.userId)],
);

/**
 * Measured traffic density: for each ~0.05° grid cell, how many aircraft-polls the collector
 * has seen there (one plane present during one 10 s poll = 1). Divided by the number of polls,
 * that's the average number of airborne planes in the cell at any moment.
 */
export const trafficCells = pgTable('traffic_cells', {
  cell: text('cell').primaryKey(),
  lat: real('lat').notNull(),
  lon: real('lon').notNull(),
  aircraftPolls: integer('aircraft_polls').notNull().default(0),
  /** Of those, planes below 10,000 ft (terminal-area traffic). */
  lowPolls: integer('low_polls').notNull().default(0),
});

/** Small counters (e.g. total polls behind traffic_cells). */
export const counters = pgTable('counters', {
  key: text('key').primaryKey(),
  value: integer('value').notNull().default(0),
});

/**
 * Live coverage areas: circles the collector watches. The home region is always watched; others
 * are created around pilots who live or travel elsewhere, and dropped after a week unused.
 */
export const coverageAreas = pgTable('coverage_areas', {
  id: serial('id').primaryKey(),
  lat: real('lat').notNull(),
  lon: real('lon').notNull(),
  radiusKm: real('radius_km').notNull(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }).notNull().defaultNow(),
  /** Last time the collector got data for it (null = not polled yet). */
  lastPolledAt: timestamp('last_polled_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * One-time rewards pilots earned while collection sets existed (removed 2026-12-11). Nothing writes
 * here any more; the table stays so a deploy never has to drop it (and its rows) on a live server.
 */
export const pilotAwards = pgTable(
  'pilot_awards',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    awardId: text('award_id').notNull(),
    earnedAt: timestamp('earned_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.awardId] })],
);

/**
 * Daily challenges a pilot finished (added 2026-12-12): one row per pilot per local day, so the bonus
 * is paid once. Which challenge it was comes from the pilot id and the day (see @tw/shared challenge.ts).
 */
export const challengeCompletions = pgTable(
  'challenge_completions',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    day: text('day').notNull(),
    challengeId: text('challenge_id').notNull(),
    xp: integer('xp').notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

/**
 * Which airframes each watched area saw on each day (added 2026-12-13), for local rarity: how often
 * a type + airline combo flies through a player's own skies. One row per area, day and airframe;
 * the collector keeps the last 30 days. `area` is the area's center (see `areaKey` in @tw/shared).
 */
export const areaSightings = pgTable(
  'area_sightings',
  {
    area: text('area').notNull(),
    day: text('day').notNull(),
    hex: text('hex').notNull(),
    typeCode: text('type_code'),
    airlineIcao: text('airline_icao').notNull(),
  },
  (t) => [primaryKey({ columns: [t.area, t.day, t.hex] })],
);

/**
 * My Airport (added 2026-12-13): what each pilot has built on each plot ('runway' or n1–n4, s1–s4),
 * and at which level. XP spent is worked out from these and the catalog in @tw/shared airport.ts,
 * so there's no balance to drift.
 */
export const airportBuilds = pgTable(
  'airport_builds',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    plot: text('plot').notNull(),
    piece: text('piece').notNull(),
    level: integer('level').notNull(),
    builtAt: timestamp('built_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.plot] })],
);

/** My Airport: which caught plane is parked at each gate, stand or bay ('plot:index'). One spot per catch. */
export const airportSpots = pgTable(
  'airport_spots',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    spot: text('spot').notNull(),
    catchId: integer('catch_id')
      .notNull()
      .references(() => catches.id, { onDelete: 'cascade' }),
    parkedAt: timestamp('parked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.spot] }), uniqueIndex('airport_spots_catch_idx').on(t.userId, t.catchId)],
);

/**
 * Unused since 2026-12-13: My Airport briefly earned cash (cash collected, banked, a clock), then was
 * reworked so the airport boosts catch XP instead. Kept so `db:push` on deploy never drops the table
 * (schema changes here are additive only). Nothing reads or writes it.
 */
export const airportMeta = pgTable('airport_meta', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  cashEarned: integer('cash_earned').notNull().default(0),
  banked: integer('banked').notNull().default(0),
  clockAt: timestamp('clock_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── Record perks (2026-12-14) ───────────────────────────────────────────────

/**
 * XP that isn't a catch or a daily challenge: record perks. 'tip' (a record holder's +1 when a
 * friend catches), 'shrug' (+10 for winning a wobbled game), 'landing_fee' (+5 when a record holder
 * borrows your sky). It counts on the leaderboards like catch XP, and is added to users.xp too.
 */
export const bonusXp = pgTable(
  'bonus_xp',
  {
    id: serial('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    xp: integer('xp').notNull(),
    reason: text('reason').notNull(),
    /** The other pilot (who caught, who wobbled, who landed); null once they're gone. */
    fromUserId: text('from_user_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('bonus_xp_user_idx').on(t.userId)],
);

/**
 * Record perks a holder used: one row per pilot, perk ('wobble' | 'borrow' | 'callout') and their
 * local day, so each is once a day. `friendId` is who it was used on (for a borrow, whose sky).
 */
export const perkUses = pgTable(
  'perk_uses',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    perk: text('perk').notNull(),
    day: text('day').notNull(),
    friendId: text('friend_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /**
     * Wobble: when the friend's catch game started with it (null: still waiting for them).
     * Call-out: when it was settled (null: still open).
     */
    usedAt: timestamp('used_at', { withTimezone: true }),
    /** Wobble: the friend won that game anyway. Call-out: the friend matched it (else the holder kept it). */
    shrugged: boolean('shrugged').notNull().default(false),
    /**
     * Call-out: the rarity the friend has to match (the holder's rarest that week). Added 2026-12-14.
     * Ground stop: the airline (ICAO) the friend can't catch.
     */
    detail: text('detail'),
  },
  (t) => [primaryKey({ columns: [t.userId, t.perk, t.day] }), index('perk_uses_friend_idx').on(t.friendId)],
);

/**
 * Every catch game played for real (2026-12-16, the user picked the Hangar's Logbook: "a summary of
 * how succesful you were or some history"). Catches only keep wins, so this is the one place a lost
 * game is kept: which game, the plane's rarity, whether it was wobbled, won or not (closing the
 * game once it's started counts as not), misses, and how long it took. Practice isn't counted.
 */
export const catchAttempts = pgTable(
  'catch_attempts',
  {
    id: serial('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The minigame (GameKind in apps/web/src/games/index.ts). */
    game: text('game').notNull(),
    tier: rarityTier('tier').notNull(),
    wobbled: boolean('wobbled').notNull().default(false),
    won: boolean('won').notNull(),
    misses: integer('misses').notNull().default(0),
    /** From the game starting to the win or the loss, milliseconds. */
    ms: integer('ms').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('catch_attempts_user_idx').on(t.userId)],
);
