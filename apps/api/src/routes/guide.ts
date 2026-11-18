import { guideAirports, type Db } from '@tw/db';
import type { GuideAirport } from '@tw/shared';
import { eq } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { buildAirport } from '../guide/osm.ts';

/** Airports Connection Guide supports so far (see CONNECTION_GUIDE_PLAN.md, build steps 2 and 6). */
export const GUIDE_AIRPORTS = ['DFW', 'ATL', 'ORD', 'DEN', 'CLT', 'STL'];
/** Refetch an airport's map from OpenStreetMap when the cached copy is older than this. */
const MAX_AGE_DAYS = 30;
const ATTRIBUTION = '© OpenStreetMap contributors';

/** Connection Guide: airport maps (terminals, gates, trains) from OpenStreetMap, cached in Postgres. */
export const guideRoutes: FastifyPluginAsync<{ db: Db }> = async (app, { db }) => {
  // Two requests for an uncached airport share one Overpass call.
  const inFlight = new Map<string, Promise<unknown>>();

  app.get('/guide/airports', async () => GUIDE_AIRPORTS);

  app.get('/guide/airports/:iata', async (req, reply): Promise<GuideAirport | void> => {
    const iata = (req.params as { iata: string }).iata.toUpperCase();
    if (!GUIDE_AIRPORTS.includes(iata)) return reply.code(404).send({ error: `${iata} isn't supported yet` });

    let [row] = await db.select().from(guideAirports).where(eq(guideAirports.iata, iata));
    const stale = !row || Date.now() - row.fetchedAt.getTime() > MAX_AGE_DAYS * 86_400_000;
    if (stale) {
      const job =
        inFlight.get(iata) ??
        (async () => {
          const built = await buildAirport(iata);
          if (!built) return;
          const values = { iata, name: built.name, lat: built.center.lat, lon: built.center.lon, geojson: built, fetchedAt: new Date() };
          await db.insert(guideAirports).values(values).onConflictDoUpdate({ target: guideAirports.iata, set: values });
        })().finally(() => inFlight.delete(iata));
      inFlight.set(iata, job);
      try {
        await job;
      } catch (err) {
        // OpenStreetMap is down or busy: serve the old copy if there is one.
        req.log.warn({ err }, `guide: couldn't refresh ${iata}`);
        if (!row) return reply.code(503).send({ error: 'Airport map service is busy. Try again in a minute.' });
      }
      [row] = await db.select().from(guideAirports).where(eq(guideAirports.iata, iata));
      if (!row) return reply.code(404).send({ error: `No map data for ${iata}` });
    }

    const built = row!.geojson as { terminals: GuideAirport['terminals']; features: GuideAirport['geojson']['features'] };
    // The browser keeps a copy but checks it's current each time (a 304 is tiny), so a rebuilt map
    // shows up immediately instead of after a cache timeout.
    const etag = `"${iata}-${row!.fetchedAt.getTime()}"`;
    reply.header('cache-control', 'no-cache');
    reply.header('etag', etag);
    if (req.headers['if-none-match'] === etag) return reply.code(304).send();
    return {
      iata,
      name: row!.name,
      center: { lat: row!.lat, lon: row!.lon },
      terminals: built.terminals,
      geojson: { type: 'FeatureCollection', features: built.features },
      attribution: ATTRIBUTION,
      fetchedAt: row!.fetchedAt.toISOString(),
    };
  });
};
