import { airlines, overflights, routes, users, type Db } from '@tw/db';
import {
  aircraftTypeName,
  bearingDeg,
  haversineKm,
  homeCell,
  isRouteConsistent,
  OVERFLIGHT_RANGE_KM,
  OVERHEAD_KM,
  type SkyNowResponse,
  type SkyPlane,
} from '@tw/shared';
import { and, count, desc, eq, gte, inArray, lte, min, notInArray, sql } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { config } from '../config.ts';
import { readSnapshot } from '../snapshot.ts';

const RECENT = 10;

/** Home Sky: what's flying over your home (see SPEC.md section 7). */
export const skyRoutes: FastifyPluginAsync<{ db: Db; redis: Redis }> = async (app, { db, redis }) => {
  app.get('/sky/now', async (req, reply): Promise<SkyNowResponse | void> => {
    const parsed = z.object({ pilotId: z.string().uuid() }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const [u] = await db.select({ lat: users.homeLat, lon: users.homeLon }).from(users).where(eq(users.id, parsed.data.pilotId));
    const snapshot = await readSnapshot(redis);
    const empty = { now: [], today: { passes: 0, overhead: 0, lowestOverheadFt: null }, recent: [] };
    const online = { collectorOnline: snapshot != null, generatedAt: snapshot?.generatedAt ?? null };
    if (!u || u.lat == null || u.lon == null) return { home: null, ...online, ...empty };
    const cell = homeCell(u.lat, u.lon);

    // In range now, from the live snapshot (same rule the collector logs by).
    const near = (snapshot?.aircraft ?? [])
      .filter((p) => !p.onGround)
      .map((p) => ({ p, km: haversineKm(cell.lat, cell.lon, p.lat, p.lon) }))
      .filter((x) => x.km <= OVERFLIGHT_RANGE_KM)
      .sort((a, b) => a.km - b.km);

    // Today, local to the region (the cell's own timezone isn't stored; every home is in the US for now).
    const startOfDay = sql`(date_trunc('day', now() at time zone ${config.REGION_TZ}) at time zone ${config.REGION_TZ})`;
    const inCell = eq(overflights.cell, cell.key);
    const liveHexes = near.map((x) => x.p.hex);
    const [[all], [overhead], recentRows] = await Promise.all([
      db.select({ n: count() }).from(overflights).where(and(inCell, gte(overflights.startedAt, startOfDay))),
      db
        .select({ n: count(), lowest: min(overflights.altAtClosestFt) })
        .from(overflights)
        .where(and(inCell, gte(overflights.startedAt, startOfDay), lte(overflights.closestM, OVERHEAD_KM * 1000))),
      db
        .select()
        .from(overflights)
        .where(liveHexes.length ? and(inCell, notInArray(overflights.hex, liveHexes)) : inCell)
        .orderBy(desc(overflights.endedAt))
        .limit(RECENT),
    ]);

    const codes = [...new Set([...near.map((x) => x.p.airlineIcao), ...recentRows.map((r) => r.airlineIcao)])];
    const callsigns = near.map((x) => x.p.callsign);
    const [airlineRows, routeRows] = await Promise.all([
      codes.length ? db.select({ icao: airlines.icao, name: airlines.name }).from(airlines).where(inArray(airlines.icao, codes)) : [],
      callsigns.length ? db.select().from(routes).where(inArray(routes.callsign, callsigns)) : [],
    ]);
    const airlineName = (code: string) => airlineRows.find((a) => a.icao === code)?.name ?? null;

    const now: SkyPlane[] = near.map(({ p, km }) => {
      const r = routeRows.find((x) => x.callsign === p.callsign);
      // Same plausibility rule as the live map: never show a route the plane isn't flying.
      const routeOk =
        r?.found &&
        r.originLat != null &&
        r.originLon != null &&
        r.destinationLat != null &&
        r.destinationLon != null &&
        isRouteConsistent({ lat: r.originLat, lon: r.originLon }, { lat: r.destinationLat, lon: r.destinationLon }, p);
      return {
        hex: p.hex,
        callsign: p.callsign,
        airlineName: airlineName(p.airlineIcao),
        typeCode: p.typeCode,
        typeName: aircraftTypeName(p.typeCode),
        registration: p.registration,
        distanceM: Math.round(km * 1000),
        altitudeFt: p.altitudeFt,
        verticalRateFpm: p.verticalRateFpm,
        trackDeg: p.trackDeg,
        bearingDeg: Math.round(bearingDeg(cell.lat, cell.lon, p.lat, p.lon)),
        route:
          routeOk && r
            ? { from: r.originIata ?? r.originIcao ?? '?', to: r.destinationIata ?? r.destinationIcao ?? '?', fromName: r.originName, toName: r.destinationName }
            : null,
      };
    });

    return {
      home: { cell: cell.key, lat: cell.lat, lon: cell.lon },
      ...online,
      now,
      today: { passes: all?.n ?? 0, overhead: overhead?.n ?? 0, lowestOverheadFt: overhead?.lowest ?? null },
      recent: recentRows.map((r) => ({
        id: r.id,
        hex: r.hex,
        callsign: r.callsign,
        airlineName: airlineName(r.airlineIcao),
        typeCode: r.typeCode,
        typeName: aircraftTypeName(r.typeCode),
        startedAt: r.startedAt.toISOString(),
        endedAt: r.endedAt.toISOString(),
        closestM: r.closestM,
        altAtClosestFt: r.altAtClosestFt,
        trackDeg: r.trackDeg,
      })),
    };
  });
};
