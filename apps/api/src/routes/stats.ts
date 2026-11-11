import { aircraft, sightings, type Db } from '@tw/db';
import { aircraftTypeName, localDate, type StatsResponse } from '@tw/shared';
import { count, countDistinct, desc, eq, isNotNull, and } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { config } from '../config.ts';

export const statsRoutes: FastifyPluginAsync<{ db: Db }> = async (app, { db }) => {
  /** Region-wide numbers for the home screen. */
  app.get('/stats', async (): Promise<StatsResponse> => {
    const today = localDate(Date.now(), config.REGION_TZ);

    const [[airframes], [todayRow], [airlinesRow], topTypes] = await Promise.all([
      db.select({ n: count() }).from(aircraft),
      db.select({ n: count() }).from(sightings).where(eq(sightings.day, today)),
      db.select({ n: countDistinct(sightings.airlineIcao) }).from(sightings),
      db
        .select({ typeCode: sightings.typeCode, n: count() })
        .from(sightings)
        .where(and(eq(sightings.day, today), isNotNull(sightings.typeCode)))
        .groupBy(sightings.typeCode)
        .orderBy(desc(count()))
        .limit(5),
    ]);

    return {
      airframesSeen: airframes?.n ?? 0,
      sightingsToday: todayRow?.n ?? 0,
      airlinesSeen: airlinesRow?.n ?? 0,
      topTypesToday: topTypes.map((r) => ({
        typeCode: r.typeCode!,
        typeName: aircraftTypeName(r.typeCode),
        count: r.n,
      })),
    };
  });
};
