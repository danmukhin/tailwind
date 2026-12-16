import { airlines, type Db } from '@tw/db';
import {
  aircraftTypeName,
  CATCH_RADIUS_KM,
  etaIntoCircle,
  haversineKm,
  predictApproach,
  RARITY_TIERS,
  zoneReadyAt,
  type IncomingAlert,
  type IncomingResponse,
} from '@tw/shared';
import { inArray } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { tierResolver } from '../localRarity.ts';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { readSnapshot } from '../snapshot.ts';
import { catchingZonesOf, markAreaInUse, zonesOf } from './zones.ts';

const querySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
  minTier: z.enum(['common', 'uncommon', 'rare', 'epic', 'legendary']).default('rare'),
  pilotId: z.string().uuid().optional(),
});

/** Look 20 minutes ahead; a jet covers ~300 km in that time, so ignore anything farther. */
const HORIZON_S = 20 * 60;
const SEARCH_KM = 320;

export const alertRoutes: FastifyPluginAsync<{ db: Db; redis: Redis }> = async (app, { db, redis }) => {
  /** Rare planes forecast to pass within catch range of a point in the next 20 minutes. */
  app.get('/alerts/incoming', async (req, reply): Promise<IncomingResponse | void> => {
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid query' });
    const { lat, lon, minTier, pilotId } = parsed.data;
    // An open app watching for alerts needs its area polled.
    await markAreaInUse(db, redis, pilotId);
    // Your catching zones, or (no zones yet) a 15 km circle around the point.
    const pilotZones = pilotId ? await catchingZonesOf(db, redis, pilotId) : [];
    // Zones placed but none catching (settling, or left behind after a move): nothing is "in your
    // zone", so no alerts. The circle round the point is only for pilots with no zones at all.
    if (pilotId && pilotZones.length === 0 && (await zonesOf(db, pilotId)).length > 0) return { alerts: [] };
    const targets = pilotZones.length
      ? pilotZones.map((z) => ({ id: z.id as number | null, lat: z.lat, lon: z.lon, radiusKm: z.radiusKm, activeAt: z.activeAt as Date | null }))
      : [{ id: null as number | null, lat, lon, radiusKm: CATCH_RADIUS_KM, activeAt: null as Date | null }];
    const now = Date.now();
    const minRank = RARITY_TIERS.indexOf(minTier);

    const snap = await readSnapshot(redis);
    if (!snap) return { alerts: [] };

    const tierOf = await tierResolver(db, redis);
    const found: Omit<IncomingAlert, 'airlineName'>[] = [];
    const airlineCodes = new Set<string>();
    for (const p of snap.aircraft) {
      if (!targets.some((t) => haversineKm(t.lat, t.lon, p.lat, p.lon) <= SEARCH_KM)) continue;
      const tier = tierOf(p);
      if (RARITY_TIERS.indexOf(tier) < minRank) continue;
      // The zone it reaches first: time until it crosses into it (0 = already inside).
      const best = targets
        .map((t) => ({ t, eta: etaIntoCircle(p, t, HORIZON_S) }))
        // Zones that haven't taken root for its rarity by the time it gets there don't count.
        .filter((x) => x.eta != null && (!x.t.activeAt || zoneReadyAt(x.t.activeAt, tier) <= now + x.eta * 1000))
        .sort((x, y) => x.eta! - y.eta!)[0];
      if (!best) continue;
      const a = { etaS: best.eta!, minKm: predictApproach(p, best.t, HORIZON_S)?.minKm ?? 0, nowKm: haversineKm(best.t.lat, best.t.lon, p.lat, p.lon) };
      found.push({
        hex: p.hex,
        callsign: p.callsign,
        typeName: aircraftTypeName(p.typeCode),
        tier,
        minKm: Math.round(a.minKm * 10) / 10,
        etaS: a.etaS,
        zoneId: best.t.id,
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
