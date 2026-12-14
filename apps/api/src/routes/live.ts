import { aircraft, airlines, registry, routes, type Db } from '@tw/db';
import {
  aircraftTypeName,
  bearingDeg,
  CATCH_RADIUS_KM,
  haversineKm,
  isRouteConsistent,
  insideZone,
  planeZoneFactor,
  REDIS_KEYS,
  TIER_XP,
  zoneReadyAt,
  type LiveResponse,
  type LiveSnapshot,
  type FairnessReport,
  type NearbyAircraft,
  type RarityTier,
} from '@tw/shared';
import { and, inArray, isNotNull, sql } from 'drizzle-orm';
import { coverageZonesOf, pilotCoverage } from './zones.ts';
import { users } from '@tw/db';
import { eq } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { tierResolver } from '../localRarity.ts';
import { bestFriendZone, borrowLocksOn, friendZonesFor } from '../perks.ts';
import type { Redis } from 'ioredis';
import { z } from 'zod';

const querySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
  radiusKm: z.coerce.number().min(1).max(600).default(80),
  pilotId: z.string().uuid().optional(),
});

export const liveRoutes: FastifyPluginAsync<{ db: Db; redis: Redis }> = async (app, { db, redis }) => {
  /** Live airliners near a point, enriched with names, route, photo and rarity. */
  app.get('/live', async (req, reply): Promise<LiveResponse | void> => {
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const { lat, lon, radiusKm, pilotId } = parsed.data;
    // Zones inside your current coverage area (zones left behind after a move don't catch). A zone
    // catches a plane once it has settled and, for rarer planes, taken root (`zoneReadyAt`).
    const now = Date.now();
    const inCoverage = pilotId ? await coverageZonesOf(db, redis, pilotId) : [];
    const ready = (tier: RarityTier) => inCoverage.filter((z) => zoneReadyAt(z.activeAt, tier) <= now);
    /** If the plane is only in zones not yet ready for its rarity, when the first one will be. */
    const startsAt = (p: { lat: number; lon: number }, tier: RarityTier) => {
      const t = inCoverage.filter((z) => insideZone(z, p.lat, p.lon)).map((z) => zoneReadyAt(z.activeAt, tier));
      return t.length ? new Date(Math.min(...t)).toISOString() : null;
    };
    const yourCoverage = async () => {
      if (!pilotId) return null;
      const [u] = await db.select({ areaId: users.areaId, homeLat: users.homeLat }).from(users).where(eq(users.id, pilotId));
      if (!u || u.homeLat == null) return null;
      const { lat: cLat, lon: cLon, radiusKm: r } = await pilotCoverage(db, redis, u);
      return { lat: cLat, lon: cLon, radiusKm: r };
    };
    // Best factor among your zones ready for this plane's rarity that contain it (null if none).
    const zoneFor = (p: { lat: number; lon: number; altitudeFt: number }, tier: RarityTier) => {
      const factors = ready(tier).filter((z) => insideZone(z, p.lat, p.lon)).map((z) => planeZoneFactor(z.fairness as FairnessReport, p.altitudeFt));
      return factors.length ? Math.max(...factors) : null;
    };
    // Record perk "Borrow a sky": friends' zones the Catches holder can catch in today (else none).
    const friendZones = pilotId ? await friendZonesFor(db, redis, pilotId) : [];
    // ...and planes a friend borrowed from your sky: theirs for an hour.
    const locks = pilotId ? await borrowLocksOn(db, pilotId) : new Map<string, { by: string; until: string }>();
    const inAnyZone = (p: { lat: number; lon: number }) =>
      inCoverage.some((z) => insideZone(z, p.lat, p.lon)) || friendZones.some((f) => insideZone(f.zone, p.lat, p.lon));

    const raw = await redis.get(REDIS_KEYS.liveSnapshot);
    if (!raw) {
      return { collectorOnline: false, generatedAt: null, center: { lat, lon }, radiusKm, coverage: null, aircraft: [] };
    }
    const snapshot = JSON.parse(raw) as LiveSnapshot;

    const near = snapshot.aircraft
      .map((p) => ({ p, distanceKm: haversineKm(lat, lon, p.lat, p.lon) }))
      .filter((x) => x.distanceKm <= radiusKm || inAnyZone(x.p))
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

    // Photos: airframes nobody has looked up yet jump the collector's queue (closest first), and
    // anything without a photo borrows one of the same type and airline until its own arrives.
    const unchecked = near.filter((x) => !aircraftRows.find((r) => r.hex === x.p.hex)?.photoCheckedAt).slice(0, 15);
    for (const { p } of unchecked) {
      if (await redis.set(`photo:asked:${p.hex}`, '1', 'EX', 600, 'NX')) await redis.rpush('photo:priority', p.hex);
    }
    const missingTypes = [...new Set(near.filter((x) => !aircraftRows.find((r) => r.hex === x.p.hex)?.photoUrl && x.p.typeCode).map((x) => x.p.typeCode!))];
    const standIns = missingTypes.length
      ? await db
          .selectDistinctOn([aircraft.typeCode, aircraft.airlineIcao], {
            typeCode: aircraft.typeCode,
            airlineIcao: aircraft.airlineIcao,
            photoUrl: aircraft.photoUrl,
            photoLargeUrl: aircraft.photoLargeUrl,
            photoCredit: aircraft.photoCredit,
            photoLink: aircraft.photoLink,
          })
          .from(aircraft)
          .where(and(isNotNull(aircraft.photoUrl), inArray(aircraft.typeCode, missingTypes)))
          .orderBy(aircraft.typeCode, aircraft.airlineIcao, sql`${aircraft.lastSeenAt} desc`)
      : [];
    const standInFor = (typeCode: string | null, airlineIcao: string) => {
      if (!typeCode) return null;
      const s = standIns.find((x) => x.typeCode === typeCode && x.airlineIcao === airlineIcao) ?? standIns.find((x) => x.typeCode === typeCode);
      return s ? { url: s.photoLargeUrl ?? s.photoUrl!, credit: s.photoCredit, link: s.photoLink, similar: true } : null;
    };
    const aircraftByHex = new Map(aircraftRows.map((r) => [r.hex, r]));
    const routeByCallsign = new Map(routeRows.map((r) => [r.callsign, r]));
    const airlineByCode = new Map(airlineRows.map((r) => [r.icao, r]));

    const tierOf = await tierResolver(db, redis);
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
      const tier = tierOf(p);
      const own = pilotId && !p.onGround ? zoneFor(p, tier) : null;
      const borrow = own == null && !p.onGround && friendZones.length ? bestFriendZone(friendZones, p, tier) : null;
      const lock = locks.get(p.hex);
      const factor = lock ? null : (own ?? borrow?.factor ?? null);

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
          : standInFor(p.typeCode, p.airlineIcao),
        tier,
        xp: TIER_XP[tier],
        // Parked and taxiing planes don't count: you can't "spot" them in the sky.
        // With a pilot, only planes inside one of their active zones; without, the old 15 km rule.
        catchable: !p.onGround && (pilotId ? factor != null : distanceKm <= CATCH_RADIUS_KM),
        zoneFactor: factor,
        zoneStartsAt: pilotId && !p.onGround && factor == null && !lock ? startsAt(p, tier) : null,
        ...(borrow && !lock ? { borrowFrom: borrow.friendName } : {}),
        ...(lock && own != null ? { borrowedBy: lock } : {}),
        yearBuilt: yearByHex.get(p.hex) ?? null,
      };
    });

    return {
      collectorOnline: true,
      generatedAt: snapshot.generatedAt,
      center: { lat, lon },
      radiusKm,
      // Your own coverage area when we know your home; otherwise the home region.
      coverage: (await yourCoverage()) ?? snapshot.coverage ?? null,
      aircraft: result,
    };
  });
};
