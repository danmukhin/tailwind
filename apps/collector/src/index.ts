import { coverageAreas, createDb, type Db } from '@tw/db';
import { AREA_IDLE_MS, haversineKm, type Coverage, type LiveAircraft } from '@tw/shared';
import { and, eq, gt } from 'drizzle-orm';
import { Redis } from 'ioredis';
import { fetchAirliners } from './adsb.ts';
import { config } from './config.ts';
import { Enricher } from './enrich.ts';
import { logOverflights, pruneOverflights } from './sky.ts';
import { backfillTraffic, publishSnapshot, pushTrails, recordTraffic, saveSightings } from './store.ts';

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
  const { db, close } = createDb(config.DATABASE_URL);
  const redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: 2 });
  const enricher = new Enricher(db, config, redis);
  await enricher.init();
  const seeded = await backfillTraffic(db, redis).catch((e) => (console.error('[collector] traffic backfill failed', e), 0));
  if (seeded) console.log(`[collector] seeded traffic density from ${seeded} polls of recent trails`);

  console.log(
    `[collector] polling every ${config.POLL_INTERVAL_MS / 1000}s, ` +
      `${config.REGION_RADIUS_NM} nm around (${config.REGION_LAT}, ${config.REGION_LON})`,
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

  while (!stopping) {
    const started = Date.now();
    try {
      // The home region, plus every coverage area a pilot has used this week.
      const areas: (Coverage & { id: number | null })[] = [{ id: null, ...homeRegion }, ...(await activeAreas(db, homeRegion))];
      const byHex = new Map<string, LiveAircraft>();
      const sources = new Set<string>();
      let total = 0;
      let fetchedAt = 0;
      for (const [i, area] of areas.entries()) {
        // adsb.fi asks for about one request per second.
        if (i > 0) await new Promise((r) => setTimeout(r, AREA_SPACING_MS));
        try {
          const r = await fetchAirliners(area.lat, area.lon, area.radiusKm / 1.852);
          total += r.total;
          sources.add(r.source);
          fetchedAt = Math.max(fetchedAt, r.fetchedAt);
          // Overlapping areas see the same planes: keep the freshest report of each.
          for (const p of r.airliners) {
            const prev = byHex.get(p.hex);
            if (!prev || p.seenAt > prev.seenAt) byHex.set(p.hex, p);
          }
          if (area.id != null) await db.update(coverageAreas).set({ lastPolledAt: new Date() }).where(eq(coverageAreas.id, area.id));
        } catch (err) {
          console.error(`[collector] area ${area.id ?? 'home'} failed:`, err instanceof Error ? err.message : err);
        }
      }
      if (fetchedAt === 0) throw new Error('no area answered');
      const airliners = [...byHex.values()];
      const source = [...sources].join('+');
      const [overhead] = await Promise.all([
        // Home Sky: passes near each pilot's home (all areas, not just the home region).
        logOverflights(db, redis, airliners).catch((e) => (console.error('[collector] overflight log failed', e), 0)),
        // Sightings (and so rarity) stay about the home region; other areas only feed live play.
        saveSightings(db, config, airliners.filter((p) => haversineKm(p.lat, p.lon, homeRegion.lat, homeRegion.lon) <= homeRegion.radiusKm)),
        publishSnapshot(redis, airliners, fetchedAt, homeRegion, areas.map(({ lat, lon, radiusKm }) => ({ lat, lon, radiusKm }))),
        pushTrails(redis, airliners),
        recordTraffic(db, airliners),
      ]);
      enricher.enqueue(airliners);
      const pruned = await pruneOverflights(db).catch((e) => (console.error('[collector] overflight prune failed', e), 0));
      if (pruned) console.log(`[collector] pruned ${pruned} old overflights`);

      const { routes, photos } = enricher.pending;
      console.log(
        `[collector] ${airliners.length} airliners / ${total} aircraft in ${areas.length} ${areas.length === 1 ? 'area' : 'areas'} via ${source} ` +
          `(${Date.now() - started} ms) · ${overhead} near homes · enrich queue: ${routes} routes, ${photos} photos`,
      );
    } catch (err) {
      console.error('[collector] poll failed:', err instanceof Error ? err.message : err);
    }
    const wait = Math.max(0, config.POLL_INTERVAL_MS - (Date.now() - started));
    await new Promise((r) => setTimeout(r, wait));
  }
}

/** Pause between area requests (adsb.fi allows about one per second). */
const AREA_SPACING_MS = 1100;

/** Coverage areas used in the last week, except any that sit inside the home region anyway. */
async function activeAreas(db: Db, home: Coverage) {
  const rows = await db
    .select()
    .from(coverageAreas)
    .where(and(gt(coverageAreas.lastUsedAt, new Date(Date.now() - AREA_IDLE_MS))));
  return rows
    .filter((a) => haversineKm(a.lat, a.lon, home.lat, home.lon) > 50)
    .map((a) => ({ id: a.id, lat: a.lat, lon: a.lon, radiusKm: a.radiusKm }));
}

(isDryRun ? dryRun() : main()).catch((err) => {
  console.error(err);
  process.exit(1);
});
