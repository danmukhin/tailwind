import { createDb } from '@tw/db';
import { Redis } from 'ioredis';
import { fetchAirliners } from './adsb.ts';
import { config } from './config.ts';
import { Enricher } from './enrich.ts';
import { publishSnapshot, pushTrails, saveSightings } from './store.ts';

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
  const enricher = new Enricher(db, config);
  await enricher.init();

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

  while (!stopping) {
    const started = Date.now();
    try {
      const { total, airliners, fetchedAt } = await fetchAirliners(
        config.REGION_LAT,
        config.REGION_LON,
        config.REGION_RADIUS_NM,
      );
      await Promise.all([
        saveSightings(db, config, airliners),
        publishSnapshot(redis, airliners, fetchedAt),
        pushTrails(redis, airliners),
      ]);
      enricher.enqueue(airliners);

      const { routes, photos } = enricher.pending;
      console.log(
        `[collector] ${airliners.length} airliners / ${total} aircraft ` +
          `(${Date.now() - started} ms) · enrich queue: ${routes} routes, ${photos} photos`,
      );
    } catch (err) {
      console.error('[collector] poll failed:', err instanceof Error ? err.message : err);
    }
    const wait = Math.max(0, config.POLL_INTERVAL_MS - (Date.now() - started));
    await new Promise((r) => setTimeout(r, wait));
  }
}

(isDryRun ? dryRun() : main()).catch((err) => {
  console.error(err);
  process.exit(1);
});
