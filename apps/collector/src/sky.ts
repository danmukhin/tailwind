import { overflights, users, type Db } from '@tw/db';
import {
  haversineKm,
  homeCell,
  OVERFLIGHT_KEEP_DAYS,
  OVERFLIGHT_RANGE_KM,
  PASS_GAP_S,
  REDIS_KEYS,
  type LiveAircraft,
} from '@tw/shared';
import { eq, isNotNull, lt, sql } from 'drizzle-orm';
import type { Redis } from 'ioredis';

type Cell = { key: string; lat: number; lon: number };

const CELLS_TTL_MS = 60_000;
let cellsCache: { at: number; cells: Cell[] } | null = null;

/** Every pilot's home cell (deduped). Reloaded at most once a minute. */
async function homeCells(db: Db): Promise<Cell[]> {
  if (cellsCache && Date.now() - cellsCache.at < CELLS_TTL_MS) return cellsCache.cells;
  const rows = await db
    .select({ lat: users.homeLat, lon: users.homeLon })
    .from(users)
    .where(isNotNull(users.homeLat));
  const byKey = new Map<string, Cell>();
  for (const r of rows) if (r.lat != null && r.lon != null) {
    const c = homeCell(r.lat, r.lon);
    byKey.set(c.key, c);
  }
  cellsCache = { at: Date.now(), cells: [...byKey.values()] };
  return cellsCache.cells;
}

/** Degrees of latitude covering the range, for a cheap box check before the exact distance. */
const RANGE_DEG = OVERFLIGHT_RANGE_KM / 111 + 0.01;

/**
 * Home Sky: log every airborne plane within OVERFLIGHT_RANGE_KM of a home cell. The open pass for
 * each cell+plane is remembered in Redis; it ends once the plane hasn't been in range for
 * PASS_GAP_S, and the next sighting starts a new row. Returns the number of planes in range.
 */
export async function logOverflights(db: Db, redis: Redis, planes: LiveAircraft[]): Promise<number> {
  const cells = await homeCells(db);
  if (cells.length === 0) return 0;
  let n = 0;
  for (const cell of cells) {
    const lonDeg = RANGE_DEG / Math.cos((cell.lat * Math.PI) / 180);
    for (const p of planes) {
      if (p.onGround) continue;
      if (Math.abs(p.lat - cell.lat) > RANGE_DEG || Math.abs(p.lon - cell.lon) > lonDeg) continue;
      const km = haversineKm(cell.lat, cell.lon, p.lat, p.lon);
      if (km > OVERFLIGHT_RANGE_KM) continue;
      n++;
      // One bad row must not drop the other planes in this poll.
      await logPass(db, redis, cell.key, p, Math.round(km * 1000)).catch((e) =>
        console.error(`[collector] overflight ${p.hex} @ ${cell.key} failed:`, e instanceof Error ? e.message : e),
      );
    }
  }
  return n;
}

async function logPass(db: Db, redis: Redis, cell: string, p: LiveAircraft, distM: number) {
  const key = REDIS_KEYS.pass(cell, p.hex);
  const seen = new Date(p.seenAt);
  const openId = Number(await redis.get(key));
  if (openId) {
    // Same pass: extend it, and keep the details from the closest point.
    const closer = sql`${distM} < ${overflights.closestM}`;
    await db
      .update(overflights)
      .set({
                // postgres-js can't bind a Date inside raw sql: pass ISO text and cast.
        endedAt: sql`greatest(${overflights.endedAt}, ${seen.toISOString()}::timestamptz)`,
        polls: sql`${overflights.polls} + 1`,
        callsign: p.callsign || sql`${overflights.callsign}`,
        typeCode: sql`coalesce(${p.typeCode}, ${overflights.typeCode})`,
        registration: sql`coalesce(${p.registration}, ${overflights.registration})`,
        closestM: sql`least(${overflights.closestM}, ${distM})`,
        altAtClosestFt: sql`case when ${closer} then ${p.altitudeFt} else ${overflights.altAtClosestFt} end`,
        trackDeg: sql`case when ${closer} then ${p.trackDeg}::real else ${overflights.trackDeg} end`,
      })
      .where(eq(overflights.id, openId));
  } else {
    const [row] = await db
      .insert(overflights)
      .values({
        cell,
        hex: p.hex,
        callsign: p.callsign,
        airlineIcao: p.airlineIcao,
        typeCode: p.typeCode,
        registration: p.registration,
        startedAt: seen,
        endedAt: seen,
        closestM: distM,
        altAtClosestFt: p.altitudeFt,
        trackDeg: p.trackDeg,
      })
      .returning({ id: overflights.id });
    await redis.set(key, String(row!.id), 'EX', PASS_GAP_S);
    return;
  }
  await redis.expire(key, PASS_GAP_S);
}

const PRUNE_EVERY_MS = 24 * 3600_000;
let lastPrune = 0;

/** Once a day, delete passes older than OVERFLIGHT_KEEP_DAYS. */
export async function pruneOverflights(db: Db): Promise<number> {
  if (Date.now() - lastPrune < PRUNE_EVERY_MS) return 0;
  lastPrune = Date.now();
  const cutoff = new Date(Date.now() - OVERFLIGHT_KEEP_DAYS * 86_400_000);
  const gone = await db.delete(overflights).where(lt(overflights.startedAt, cutoff)).returning({ id: overflights.id });
  return gone.length;
}
