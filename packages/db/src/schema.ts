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
  smallint,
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
 * One-time rewards a pilot has earned (ids from packages/shared/src/goals.ts):
 * `set:<id>`, `streak:<date>`, `welcome`. Keeps each reward from repeating.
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

/** Boosts a pilot holds but hasn't used (running boosts live in Redis with a TTL). */
export const pilotBoosts = pgTable(
  'pilot_boosts',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    count: integer('count').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind] })],
);

/**
 * Home Sky overflight log: one row per plane pass within OVERFLIGHT_RANGE_KM of a home cell
 * (packages/shared/src/sky.ts). Keyed by cell, never by user or address. Pruned after
 * OVERFLIGHT_KEEP_DAYS. No foreign key to `aircraft`: planes outside the home region aren't there.
 */
export const overflights = pgTable(
  'overflights',
  {
    id: serial('id').primaryKey(),
    /** Home cell key, e.g. "38.63,-90.20". */
    cell: text('cell').notNull(),
    hex: text('hex').notNull(),
    callsign: text('callsign').notNull(),
    airlineIcao: text('airline_icao').notNull(),
    typeCode: text('type_code'),
    registration: text('registration'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }).notNull(),
    /** Closest horizontal distance to the cell center, metres. */
    closestM: integer('closest_m').notNull(),
    /** Altitude when closest, feet. */
    altAtClosestFt: integer('alt_at_closest_ft').notNull(),
    /** Track when closest, degrees (gives the runway direction in use). */
    trackDeg: real('track_deg'),
    /** Polls the plane was seen in range. */
    polls: integer('polls').notNull().default(1),
  },
  (t) => [index('overflights_cell_time_idx').on(t.cell, t.startedAt), index('overflights_started_idx').on(t.startedAt)],
);

/**
 * Spotter alert rules: "tell me when any B748 / any Lufthansa / anything Rare or better / N123AB
 * comes within N km of home". Matched against the live snapshot by /api/spotter/matches.
 */
export const spotterRules = pgTable(
  'spotter_rules',
  {
    id: serial('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** 'type' (ICAO type code or its start, e.g. "B74"), 'airline' (ICAO code), 'tier' (at least), 'registration'. */
    kind: text('kind').notNull(),
    value: text('value').notNull(),
    /** Watch this far from home, km. */
    radiusKm: integer('radius_km').notNull().default(100),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('spotter_rules_user_idx').on(t.userId)],
);

// ─── Flight Odds (see FLIGHT_ODDS_PLAN.md) ─────────────────────────────────────

/**
 * Every US airline flight from the BTS On-Time Performance data (marketing-carrier files), one row
 * per flight leg. Times are local clock times as BTS gives them: hhmm integers (e.g. 1435), where
 * 2400 means midnight. Delays are minutes (negative = early). Loaded by apps/odds (npm run odds:import),
 * one calendar month at a time: a month is deleted and reloaded as a whole.
 */
export const ontimeFlights = pgTable(
  'ontime_flights',
  {
    flightDate: date('flight_date').notNull(),
    /** Airline the ticket is sold under, IATA code (e.g. DL), and its flight number: what passengers see. */
    mktCarrier: text('mkt_carrier').notNull(),
    mktFlight: integer('mkt_flight').notNull(),
    /** Airline that actually flies it (e.g. OO for SkyWest) and its own flight number. */
    opCarrier: text('op_carrier').notNull(),
    opFlight: integer('op_flight'),
    tail: text('tail'),
    origin: text('origin').notNull(),
    dest: text('dest').notNull(),
    crsDep: smallint('crs_dep'),
    depTime: smallint('dep_time'),
    depDelay: smallint('dep_delay'),
    taxiOut: smallint('taxi_out'),
    wheelsOff: smallint('wheels_off'),
    wheelsOn: smallint('wheels_on'),
    taxiIn: smallint('taxi_in'),
    crsArr: smallint('crs_arr'),
    arrTime: smallint('arr_time'),
    arrDelay: smallint('arr_delay'),
    cancelled: boolean('cancelled').notNull(),
    /** A carrier, B weather, C National Airspace System, D security. */
    cancelCode: text('cancel_code'),
    diverted: boolean('diverted').notNull(),
    distanceMi: smallint('distance_mi'),
  },
  (t) => [
    index('ontime_flight_idx').on(t.mktCarrier, t.mktFlight, t.flightDate),
    index('ontime_route_idx').on(t.origin, t.dest, t.flightDate),
    index('ontime_date_idx').on(t.flightDate),
  ],
);

/** Which BTS months are loaded, so imports can skip or replace them. */
export const ontimeImports = pgTable('ontime_imports', {
  /** YYYY-MM */
  month: text('month').primaryKey(),
  rows: integer('rows').notNull(),
  importedAt: timestamp('imported_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── Connection Guide (see CONNECTION_GUIDE_PLAN.md) ───────────────────────────

/**
 * One airport's map: terminals, bridges, gates, runways, taxiways, aprons and airport trains as a
 * GeoJSON FeatureCollection, built from OpenStreetMap (Overpass) by apps/api/src/guide/osm.ts.
 * Fetched once and cached here; refreshed when older than GUIDE_AIRPORT_MAX_AGE_DAYS.
 */
export const guideAirports = pgTable('guide_airports', {
  iata: text('iata').primaryKey(),
  name: text('name').notNull(),
  lat: real('lat').notNull(),
  lon: real('lon').notNull(),
  geojson: jsonb('geojson').notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
});
