import { aircraft, airlines, registry, routes, type Db } from '@tw/db';
import {
  aircraftTypeName,
  bearingDeg,
  CATCH_RADIUS_KM,
  estimateTier,
  haversineKm,
  isRouteConsistent,
  REDIS_KEYS,
  TIER_XP,
  type LiveResponse,
  type LiveSnapshot,
  type NearbyAircraft,
} from '@tw/shared';
import { inArray } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import type { Redis } from 'ioredis';
import { z } from 'zod';

const querySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
  radiusKm: z.coerce.number().min(1).max(600).default(80),
});

export const liveRoutes: FastifyPluginAsync<{ db: Db; redis: Redis }> = async (app, { db, redis }) => {
  /** Live airliners near a point, enriched with names, route, photo and rarity. */
  app.get('/live', async (req, reply): Promise<LiveResponse | void> => {
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const { lat, lon, radiusKm } = parsed.data;

    const raw = await redis.get(REDIS_KEYS.liveSnapshot);
    if (!raw) {
      return { collectorOnline: false, generatedAt: null, center: { lat, lon }, radiusKm, aircraft: [] };
    }
    const snapshot = JSON.parse(raw) as LiveSnapshot;

    const near = snapshot.aircraft
      .map((p) => ({ p, distanceKm: haversineKm(lat, lon, p.lat, p.lon) }))
      .filter((x) => x.distanceKm <= radiusKm)
      .sort((a, b) => a.distanceKm - b.distanceKm);

    // Batch-load enrichment for just these planes (3 queries total, not 3 per plane).
    const hexes = near.map((x) => x.p.hex);
    const callsigns = [...new Set(near.map((x) => x.p.callsign))];
    const airlineCodes = [...new Set(near.map((x) => x.p.airlineIcao))];
    const [aircraftRows, routeRows, airlineRows, registryRows] = hexes.length
      ? await Promise.all([
          db.select().from(aircraft).where(inArray(aircraft.hex, hexes)),
          db.select().from(routes).where(inArray(routes.callsign, callsigns)),
          db.select().from(airlines).where(inArray(airlines.icao, airlineCodes)),
          db.select({ hex: registry.hex, yearBuilt: registry.yearBuilt }).from(registry).where(inArray(registry.hex, hexes)),
        ])
      : [[], [], [], []];
    const yearByHex = new Map(registryRows.map((r) => [r.hex, r.yearBuilt]));
    const aircraftByHex = new Map(aircraftRows.map((r) => [r.hex, r]));
    const routeByCallsign = new Map(routeRows.map((r) => [r.callsign, r]));
    const airlineByCode = new Map(airlineRows.map((r) => [r.icao, r]));

    const result: NearbyAircraft[] = near.map(({ p, distanceKm }) => {
      const ac = aircraftByHex.get(p.hex);
      const r = routeByCallsign.get(p.callsign);
      const routeOk =
        r?.found &&
        r.originLat != null &&
        r.originLon != null &&
        r.destinationLat != null &&
        r.destinationLon != null &&
        isRouteConsistent(
          { lat: r.originLat, lon: r.originLon },
          { lat: r.destinationLat, lon: r.destinationLon },
          p,
        );
      const tier = estimateTier(p.typeCode, p.airlineIcao);

      return {
        ...p,
        distanceKm: Math.round(distanceKm * 10) / 10,
        bearingDeg: Math.round(bearingDeg(lat, lon, p.lat, p.lon)),
        typeName: aircraftTypeName(p.typeCode),
        airlineName: airlineByCode.get(p.airlineIcao)?.name ?? null,
        route:
          routeOk && r
            ? {
                from: r.originIata ?? r.originIcao ?? '?',
                to: r.destinationIata ?? r.destinationIcao ?? '?',
                fromName: r.originName,
                toName: r.destinationName,
              }
            : null,
        photo: ac?.photoUrl
          ? { url: ac.photoLargeUrl ?? ac.photoUrl, credit: ac.photoCredit, link: ac.photoLink }
          : null,
        tier,
        xp: TIER_XP[tier],
        // Parked and taxiing planes don't count: you can't "spot" them in the sky.
        catchable: distanceKm <= CATCH_RADIUS_KM && !p.onGround,
        yearBuilt: yearByHex.get(p.hex) ?? null,
      };
    });

    return {
      collectorOnline: true,
      generatedAt: snapshot.generatedAt,
      center: { lat, lon },
      radiusKm,
      aircraft: result,
    };
  });
};
