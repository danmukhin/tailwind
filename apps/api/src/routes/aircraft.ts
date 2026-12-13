import { aircraft, airlines, registry, routes, sightings, type Db } from '@tw/db';
import {
  aircraftTypeName,
  isRouteConsistent,
  REDIS_KEYS,
  type AircraftDetail,
  type RouteEnd,
} from '@tw/shared';
import { count, desc, eq, min } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { tierResolver } from '../localRarity.ts';
import type { Redis } from 'ioredis';
import { findLive } from '../snapshot.ts';

export const aircraftRoutes: FastifyPluginAsync<{ db: Db; redis: Redis }> = async (app, { db, redis }) => {
  /** Everything about one airframe: live position, route, recent trail, and sighting history. */
  app.get<{ Params: { hex: string } }>('/aircraft/:hex', async (req, reply): Promise<AircraftDetail | void> => {
    const hex = req.params.hex.toLowerCase();
    if (!/^[0-9a-f]{6}$/.test(hex)) return reply.code(400).send({ error: 'Invalid aircraft id' });

    const [row] = await db.select().from(aircraft).where(eq(aircraft.hex, hex));
    if (!row) return reply.code(404).send({ error: 'Aircraft not seen yet' });

    const [live, trailRaw, [stats], recent, [reg]] = await Promise.all([
      findLive(redis, hex),
      redis.lrange(REDIS_KEYS.trail(hex), 0, -1),
      db.select({ days: count(), first: min(sightings.day) }).from(sightings).where(eq(sightings.hex, hex)),
      db
        .select({
          day: sightings.day,
          callsign: sightings.callsign,
          closestKm: sightings.closestKm,
          maxAltitudeFt: sightings.maxAltitudeFt,
        })
        .from(sightings)
        .where(eq(sightings.hex, hex))
        .orderBy(desc(sightings.day))
        .limit(14),
      db.select().from(registry).where(eq(registry.hex, hex)),
    ]);

    const callsign = live?.callsign ?? recent[0]?.callsign ?? null;
    const airlineIcao = live?.airlineIcao ?? row.airlineIcao;
    const [[routeRow], [airlineRow]] = await Promise.all([
      callsign ? db.select().from(routes).where(eq(routes.callsign, callsign)) : Promise.resolve([]),
      airlineIcao ? db.select().from(airlines).where(eq(airlines.icao, airlineIcao)) : Promise.resolve([]),
    ]);

    let route: AircraftDetail['route'] = null;
    if (routeRow?.found && callsign) {
      const from: RouteEnd = {
        iata: routeRow.originIata,
        icao: routeRow.originIcao,
        name: routeRow.originName,
        lat: routeRow.originLat,
        lon: routeRow.originLon,
      };
      const to: RouteEnd = {
        iata: routeRow.destinationIata,
        icao: routeRow.destinationIcao,
        name: routeRow.destinationName,
        lat: routeRow.destinationLat,
        lon: routeRow.destinationLon,
      };
      const confirmed = Boolean(
        live &&
          from.lat != null &&
          from.lon != null &&
          to.lat != null &&
          to.lon != null &&
          isRouteConsistent({ lat: from.lat, lon: from.lon }, { lat: to.lat, lon: to.lon }, live),
      );
      // Only show a route we're confident is the leg being flown right now.
      if (confirmed) route = { callsign, from, to, confirmed };
    }

    const trail = trailRaw
      .map((s) => s.split(',').map(Number) as [number, number, number, number])
      .filter((p) => p.length === 4 && p.every(Number.isFinite));

    return {
      hex,
      registration: row.registration,
      typeCode: row.typeCode,
      typeName: aircraftTypeName(row.typeCode),
      airlineIcao,
      airlineName: airlineRow?.name ?? null,
      photo: row.photoUrl
        ? { url: row.photoLargeUrl ?? row.photoUrl, credit: row.photoCredit, link: row.photoLink }
        : null,
      live: live ? { ...live, tier: (await tierResolver(db, redis))(live) } : null,
      route,
      registry: reg
        ? {
            nNumber: reg.nNumber,
            serial: reg.serial,
            yearBuilt: reg.yearBuilt,
            manufacturer: reg.manufacturer,
            model: reg.model,
            seats: reg.seats,
            engines: reg.engines,
            owner: reg.ownerName,
            ownerPlace: [reg.ownerCity, reg.ownerState].filter(Boolean).join(', ') || null,
            registeredOn: reg.registeredOn,
            airworthyOn: reg.airworthyOn,
          }
        : null,
      trail,
      history: {
        daysSeen: stats?.days ?? 0,
        firstSeen: stats?.first ?? null,
        recent: recent.map((r) => ({ ...r, closestKm: Math.round(r.closestKm) })),
      },
    };
  });
};
