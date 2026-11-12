import { airlines, type Db } from '@tw/db';
import {
  aircraftTypeName,
  CATCH_RADIUS_KM,
  estimateTier,
  haversineKm,
  predictApproach,
  RARITY_TIERS,
  type IncomingAlert,
  type IncomingResponse,
} from '@tw/shared';
import { inArray } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { readSnapshot } from '../snapshot.ts';

const querySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
  minTier: z.enum(['uncommon', 'rare', 'epic', 'legendary']).default('rare'),
});

/** Look 20 minutes ahead; a jet covers ~300 km in that time, so ignore anything farther. */
const HORIZON_S = 20 * 60;
const SEARCH_KM = 320;

export const alertRoutes: FastifyPluginAsync<{ db: Db; redis: Redis }> = async (app, { db, redis }) => {
  /** Rare planes forecast to pass within catch range of a point in the next 20 minutes. */
  app.get('/alerts/incoming', async (req, reply): Promise<IncomingResponse | void> => {
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid query' });
    const { lat, lon, minTier } = parsed.data;
    const minRank = RARITY_TIERS.indexOf(minTier);

    const snap = await readSnapshot(redis);
    if (!snap) return { alerts: [] };

    const found: Omit<IncomingAlert, 'airlineName'>[] = [];
    const airlineCodes = new Set<string>();
    for (const p of snap.aircraft) {
      if (haversineKm(lat, lon, p.lat, p.lon) > SEARCH_KM) continue;
      const tier = estimateTier(p.typeCode, p.airlineIcao);
      if (RARITY_TIERS.indexOf(tier) < minRank) continue;
      const a = predictApproach(p, { lat, lon }, HORIZON_S);
      // Only planes still on their way in: closest point is in the future and inside the zone.
      if (!a || a.etaS === 0 || a.minKm > CATCH_RADIUS_KM) continue;
      found.push({
        hex: p.hex,
        callsign: p.callsign,
        typeName: aircraftTypeName(p.typeCode),
        tier,
        minKm: Math.round(a.minKm * 10) / 10,
        etaS: a.etaS,
        nowKm: Math.round(a.nowKm),
        seenAt: p.seenAt,
      });
      airlineCodes.add(p.airlineIcao);
    }

    const names = airlineCodes.size
      ? await db.select({ icao: airlines.icao, name: airlines.name }).from(airlines).where(inArray(airlines.icao, [...airlineCodes]))
      : [];
    const nameByCode = new Map(names.map((n) => [n.icao, n.name]));
    const codeByHex = new Map(snap.aircraft.map((p) => [p.hex, p.airlineIcao]));

    return {
      alerts: found
        .map((f) => ({ ...f, airlineName: nameByCode.get(codeByHex.get(f.hex) ?? '') ?? null }))
        .sort((a, b) => a.etaS - b.etaS),
    };
  });
};
