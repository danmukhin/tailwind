import { airlines, catches, pilotAwards, pilotBoosts, users, zones, type Db } from '@tw/db';
import {
  aircraftTypeName,
  BOOST_KINDS,
  BOOST_MINUTES,
  BOOSTS,
  COLLECTION_SETS,
  estimateTier,
  etaIntoCircle,
  featuredSetFor,
  haversineKm,
  isBounty,
  MASTERY,
  MASTERY_GOLD_BOOST,
  masteryFor,
  rushHourFor,
  setProgress,
  STREAK_BOOST_EVERY,
  WELCOME_BOOSTS,
  type Award,
  type BoostKind,
  type Bounty,
  type Caught,
  type ProgressResponse,
} from '@tw/shared';
import { and, count, eq, gt, inArray, sql } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { config } from '../config.ts';
import { readSnapshot } from '../snapshot.ts';
import { catchingZonesOf, pilotCoverage } from './zones.ts';

/**
 * Collection sets, type mastery, boosts and events (rules in packages/shared/src/goals.ts).
 * Everything that changes XP or catch chance is decided here, never trusted from the browser.
 */

const boostKey = (pilotId: string, kind: BoostKind) => `boost:${pilotId}:${kind}`;

/** Timed boosts running for a pilot, with when each ends. */
export async function activeBoosts(redis: Redis, pilotId: string) {
  const ttl = await Promise.all(BOOST_KINDS.map((k) => redis.pttl(boostKey(pilotId, k))));
  const now = Date.now();
  return BOOST_KINDS.flatMap((kind, i) => (ttl[i]! > 0 ? [{ kind, endsAt: new Date(now + ttl[i]!).toISOString() }] : []));
}

export async function isBoostActive(redis: Redis, pilotId: string, kind: BoostKind) {
  return (await redis.pttl(boostKey(pilotId, kind))) > 0;
}

async function boostCounts(db: Db, pilotId: string): Promise<Record<BoostKind, number>> {
  const rows = await db.select().from(pilotBoosts).where(eq(pilotBoosts.userId, pilotId));
  const out = { lure: 0, tailwind: 0, 'quick-settle': 0 } as Record<BoostKind, number>;
  for (const r of rows) if (r.kind in out) out[r.kind as BoostKind] = r.count;
  return out;
}

async function grantBoosts(db: Db, pilotId: string, kinds: BoostKind[]) {
  for (const kind of kinds) {
    await db
      .insert(pilotBoosts)
      .values({ userId: pilotId, kind, count: 1 })
      .onConflictDoUpdate({ target: [pilotBoosts.userId, pilotBoosts.kind], set: { count: sql`${pilotBoosts.count} + 1` } });
  }
}

/** The types and airlines a pilot has caught (from verified catches). */
async function caughtBy(db: Db, pilotId: string): Promise<Caught & { any: boolean }> {
  const rows = await db.selectDistinct({ typeCode: catches.typeCode, airlineIcao: catches.airlineIcao }).from(catches).where(eq(catches.userId, pilotId));
  return {
    types: new Set(rows.flatMap((r) => (r.typeCode ? [r.typeCode] : []))),
    airlines: new Set(rows.map((r) => r.airlineIcao)),
    any: rows.length > 0,
  };
}

/** YYYY-MM-DD in the region's time zone, `daysAgo` days back. */
function regionDate(daysAgo = 0) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: config.REGION_TZ }).format(new Date(Date.now() - daysAgo * 86_400_000));
}

/**
 * Rewards this catch earns, decided before it's stored: a welcome kit on the first catch, sets it
 * completes, gold mastery on its type, and a streak boost every few days in a row. Each is saved
 * once (pilot_awards), so it can never be earned twice; returns only what was newly saved.
 */
export async function awardCatch(db: Db, pilotId: string, plane: { typeCode: string | null; airlineIcao: string }): Promise<Award[]> {
  const [caught, had, [typeCount], days] = await Promise.all([
    caughtBy(db, pilotId),
    db.select({ id: pilotAwards.awardId }).from(pilotAwards).where(eq(pilotAwards.userId, pilotId)),
    plane.typeCode
      ? db.select({ n: count() }).from(catches).where(and(eq(catches.userId, pilotId), eq(catches.typeCode, plane.typeCode)))
      : Promise.resolve([{ n: 0 }]),
    db
      .selectDistinct({ d: sql<string>`((${catches.caughtAt} at time zone ${config.REGION_TZ})::date)::text` })
      .from(catches)
      .where(and(eq(catches.userId, pilotId), gt(catches.caughtAt, sql`now() - interval '400 days'`))),
  ]);
  const owned = new Set(had.map((h) => h.id));
  const out: Award[] = [];

  if (!caught.any) {
    out.push({ id: 'welcome', title: 'Welcome aboard', detail: 'Two boosts to try: a Lure and a Tailwind.', xp: 0, boosts: [...WELCOME_BOOSTS] });
  }

  const after: Caught = {
    types: new Set([...caught.types, ...(plane.typeCode ? [plane.typeCode] : [])]),
    airlines: new Set([...caught.airlines, plane.airlineIcao]),
  };
  for (const set of COLLECTION_SETS) {
    if (owned.has(`set:${set.id}`) || !setProgress(set, after).complete) continue;
    out.push({
      id: `set:${set.id}`,
      title: `Set complete: ${set.name}`,
      detail: `+${set.reward.xp} XP and a ${BOOSTS[set.reward.boost].name} boost.`,
      xp: set.reward.xp,
      boosts: [set.reward.boost],
    });
  }

  const gold = MASTERY.at(-1)!;
  if (plane.typeCode && (typeCount?.n ?? 0) + 1 >= gold.at && !owned.has(`mastery:${plane.typeCode}:gold`)) {
    out.push({
      id: `mastery:${plane.typeCode}:gold`,
      title: `Gold mastery: ${aircraftTypeName(plane.typeCode)}`,
      detail: `${gold.at} caught. A ${BOOSTS[MASTERY_GOLD_BOOST].name} boost.`,
      xp: 0,
      boosts: [MASTERY_GOLD_BOOST],
    });
  }

  // First catch of the day: count the days in a row, including today.
  const today = regionDate();
  const dates = new Set(days.map((d) => d.d));
  if (!dates.has(today)) {
    let streak = 1;
    while (dates.has(regionDate(streak))) streak += 1;
    if (streak % STREAK_BOOST_EVERY === 0 && !owned.has(`streak:${today}`)) {
      out.push({ id: `streak:${today}`, title: `${streak}-day streak`, detail: 'A Tailwind boost for keeping it going.', xp: 0, boosts: ['tailwind'] });
    }
  }

  if (out.length === 0) return [];
  const saved = await db
    .insert(pilotAwards)
    .values(out.map((a) => ({ userId: pilotId, awardId: a.id })))
    .onConflictDoNothing()
    .returning({ id: pilotAwards.awardId });
  const fresh = out.filter((a) => saved.some((s) => s.id === a.id));
  await grantBoosts(
    db,
    pilotId,
    fresh.flatMap((a) => a.boosts),
  );
  return fresh;
}

async function progressOf(db: Db, redis: Redis, pilotId: string, homeLon: number | null): Promise<ProgressResponse> {
  const [caught, perType, boosts, active] = await Promise.all([
    caughtBy(db, pilotId),
    db
      .select({ typeCode: catches.typeCode, n: count() })
      .from(catches)
      .where(eq(catches.userId, pilotId))
      .groupBy(catches.typeCode),
    boostCounts(db, pilotId),
    activeBoosts(redis, pilotId),
  ]);
  const now = Date.now();
  const featured = featuredSetFor(now);
  return {
    sets: COLLECTION_SETS.map((s) => setProgress(s, caught)),
    mastery: perType
      .flatMap((r) => (r.typeCode ? [{ typeCode: r.typeCode, count: r.n, level: masteryFor(r.n).level }] : []))
      .sort((a, b) => b.count - a.count),
    boosts,
    active,
    events: {
      rushHour: homeLon != null ? rushHourFor(now, homeLon) : null,
      featuredSetId: featured.set.id,
      featuredEndsAt: featured.endsAt,
    },
  };
}

const idSchema = z.string().uuid();
const activateSchema = z.object({ pilotId: z.string().uuid(), kind: z.enum(['lure', 'tailwind', 'quick-settle']) });

export const goalRoutes: FastifyPluginAsync<{ db: Db; redis: Redis }> = async (app, { db, redis }) => {
  /** Sets, mastery, boosts and today's events for a pilot. */
  app.get<{ Params: { id: string } }>('/pilots/:id/progress', async (req, reply): Promise<ProgressResponse | void> => {
    const id = idSchema.safeParse(req.params.id);
    if (!id.success) return reply.code(400).send({ error: 'Invalid pilot' });
    const [u] = await db.select({ homeLon: users.homeLon }).from(users).where(eq(users.id, id.data));
    if (!u) return reply.code(404).send({ error: 'Unknown pilot' });
    return progressOf(db, redis, id.data, u.homeLon);
  });

  /** Use a boost you hold. Timed boosts can't stack; Quick settle needs a zone that's waiting. */
  app.post('/boosts/activate', async (req, reply) => {
    const parsed = activateSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid boost' });
    const { pilotId, kind } = parsed.data;
    const [u] = await db.select({ homeLon: users.homeLon }).from(users).where(eq(users.id, pilotId));
    if (!u) return reply.code(404).send({ error: 'Unknown pilot' });

    if (BOOSTS[kind].timed && (await isBoostActive(redis, pilotId, kind))) {
      return reply.code(409).send({ error: `A ${BOOSTS[kind].name} is already running.` });
    }
    if (kind === 'quick-settle') {
      const [waiting] = await db
        .select({ n: count() })
        .from(zones)
        .where(and(eq(zones.userId, pilotId), gt(zones.activeAt, sql`now()`)));
      if (!waiting?.n) return reply.code(409).send({ error: 'None of your zones are waiting to start.' });
    }
    const [spent] = await db
      .update(pilotBoosts)
      .set({ count: sql`${pilotBoosts.count} - 1` })
      .where(and(eq(pilotBoosts.userId, pilotId), eq(pilotBoosts.kind, kind), gt(pilotBoosts.count, 0)))
      .returning({ count: pilotBoosts.count });
    if (!spent) return reply.code(409).send({ error: `You don't have a ${BOOSTS[kind].name} boost.` });

    if (kind === 'quick-settle') {
      await db
        .update(zones)
        .set({ activeAt: sql`now()` })
        .where(and(eq(zones.userId, pilotId), gt(zones.activeAt, sql`now()`)));
    } else {
      await redis.set(boostKey(pilotId, kind), '1', 'PX', BOOST_MINUTES * 60_000);
    }
    return progressOf(db, redis, pilotId, u.homeLon);
  });

  /** Legendary planes in your coverage area now: bounties worth double while they're around. */
  app.get<{ Querystring: { pilotId?: string } }>('/events/bounties', async (req, reply): Promise<{ bounties: Bounty[] } | void> => {
    const id = idSchema.safeParse(req.query.pilotId);
    if (!id.success) return reply.code(400).send({ error: 'Invalid pilot' });
    const [u] = await db.select({ areaId: users.areaId, homeLat: users.homeLat, homeLon: users.homeLon }).from(users).where(eq(users.id, id.data));
    if (!u || u.homeLat == null || u.homeLon == null) return { bounties: [] };
    const [area, snap, zoneRows] = await Promise.all([pilotCoverage(db, redis, u), readSnapshot(redis), catchingZonesOf(db, redis, id.data)]);
    if (!snap) return { bounties: [] };

    const found = snap.aircraft.filter(
      (p) => !p.onGround && isBounty(estimateTier(p.typeCode, p.airlineIcao)) && haversineKm(area.lat, area.lon, p.lat, p.lon) <= area.radiusKm,
    );
    const codes = [...new Set(found.map((p) => p.airlineIcao))];
    const names = codes.length ? await db.select({ icao: airlines.icao, name: airlines.name }).from(airlines).where(inArray(airlines.icao, codes)) : [];
    const nameOf = new Map(names.map((n) => [n.icao, n.name]));

    return {
      bounties: found
        .map((p) => {
          const etas = zoneRows.map((z) => etaIntoCircle(p, z, 30 * 60)).filter((e): e is number => e != null);
          return {
            hex: p.hex,
            callsign: p.callsign,
            airlineName: nameOf.get(p.airlineIcao) ?? null,
            typeName: aircraftTypeName(p.typeCode),
            etaS: etas.length ? Math.min(...etas) : null,
            distanceKm: Math.round(haversineKm(u.homeLat!, u.homeLon!, p.lat, p.lon)),
          };
        })
        .sort((a, b) => (a.etaS ?? 1e9) - (b.etaS ?? 1e9) || a.distanceKm - b.distanceKm),
    };
  });
};
