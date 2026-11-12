import { aircraft, sightings, type Db } from '@tw/db';
import { haversineKm, localDate, REDIS_KEYS, TRAIL_POINTS, type LiveAircraft, type LiveSnapshot } from '@tw/shared';
import { sql } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import type { Config } from './config.ts';

const CHUNK = 500;

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Upsert airframes and today's sightings for one poll. */
export async function saveSightings(db: Db, cfg: Config, planes: LiveAircraft[]): Promise<void> {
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

    await db
      .insert(sightings)
      .values(
        batch.map((p) => ({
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
export async function publishSnapshot(redis: Redis, planes: LiveAircraft[], generatedAt: number) {
  const snapshot: LiveSnapshot = { generatedAt, aircraft: planes };
  const json = JSON.stringify(snapshot);
  // Expire so a dead collector doesn't leave stale planes on everyone's screen.
  await redis.set(REDIS_KEYS.liveSnapshot, json, 'EX', 60);
  await redis.publish(REDIS_KEYS.liveChannel, json);
}
