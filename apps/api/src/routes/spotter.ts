import { airlines, sightings, spotterRules, users, type Db } from '@tw/db';
import {
  AIRCRAFT_TYPES,
  aircraftTypeName,
  bearingDeg,
  estimateTier,
  etaIntoCircle,
  haversineKm,
  matchesRule,
  normaliseRuleValue,
  OVERFLIGHT_RANGE_KM,
  predictApproach,
  RARITY_TIERS,
  SPOTTER_KINDS,
  SPOTTER_MAX_RULES,
  SPOTTER_RADII_KM,
  type SpotterMatch,
  type SpotterResponse,
  type SpotterRule,
  type SpotterRuleKind,
} from '@tw/shared';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { readSnapshot } from '../snapshot.ts';

/** Forecast this far ahead, like rare-plane alerts. */
const HORIZON_S = 20 * 60;
const TIER_NAME: Record<string, string> = { uncommon: 'Uncommon', rare: 'Rare', epic: 'Epic', legendary: 'Legendary' };

const pilotQuery = z.object({ pilotId: z.string().uuid() });
const ruleBody = z.object({
  pilotId: z.string().uuid(),
  kind: z.enum(SPOTTER_KINDS as [SpotterRuleKind, ...SpotterRuleKind[]]),
  value: z.string().min(1).max(12),
  radiusKm: z.coerce.number().refine((r) => (SPOTTER_RADII_KM as readonly number[]).includes(r)).default(100),
});

/** Check a normalised value for its kind; returns an error message or null. */
function invalid(kind: SpotterRuleKind, value: string): string | null {
  if (kind === 'type') return /^[A-Z0-9]{2,4}$/.test(value) ? null : 'Use an aircraft type code like B748, or its start like B74.';
  if (kind === 'airline') return /^[A-Z]{3}$/.test(value) ? null : 'Use the airline’s 3-letter ICAO code, like DLH for Lufthansa.';
  if (kind === 'tier') return ['uncommon', 'rare', 'epic', 'legendary'].includes(value) ? null : 'Pick a rarity.';
  return /^[A-Z0-9]{2,10}$/.test(value) ? null : 'Use a registration like N12345 or D-ABYA.';
}

type RuleRow = typeof spotterRules.$inferSelect;

async function labelRules(db: Db, rows: RuleRow[]): Promise<SpotterRule[]> {
  const codes = rows.filter((r) => r.kind === 'airline').map((r) => r.value);
  const names = codes.length ? await db.select({ icao: airlines.icao, name: airlines.name }).from(airlines).where(inArray(airlines.icao, codes)) : [];
  return rows.map((r) => {
    const kind = r.kind as SpotterRuleKind;
    let label: string;
    if (kind === 'type') label = AIRCRAFT_TYPES[r.value] ? `Any ${aircraftTypeName(r.value)} (${r.value})` : `Any type starting ${r.value}`;
    else if (kind === 'airline') label = `Any ${names.find((n) => n.icao === r.value)?.name ?? r.value} flight`;
    else if (kind === 'tier') label = `Anything ${TIER_NAME[r.value] ?? r.value} or rarer`;
    else label = `Registration ${r.value}`;
    return { id: r.id, kind, value: r.value, radiusKm: r.radiusKm, label };
  });
}

/** Spotter alerts: your rules, and the live planes near home that match them. */
export const spotterRoutes: FastifyPluginAsync<{ db: Db; redis: Redis }> = async (app, { db, redis }) => {
  app.get('/spotter', async (req, reply): Promise<SpotterResponse | void> => {
    const parsed = pilotQuery.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: 'pilotId required' });
    const { pilotId } = parsed.data;

    const [ruleRows, [u], snap] = await Promise.all([
      db.select().from(spotterRules).where(eq(spotterRules.userId, pilotId)).orderBy(asc(spotterRules.createdAt)),
      db.select({ lat: users.homeLat, lon: users.homeLon }).from(users).where(eq(users.id, pilotId)),
      readSnapshot(redis),
    ]);
    const rules = await labelRules(db, ruleRows);
    if (!rules.length || !snap || u?.lat == null || u.lon == null) return { rules, matches: [] };
    const home = { lat: u.lat, lon: u.lon };
    const maxR = Math.max(...rules.map((r) => r.radiusKm));

    const found: (Omit<SpotterMatch, 'airlineName'> & { airlineIcao: string })[] = [];
    for (const p of snap.aircraft) {
      if (p.onGround) continue;
      const km = haversineKm(home.lat, home.lon, p.lat, p.lon);
      if (km > maxR) continue;
      const tier = estimateTier(p.typeCode, p.airlineIcao);
      const tierRank = RARITY_TIERS.indexOf(tier);
      // One match per plane: the first rule it satisfies (rules are in the order you made them).
      const rule = rules.find((r) => km <= r.radiusKm && matchesRule(r, p, tierRank, r.kind === 'tier' ? RARITY_TIERS.indexOf(r.value as never) : -1));
      if (!rule) continue;
      const approach = predictApproach(p, home, HORIZON_S);
      found.push({
        ruleId: rule.id,
        ruleLabel: rule.label,
        hex: p.hex,
        callsign: p.callsign,
        airlineIcao: p.airlineIcao,
        typeCode: p.typeCode,
        typeName: aircraftTypeName(p.typeCode),
        registration: p.registration,
        tier,
        altitudeFt: p.altitudeFt,
        distanceKm: Math.round(km * 10) / 10,
        bearingDeg: Math.round(bearingDeg(home.lat, home.lon, p.lat, p.lon)),
        closestKm: approach ? Math.round(approach.minKm * 10) / 10 : null,
        overheadInS: etaIntoCircle(p, { ...home, radiusKm: OVERFLIGHT_RANGE_KM }, HORIZON_S),
      });
    }

    const codes = [...new Set(found.map((f) => f.airlineIcao))];
    const names = codes.length ? await db.select({ icao: airlines.icao, name: airlines.name }).from(airlines).where(inArray(airlines.icao, codes)) : [];
    return {
      rules,
      matches: found
        .map(({ airlineIcao, ...m }) => ({ ...m, airlineName: names.find((n) => n.icao === airlineIcao)?.name ?? null }))
        .sort((a, b) => a.distanceKm - b.distanceKm),
    };
  });

  /** Airlines seen in the region, for the rule picker. */
  app.get('/spotter/airlines', async () => {
    const rows = await db
      .selectDistinct({ icao: airlines.icao, name: airlines.name })
      .from(sightings)
      .innerJoin(airlines, eq(airlines.icao, sightings.airlineIcao));
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  });

  app.post('/spotter/rules', async (req, reply) => {
    const parsed = ruleBody.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Check the rule and try again.' });
    const { pilotId, kind, radiusKm } = parsed.data;
    const value = normaliseRuleValue(kind, parsed.data.value);
    const problem = invalid(kind, value);
    if (problem) return reply.code(400).send({ error: problem });

    const existing = await db.select().from(spotterRules).where(eq(spotterRules.userId, pilotId));
    const same = existing.find((r) => r.kind === kind && r.value === value);
    if (same) {
      // Same rule again: just update how far it watches.
      await db.update(spotterRules).set({ radiusKm }).where(eq(spotterRules.id, same.id));
      return { ok: true, id: same.id };
    }
    if (existing.length >= SPOTTER_MAX_RULES) return reply.code(400).send({ error: `You can have up to ${SPOTTER_MAX_RULES} rules.` });
    const [u] = await db.select({ id: users.id }).from(users).where(eq(users.id, pilotId));
    if (!u) return reply.code(404).send({ error: 'Unknown pilot' });
    const [row] = await db.insert(spotterRules).values({ userId: pilotId, kind, value, radiusKm }).returning({ id: spotterRules.id });
    return { ok: true, id: row!.id };
  });

  app.delete('/spotter/rules/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    const parsed = pilotQuery.safeParse(req.query);
    if (!parsed.success || !Number.isInteger(id)) return reply.code(400).send({ error: 'Bad request' });
    const gone = await db
      .delete(spotterRules)
      .where(and(eq(spotterRules.id, id), eq(spotterRules.userId, parsed.data.pilotId)))
      .returning({ id: spotterRules.id });
    return gone.length ? { ok: true } : reply.code(404).send({ error: 'No such rule' });
  });
};
