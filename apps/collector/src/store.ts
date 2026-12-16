import { aircraft, areaSightings, counters, sightings, trafficCells, type Db } from '@tw/db';
import {
  areaFor,
  areaKey,
  haversineKm,
  LOCAL_WINDOW_DAYS,
  localDate,
  LOW_TRAFFIC_FT,
  REDIS_KEYS,
  TRAIL_POINTS,
  trafficCell,
  type Coverage,
  type LiveAircraft,
  type LiveSnapshot,
} from '@tw/shared';
import { lt, sql } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import type { Config } from './config.ts';

const CHUNK = 500;

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Upsert airframes and today's sightings for one poll. Every plane in every coverage area gets an
 * airframe row (catches point at it, and the photo lookup fills it in), but sightings, and so
 * rarity, stay about the home region.
 */
export async function saveSightings(db: Db, cfg: Config, planes: LiveAircraft[], home: Coverage): Promise<void> {
  // Postgres rejects an upsert batch that touches the same row twice, so dedupe by hex.
  const unique = [...new Map(planes.map((p) => [p.hex, p])).values()];
  if (unique.length === 0) return;

  for (const batch of chunks(unique, CHUNK)) {
    await db
      .insert(aircraft)
      .values(
        batch.map((p) => ({
          hex: p.hex,
          registration: p.registration,
          typeCode: p.typeCode,
          airlineIcao: p.airlineIcao,
          firstSeenAt: new Date(p.seenAt),
          lastSeenAt: new Date(p.seenAt),
        })),
      )
      .onConflictDoUpdate({
        target: aircraft.hex,
        set: {
          registration: sql`coalesce(excluded.registration, ${aircraft.registration})`,
          typeCode: sql`coalesce(excluded.type_code, ${aircraft.typeCode})`,
          airlineIcao: sql`excluded.airline_icao`,
          lastSeenAt: sql`excluded.last_seen_at`,
        },
      });

    const local = batch.filter((p) => haversineKm(p.lat, p.lon, home.lat, home.lon) <= home.radiusKm);
    if (local.length === 0) continue;
    await db
      .insert(sightings)
      .values(
        local.map((p) => ({
          hex: p.hex,
          day: localDate(p.seenAt, cfg.REGION_TZ),
          callsign: p.callsign,
          airlineIcao: p.airlineIcao,
          typeCode: p.typeCode,
          firstSeenAt: new Date(p.seenAt),
          lastSeenAt: new Date(p.seenAt),
          closestKm: haversineKm(cfg.REGION_LAT, cfg.REGION_LON, p.lat, p.lon),
          maxAltitudeFt: p.altitudeFt,
        })),
      )
      .onConflictDoUpdate({
        target: [sightings.hex, sightings.day],
        set: {
          callsign: sql`excluded.callsign`,
          airlineIcao: sql`excluded.airline_icao`,
          typeCode: sql`coalesce(excluded.type_code, ${sightings.typeCode})`,
          lastSeenAt: sql`excluded.last_seen_at`,
          closestKm: sql`least(${sightings.closestKm}, excluded.closest_km)`,
          maxAltitudeFt: sql`greatest(${sightings.maxAltitudeFt}, excluded.max_altitude_ft)`,
        },
      });
  }
}

const POLLS_KEY = 'traffic_polls';

type CellCount = { lat: number; lon: number; n: number; low: number };

async function addCells(db: Db, cells: Map<string, CellCount>, polls: number) {
  for (const part of chunks([...cells.entries()], CHUNK)) {
    await db
      .insert(trafficCells)
      .values(part.map(([cell, c]) => ({ cell, lat: c.lat, lon: c.lon, aircraftPolls: c.n, lowPolls: c.low })))
      .onConflictDoUpdate({
        target: trafficCells.cell,
        set: {
          aircraftPolls: sql`${trafficCells.aircraftPolls} + excluded.aircraft_polls`,
          lowPolls: sql`${trafficCells.lowPolls} + excluded.low_polls`,
        },
      });
  }
  await db
    .insert(counters)
    .values({ key: POLLS_KEY, value: polls })
    .onConflictDoUpdate({ target: counters.key, set: { value: sql`${counters.value} + ${polls}` } });
}

function count(cells: Map<string, CellCount>, lat: number, lon: number, altitudeFt: number) {
  const c = trafficCell(lat, lon);
  const cur = cells.get(c.key) ?? { lat: c.lat, lon: c.lon, n: 0, low: 0 };
  cur.n++;
  if (altitudeFt < LOW_TRAFFIC_FT) cur.low++;
  cells.set(c.key, cur);
}

/**
 * Measured traffic density: each poll, count airborne airliners per grid cell. The fairness
 * score in the API reads this to tell busy areas (airport corridors, airways) from quiet ones.
 */
export async function recordTraffic(db: Db, planes: LiveAircraft[]) {
  const cells = new Map<string, CellCount>();
  for (const p of planes) if (!p.onGround) count(cells, p.lat, p.lon, p.altitudeFt);
  await addCells(db, cells, 1);
}

/**
 * First run only: seed the density grid from the ~30 minutes of position trails already in
 * Redis, so placement scores have real data straight away.
 */
export async function backfillTraffic(db: Db, redis: Redis) {
  const [existing] = await db.select().from(counters).where(sql`${counters.key} = ${POLLS_KEY}`);
  if (existing) return 0;
  const cells = new Map<string, CellCount>();
  let longest = 0;
  let cursor = '0';
  do {
    const [next, keys] = await redis.scan(cursor, 'MATCH', 'trail:*', 'COUNT', 500);
    cursor = next;
    for (const key of keys) {
      const pts = await redis.lrange(key, 0, -1);
      longest = Math.max(longest, pts.length);
      for (const pt of pts) {
        const [lat, lon, alt] = pt.split(',').map(Number);
        if (Number.isFinite(lat) && Number.isFinite(lon) && (alt ?? 0) > 0) count(cells, lat!, lon!, alt!);
      }
    }
  } while (cursor !== '0');
  if (longest > 0) await addCells(db, cells, longest);
  return longest;
}

/**
 * Keep a short position trail per plane (last ~30 min at one point per poll) so the app can
 * draw where it has been. Lives in Redis only and expires an hour after the plane is last seen.
 */
export async function pushTrails(redis: Redis, planes: LiveAircraft[]) {
  if (planes.length === 0) return;
  const pipe = redis.pipeline();
  for (const p of planes) {
    const key = REDIS_KEYS.trail(p.hex);
    pipe.rpush(key, `${p.lat.toFixed(4)},${p.lon.toFixed(4)},${p.altitudeFt},${p.seenAt}`);
    pipe.ltrim(key, -TRAIL_POINTS, -1);
    pipe.expire(key, 3600);
  }
  await pipe.exec();
}

/** Store the latest snapshot for the API and notify subscribers. */
export async function publishSnapshot(redis: Redis, planes: LiveAircraft[], generatedAt: number, coverage: Coverage, areas: Coverage[]) {
  const snapshot: LiveSnapshot = { generatedAt, aircraft: planes, coverage, areas };
  const json = JSON.stringify(snapshot);
  // Expire so a dead collector doesn't leave stale planes on everyone's screen.
  await redis.set(REDIS_KEYS.liveSnapshot, json, 'EX', 60);
  await redis.publish(REDIS_KEYS.liveChannel, json);
}

/** Airframes already counted for each area today ("area|hex"), so each poll only writes new ones. */
let counted = { day: '', keys: new Set<string>() };
let lastPrune = 0;

/**
 * Local rarity's counts: which airframes each watched area saw today. A plane in two overlapping
 * areas counts for the one whose center is nearest, the same rule the API uses to judge it.
 */
export async function recordAreaSightings(db: Db, cfg: Config, areas: Coverage[], planes: LiveAircraft[]): Promise<void> {
  const day = localDate(Date.now(), cfg.REGION_TZ);
  if (counted.day !== day) counted = { day, keys: new Set() };
  const fresh = new Map<string, typeof areaSightings.$inferInsert>();
  for (const p of planes) {
    const area = areaFor(areas, p.lat, p.lon);
    if (!area) continue;
    const key = `${areaKey(area)}|${p.hex}`;
    if (!counted.keys.has(key)) fresh.set(key, { area: areaKey(area), day, hex: p.hex, typeCode: p.typeCode, airlineIcao: p.airlineIcao });
  }
  for (const batch of chunks([...fresh.entries()], CHUNK)) {
    await db.insert(areaSightings).values(batch.map(([, row]) => row)).onConflictDoNothing();
    // Remembered only once written, so a failed write is tried again next poll.
    for (const [key] of batch) counted.keys.add(key);
  }
  // Once an hour, drop counts older than the window.
  if (Date.now() - lastPrune > 3600_000) {
    lastPrune = Date.now();
    const cutoff = localDate(Date.now() - LOCAL_WINDOW_DAYS * 86_400_000, cfg.REGION_TZ);
    await db.delete(areaSightings).where(lt(areaSightings.day, cutoff));
  }
}
