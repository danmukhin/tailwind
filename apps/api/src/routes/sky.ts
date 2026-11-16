import { airlines, overflights, routes, users, type Db } from '@tw/db';
import {
  aircraftTypeName,
  bearingDeg,
  haversineKm,
  homeCell,
  isRouteConsistent,
  NIGHT_END_H,
  NIGHT_START_H,
  OVERFLIGHT_RANGE_KM,
  OVERHEAD_KM,
  REPORT_MAX_DAYS,
  type SkyNowResponse,
  type SkyPass,
  type SkyPlane,
  type SkyReportResponse,
} from '@tw/shared';
import { and, asc, count, desc, eq, gte, inArray, isNotNull, lt, lte, min, notInArray, sql } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { config } from '../config.ts';
import { readSnapshot } from '../snapshot.ts';

const RECENT = 10;
const LOWEST = 10;
const TOP = 5;
const OVERHEAD_M = OVERHEAD_KM * 1000;
// Local time for "today", hours and nights. Every home is in the US for now, so the region's zone.
const TZ = config.REGION_TZ;
const localStarted = sql`(${overflights.startedAt} at time zone ${TZ})`;
const hourOf = sql`extract(hour from ${localStarted})::int`;
const isNight = sql`(${hourOf} >= ${NIGHT_START_H} or ${hourOf} < ${NIGHT_END_H})`;
const isOverhead = sql`${overflights.closestM} <= ${OVERHEAD_M}`;

type PassRow = typeof overflights.$inferSelect;

/** Your home cell, or null when you haven't set a home. */
async function homeOf(db: Db, pilotId: string) {
  const [u] = await db.select({ lat: users.homeLat, lon: users.homeLon }).from(users).where(eq(users.id, pilotId));
  return u && u.lat != null && u.lon != null ? homeCell(u.lat, u.lon) : null;
}

async function airlineNames(db: Db, codes: string[]) {
  const unique = [...new Set(codes)];
  const rows = unique.length ? await db.select({ icao: airlines.icao, name: airlines.name }).from(airlines).where(inArray(airlines.icao, unique)) : [];
  return (code: string) => rows.find((a) => a.icao === code)?.name ?? null;
}

const toPass = (r: PassRow, airlineName: (code: string) => string | null): SkyPass => ({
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
});

/** Midnight at the start of a local date, as a timestamptz expression. */
const localMidnight = (date: string) => sql`(${date}::date::timestamp at time zone ${TZ})`;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Home Sky: what's flying over your home (see SPEC.md section 7). */
export const skyRoutes: FastifyPluginAsync<{ db: Db; redis: Redis }> = async (app, { db, redis }) => {
  app.get('/sky/now', async (req, reply): Promise<SkyNowResponse | void> => {
    const parsed = z.object({ pilotId: z.string().uuid() }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });

    const cell = await homeOf(db, parsed.data.pilotId);
    const snapshot = await readSnapshot(redis);
    const online = { collectorOnline: snapshot != null, generatedAt: snapshot?.generatedAt ?? null };
    if (!cell) return { home: null, ...online, now: [], today: { passes: 0, overhead: 0, lowestOverheadFt: null }, recent: [] };

    // In range now, from the live snapshot (same rule the collector logs by).
    const near = (snapshot?.aircraft ?? [])
      .filter((p) => !p.onGround)
      .map((p) => ({ p, km: haversineKm(cell.lat, cell.lon, p.lat, p.lon) }))
      .filter((x) => x.km <= OVERFLIGHT_RANGE_KM)
      .sort((a, b) => a.km - b.km);

    const startOfDay = sql`(date_trunc('day', now() at time zone ${TZ}) at time zone ${TZ})`;
    const inCell = eq(overflights.cell, cell.key);
    const liveHexes = near.map((x) => x.p.hex);
    const [[all], [overhead], recentRows] = await Promise.all([
      db.select({ n: count() }).from(overflights).where(and(inCell, gte(overflights.startedAt, startOfDay))),
      db
        .select({ n: count(), lowest: min(overflights.altAtClosestFt) })
        .from(overflights)
        .where(and(inCell, gte(overflights.startedAt, startOfDay), lte(overflights.closestM, OVERHEAD_M))),
      db
        .select()
        .from(overflights)
        .where(liveHexes.length ? and(inCell, notInArray(overflights.hex, liveHexes)) : inCell)
        .orderBy(desc(overflights.endedAt))
        .limit(RECENT),
    ]);

    const callsigns = near.map((x) => x.p.callsign);
    const [airlineName, routeRows] = await Promise.all([
      airlineNames(db, [...near.map((x) => x.p.airlineIcao), ...recentRows.map((r) => r.airlineIcao)]),
      callsigns.length ? db.select().from(routes).where(inArray(routes.callsign, callsigns)) : [],
    ]);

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
      recent: recentRows.map((r) => toPass(r, airlineName)),
    };
  });

  /** Passes over your home for local dates `from`..`to` (inclusive): totals, by hour, by day, lowest, top types. */
  app.get('/sky/report', async (req, reply): Promise<SkyReportResponse | void> => {
    const parsed = z.object({ pilotId: z.string().uuid(), from: isoDate, to: isoDate }).safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.flatten() });
    const { pilotId, from, to } = parsed.data;
    const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
    if (!(days >= 1 && days <= REPORT_MAX_DAYS)) return reply.code(400).send({ error: `from..to must be 1 to ${REPORT_MAX_DAYS} days` });

    const dates = Array.from({ length: days }, (_, i) => new Date(Date.parse(from) + i * 86_400_000).toISOString().slice(0, 10));
    const emptyReport = (home: SkyReportResponse['home']): SkyReportResponse => ({
      home,
      from,
      to,
      loggingSince: null,
      totals: { passes: 0, overhead: 0, night: 0, nightOverhead: 0, lowestOverheadFt: null, medianOverheadFt: null },
      byHour: Array.from({ length: 24 }, (_, hour) => ({ hour, passes: 0, overhead: 0 })),
      byDay: dates.map((date) => ({ date, passes: 0, overhead: 0, night: 0 })),
      lowest: [],
      topTypes: [],
      topAirlines: [],
    });

    const cell = await homeOf(db, pilotId);
    if (!cell) return emptyReport(null);
    const home = { cell: cell.key, lat: cell.lat, lon: cell.lon };

    const inRange = and(
      eq(overflights.cell, cell.key),
      gte(overflights.startedAt, localMidnight(from)),
      lt(overflights.startedAt, sql`(${to}::date + 1)::timestamp at time zone ${TZ}`),
    );
    const n = sql<number>`count(*)::int`;
    const nOverhead = sql<number>`(count(*) filter (where ${isOverhead}))::int`;
    const nNight = sql<number>`(count(*) filter (where ${isNight}))::int`;

    const [[first], [totals], hourRows, dayRows, lowestRows, typeRows, airlineRows] = await Promise.all([
      db.select({ at: min(overflights.startedAt) }).from(overflights).where(eq(overflights.cell, cell.key)),
      db
        .select({
          passes: n,
          overhead: nOverhead,
          night: nNight,
          nightOverhead: sql<number>`(count(*) filter (where ${isNight} and ${isOverhead}))::int`,
          lowest: sql<number | null>`min(${overflights.altAtClosestFt}) filter (where ${isOverhead})`,
          median: sql<number | null>`(percentile_cont(0.5) within group (order by ${overflights.altAtClosestFt}) filter (where ${isOverhead}))::int`,
        })
        .from(overflights)
        .where(inRange),
      db.select({ hour: hourOf.mapWith(Number), passes: n, overhead: nOverhead }).from(overflights).where(inRange).groupBy(sql`1`),
      db
        .select({ date: sql<string>`to_char(${localStarted}, 'YYYY-MM-DD')`, passes: n, overhead: nOverhead, night: nNight })
        .from(overflights)
        .where(inRange)
        .groupBy(sql`1`),
      db.select().from(overflights).where(and(inRange, isOverhead)).orderBy(asc(overflights.altAtClosestFt)).limit(LOWEST),
      db
        .select({ typeCode: overflights.typeCode, passes: n })
        .from(overflights)
        .where(and(inRange, isNotNull(overflights.typeCode)))
        .groupBy(overflights.typeCode)
        .orderBy(desc(n))
        .limit(TOP),
      db.select({ airlineIcao: overflights.airlineIcao, passes: n }).from(overflights).where(inRange).groupBy(overflights.airlineIcao).orderBy(desc(n)).limit(TOP),
    ]);

    const report = emptyReport(home);
    if (!first?.at) return report;
    const airlineName = await airlineNames(db, [...lowestRows.map((r) => r.airlineIcao), ...airlineRows.map((r) => r.airlineIcao)]);
    const hourMap = new Map(hourRows.map((r) => [r.hour, r]));
    const dayMap = new Map(dayRows.map((r) => [r.date, r]));

    return {
      ...report,
      loggingSince: first.at.toISOString(),
      totals: {
        passes: totals?.passes ?? 0,
        overhead: totals?.overhead ?? 0,
        night: totals?.night ?? 0,
        nightOverhead: totals?.nightOverhead ?? 0,
        lowestOverheadFt: totals?.lowest ?? null,
        medianOverheadFt: totals?.median ?? null,
      },
      byHour: report.byHour.map((h) => ({ hour: h.hour, passes: hourMap.get(h.hour)?.passes ?? 0, overhead: hourMap.get(h.hour)?.overhead ?? 0 })),
      byDay: report.byDay.map((d) => {
        const r = dayMap.get(d.date);
        return { date: d.date, passes: r?.passes ?? 0, overhead: r?.overhead ?? 0, night: r?.night ?? 0 };
      }),
      lowest: lowestRows.map((r) => toPass(r, airlineName)),
      topTypes: typeRows.map((r) => ({ typeCode: r.typeCode!, typeName: aircraftTypeName(r.typeCode), passes: r.passes })),
      topAirlines: airlineRows.map((r) => ({ airlineIcao: r.airlineIcao, airlineName: airlineName(r.airlineIcao), passes: r.passes })),
    };
  });
};
