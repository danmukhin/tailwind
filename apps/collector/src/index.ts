import dns from 'node:dns';
import { coverageAreas, createDb, type Db } from '@tw/db';
import { AREA_IDLE_MS, haversineKm, REDIS_KEYS, type Coverage, type LiveAircraft } from '@tw/shared';
import { and, eq, gt } from 'drizzle-orm';
import { Redis } from 'ioredis';
import { fetchAirliners, requestGapMs } from './adsb.ts';
import { config } from './config.ts';
import { Enricher } from './enrich.ts';
import { backfillTraffic, publishSnapshot, pushTrails, recordAreaSightings, recordTraffic, saveSightings } from './store.ts';

// Some image and data hosts publish an IPv6 address first; on networks where IPv6 doesn't route,
// Node's fetch waits 10 s on it and fails. Try IPv4 first.
dns.setDefaultResultOrder('ipv4first');

const isDryRun = process.argv.includes('--dry-run');

async function dryRun() {
  console.log(
    `Fetching aircraft within ${config.REGION_RADIUS_NM} nm of (${config.REGION_LAT}, ${config.REGION_LON})…`,
  );
  const { total, airliners } = await fetchAirliners(
    config.REGION_LAT,
    config.REGION_LON,
    config.REGION_RADIUS_NM,
  );
  console.log(`${total} aircraft total, ${airliners.length} airliners.\n`);
  console.table(
    airliners.slice(0, 20).map((p) => ({
      callsign: p.callsign,
      airline: p.airlineIcao,
      type: p.typeCode,
      reg: p.registration,
      altFt: p.altitudeFt,
      kt: p.groundSpeedKt,
    })),
  );

  const byType = new Map<string, number>();
  for (const p of airliners) byType.set(p.typeCode ?? '?', (byType.get(p.typeCode ?? '?') ?? 0) + 1);
  const top = [...byType.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  console.log('Most common types right now:', top.map(([t, n]) => `${t}×${n}`).join(', '));
}

async function main() {
  // A stray background failure is logged, not fatal: one dropped promise shouldn't stop live data.
  process.on('unhandledRejection', (err) => console.error('[collector] unhandled rejection:', err instanceof Error ? err.message : err));
  const { db, close } = createDb(config.DATABASE_URL);
  const redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: 2 });
  const enricher = new Enricher(db, config, redis);
  await enricher.init();
  const seeded = await backfillTraffic(db, redis).catch((e) => (console.error('[collector] traffic backfill failed', e), 0));
  if (seeded) console.log(`[collector] seeded traffic density from ${seeded} polls of recent trails`);

  console.log(
    `[collector] polling areas in use, one request every ${(requestGapMs() / 1000).toFixed(1)} s; ` +
      `home region ${config.REGION_RADIUS_NM} nm around (${config.REGION_LAT}, ${config.REGION_LON})`,
  );

  let stopping = false;
  const shutdown = async () => {
    stopping = true;
    console.log('[collector] shutting down…');
    redis.disconnect();
    await close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  const homeRegion: Coverage = { lat: config.REGION_LAT, lon: config.REGION_LON, radiusKm: config.REGION_RADIUS_NM * 1.852 };

  /**
   * One ADS-B request at a time, rotating through the areas, at most one per `requestGapMs()`
   * (2.5 s, longer after a 429). Polling all 7 areas back to back every 10 s got the server rate
   * limited by adsb.fi on 2026-12-16 and live data went dark for everyone. Each area's latest
   * answer is kept for up to two minutes and the snapshot is rebuilt from all of them after every
   * request, so the map never empties while an area waits its turn.
   */
  const latest = new Map<string, Polled>();
  /** When each area was last asked for, so a new area that keeps failing can't hog every turn. */
  const lastTry = new Map<string, number>();
  let turn = 0;
  let lastRecord = 0;
  let lastLog = 0;

  while (!stopping) {
    const started = Date.now();
    try {
      // Only areas someone has the app open in right now (the home region included).
      const areas = await areasInUse(db, redis, homeRegion);
      if (areas.length === 0) {
        // Nobody is looking: no requests at all. The kept answers go, the snapshot expires.
        latest.clear();
        await redis.set(REDIS_KEYS.collectorHealth, 'idle', 'EX', 60);
        if (Date.now() - lastLog >= 10 * 60_000) {
          lastLog = Date.now();
          console.log('[collector] no area in use: idle');
        }
        await new Promise((r) => setTimeout(r, IDLE_CHECK_MS));
        continue;
      }
      // An area that just came into use (no answer kept yet, not tried in the last half minute)
      // goes first, so its planes show up within seconds; otherwise take turns.
      const area =
        areas.find((a) => !latest.has(areaKey(a)) && Date.now() - (lastTry.get(areaKey(a)) ?? 0) > 30_000) ?? areas[turn++ % areas.length]!;
      lastTry.set(areaKey(area), Date.now());
      try {
        // adsb.lol only stands in for the home region: its 500 requests a day are a backup, not a feed.
        const r = await fetchAirliners(area.lat, area.lon, area.radiusKm / 1.852, { fallback: area.id == null });
        latest.set(areaKey(area), { at: Date.now(), planes: r.airliners, total: r.total, source: r.source, fetchedAt: r.fetchedAt });
        if (area.id != null) await db.update(coverageAreas).set({ lastPolledAt: new Date() }).where(eq(coverageAreas.id, area.id));
        // One trail point per fresh report (re-sending a kept answer would only repeat points).
        await pushTrails(redis, r.airliners);
      } catch (err) {
        console.error(`[collector] area ${area.id ?? 'home'} failed:`, err instanceof Error ? err.message : err);
      }

      // Drop answers that are too old, or for areas nobody uses any more.
      const active = new Set(areas.map(areaKey));
      for (const [k, v] of latest) if (!active.has(k) || Date.now() - v.at > KEEP_MS) latest.delete(k);
      if (latest.size === 0) {
        await redis.set(REDIS_KEYS.collectorHealth, 'failing', 'EX', 60);
        throw new Error('no area in use has answered in the last two minutes');
      }

      // Overlapping areas see the same planes: keep the freshest report of each.
      const byHex = new Map<string, LiveAircraft>();
      for (const v of latest.values()) {
        for (const p of v.planes) {
          const prev = byHex.get(p.hex);
          if (!prev || p.seenAt > prev.seenAt) byHex.set(p.hex, p);
        }
      }
      const airliners = [...byHex.values()];
      const fetchedAt = Math.max(...[...latest.values()].map((v) => v.fetchedAt));
      await publishSnapshot(redis, airliners, fetchedAt, homeRegion, areas.map(({ lat, lon, radiusKm }) => ({ lat, lon, radiusKm })));
      await redis.set(REDIS_KEYS.collectorHealth, 'ok', 'EX', 60);

      // The database side (airframes, sightings, traffic density, local rarity, photo and route
      // lookups) keeps its old pace: once per poll interval, on the merged picture.
      if (Date.now() - lastRecord >= config.POLL_INTERVAL_MS) {
        lastRecord = Date.now();
        await Promise.all([
          // Airframes for every area; sightings only for the home region.
          saveSightings(db, config, airliners, homeRegion),
          recordTraffic(db, airliners),
          recordAreaSightings(db, config, areas, airliners),
        ]);
        enricher.enqueue(airliners);
      }

      if (Date.now() - lastLog >= 60_000) {
        lastLog = Date.now();
        const { routes, photos } = enricher.pending;
        const sources = [...new Set([...latest.values()].map((v) => v.source))].join('+');
        console.log(
          `[collector] ${airliners.length} airliners in ${latest.size}/${areas.length} ${areas.length === 1 ? 'area' : 'areas'} via ${sources}, ` +
            `one request every ${(requestGapMs() / 1000).toFixed(1)} s · enrich queue: ${routes} routes, ${photos} photos`,
        );
      }
    } catch (err) {
      console.error('[collector] poll failed:', err instanceof Error ? err.message : err);
    }
    const wait = Math.max(0, requestGapMs() - (Date.now() - started));
    await new Promise((r) => setTimeout(r, wait));
  }
}

type Area = Coverage & { id: number | null };
/** An area's latest answer. */
type Polled = { at: number; planes: LiveAircraft[]; total: number; source: string; fetchedAt: number };
/** How long an area's last answer stays on the map while it waits for (or misses) its next turn. */
const KEEP_MS = 120_000;
const areaKey = (a: Coverage) => `${a.lat.toFixed(2)},${a.lon.toFixed(2)}`;
/** While idle, how often to look for an area coming into use. */
const IDLE_CHECK_MS = 2000;

/**
 * Areas to poll: the home region and this week's coverage areas, but only those an open app has
 * asked about in the last few minutes (`REDIS_KEYS.areaInUse`). An area whose center sits within
 * 50 km of home is covered by the home region, so its use counts as the home region's.
 */
async function areasInUse(db: Db, redis: Redis, home: Coverage): Promise<Area[]> {
  const rows = await db
    .select()
    .from(coverageAreas)
    .where(and(gt(coverageAreas.lastUsedAt, new Date(Date.now() - AREA_IDLE_MS))));
  const keys = [REDIS_KEYS.areaInUse('home'), ...rows.map((r) => REDIS_KEYS.areaInUse(r.id))];
  const used = await redis.mget(...keys);
  const inHome = (r: { lat: number; lon: number }) => haversineKm(r.lat, r.lon, home.lat, home.lon) <= 50;
  const homeUsed = used[0] != null || rows.some((r, i) => used[i + 1] != null && inHome(r));
  const others = rows.filter((r, i) => used[i + 1] != null && !inHome(r)).map((r) => ({ id: r.id, lat: r.lat, lon: r.lon, radiusKm: r.radiusKm }));
  return homeUsed ? [{ id: null, ...home }, ...others] : others;
}

(isDryRun ? dryRun() : main()).catch((err) => {
  console.error(err);
  process.exit(1);
});
