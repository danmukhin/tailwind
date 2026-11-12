import { catches, users, type Db } from '@tw/db';
import {
  catchChance,
  catchXp,
  estimateTier,
  haversineKm,
  insideZone,
  LURE_CHANCE_BONUS,
  MAX_CATCH_ATTEMPTS,
  MAX_LOCK_BONUS,
  planeZoneFactor,
  xpBonuses,
  type FairnessReport,
  ZONE_SLACK_KM,
  type CatchResponse,
  type LeaderboardEntry,
  type LeaderboardResponse,
  type RarityTier,
} from '@tw/shared';
import { and, count, desc, eq, gt, max, sql, sum } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { config } from '../config.ts';
import { findLive } from '../snapshot.ts';
import { awardCatch, isBoostActive } from './goals.ts';
import { catchingZonesOf } from './zones.ts';

/**
 * Pilots, server-validated catches, and the leaderboard.
 * DRAFT auth: a pilot is a random id the browser generates and keeps. Week 3 swaps this for
 * real accounts; the validation below already stops faked catches.
 */
const pilotSchema = z.object({
  id: z.string().uuid(),
  displayName: z
    .string()
    .trim()
    .min(2)
    .max(24)
    .regex(/^[\w .'-]+$/, 'Letters, numbers, spaces and . _ - only'),
});

const catchSchema = z.object({
  pilotId: z.string().uuid(),
  hex: z.string().regex(/^[0-9a-f]{6}$/),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  isRemote: z.boolean(),
  xp: z.number().int().min(1).max(10_000),
  misses: z.number().int().min(0).max(5).default(1),
});


export const pilotRoutes: FastifyPluginAsync<{ db: Db; redis: Redis }> = async (app, { db, redis }) => {
  /** Register or rename a pilot. */
  app.post('/pilots', async (req, reply) => {
    const parsed = pilotSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'Invalid pilot' });
    const { id, displayName } = parsed.data;
    await db
      .insert(users)
      .values({ id, displayName })
      .onConflictDoUpdate({ target: users.id, set: { displayName } });
    return { id, displayName };
  });

  /** Record a catch after checking it could really have happened. */
  app.post('/catches', async (req, reply): Promise<CatchResponse | void> => {
    const parsed = catchSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: 'Invalid catch' });
    const c = parsed.data;

    const [pilot] = await db.select({ id: users.id, homeLon: users.homeLon }).from(users).where(eq(users.id, c.pilotId));
    if (!pilot) return reply.code(404).send({ ok: false, error: 'Unknown pilot' });

    const plane = await findLive(redis, c.hex);
    if (!plane) return reply.code(409).send({ ok: false, error: 'That plane is no longer in live data' });
    if (plane.onGround) return reply.code(409).send({ ok: false, error: 'Planes on the ground can’t be caught' });
    // It has to be inside one of your zones that has finished settling; the best one counts.
    const factorOf = (z: { fairness: unknown }) => planeZoneFactor(z.fairness as FairnessReport, plane.altitudeFt);
    const zone = (await catchingZonesOf(db, redis, c.pilotId))
      .filter((z) => insideZone(z, plane.lat, plane.lon, ZONE_SLACK_KM))
      .sort((a, b) => factorOf(b) - factorOf(a))[0];
    if (!zone) return reply.code(409).send({ ok: false, error: 'That plane is not inside one of your active zones' });
    const distanceKm = haversineKm(zone.lat, zone.lon, plane.lat, plane.lon);

    const today = sql`(${catches.caughtAt} at time zone ${config.REGION_TZ})::date = (now() at time zone ${config.REGION_TZ})::date`;
    const [[already], [repeats]] = await Promise.all([
      db.select({ n: count() }).from(catches).where(and(eq(catches.userId, c.pilotId), eq(catches.hex, c.hex), today)),
      db
        .select({ n: count() })
        .from(catches)
        .where(
          and(
            eq(catches.userId, c.pilotId),
            eq(catches.airlineIcao, plane.airlineIcao),
            plane.typeCode ? eq(catches.typeCode, plane.typeCode) : sql`${catches.typeCode} is null`,
            today,
          ),
        ),
    ]);
    if ((already?.n ?? 0) > 0) return reply.code(409).send({ ok: false, error: 'Already caught today' });

    // Same fair-catch rules as the client, then cap at the best possible lock bonus.
    const tier = estimateTier(plane.typeCode, plane.airlineIcao);
    const maxXp = Math.round(catchXp({ ...plane, tier }, repeats?.n ?? 0, factorOf(zone)).xp * MAX_LOCK_BONUS);
    const xp = Math.min(c.xp, maxXp);

    // The catch roll, done here so it can't be skipped: rarer planes break free more often.
    const triesKey = `catchtries:${c.pilotId}:${c.hex}`;
    const tries = Number((await redis.get(triesKey)) ?? 0);
    if (tries >= MAX_CATCH_ATTEMPTS) {
      return reply.code(409).send({ ok: false, fled: true, error: 'It got away. Try again once it leaves your zones and comes back.' });
    }
    const [lure, tailwind] = await Promise.all([isBoostActive(redis, c.pilotId, 'lure'), isBoostActive(redis, c.pilotId, 'tailwind')]);
    const chance = catchChance(tier, c.misses, lure ? LURE_CHANCE_BONUS : 0);
    if (Math.random() >= chance) {
      const n = await redis.incr(triesKey);
      await redis.expire(triesKey, 30 * 60);
      const fled = n >= MAX_CATCH_ATTEMPTS;
      return { ok: false, chance, fled, brokeFree: !fled, attemptsLeft: Math.max(0, MAX_CATCH_ATTEMPTS - n), error: fled ? 'It got away.' : 'It broke free!' };
    }
    await redis.del(triesKey);

    // Events and boosts multiply the catch (capped); sets, mastery and streaks add rewards on top.
    const { factor, bonuses } = xpBonuses({ tier, typeCode: plane.typeCode, airlineIcao: plane.airlineIcao }, { now: Date.now(), homeLon: pilot.homeLon, tailwind });
    const awards = await awardCatch(db, c.pilotId, plane);
    const total = Math.round(xp * factor) + awards.reduce((s, a) => s + a.xp, 0);

    await db.insert(catches).values({
      userId: c.pilotId,
      hex: c.hex,
      callsign: plane.callsign,
      typeCode: plane.typeCode,
      airlineIcao: plane.airlineIcao,
      tier,
      xpEarned: total,
      lat: zone.lat,
      lon: zone.lon,
      distanceKm,
      isRemote: c.isRemote,
    });
    await db.update(users).set({ xp: sql`${users.xp} + ${total}` }).where(eq(users.id, c.pilotId));
    return { ok: true, xp: total, chance, bonuses, awards };
  });

  /** Top pilots this week or all time, plus the requesting pilot's own row. */
  app.get<{ Querystring: { period?: string; pilotId?: string } }>(
    '/leaderboard',
    async (req): Promise<LeaderboardResponse> => {
      const period = req.query.period === 'all' ? 'all' : 'week';
      const since = period === 'week' ? gt(catches.caughtAt, sql`now() - interval '7 days'`) : undefined;

      const rows = await db
        .select({
          pilotId: users.id,
          displayName: users.displayName,
          xp: sum(catches.xpEarned).mapWith(Number),
          catches: count(catches.id),
          bestTier: max(catches.tier),
        })
        .from(catches)
        .innerJoin(users, eq(users.id, catches.userId))
        .where(since)
        .groupBy(users.id, users.displayName)
        .orderBy(desc(sum(catches.xpEarned)), desc(count(catches.id)));

      const all: LeaderboardEntry[] = rows.map((r, i) => ({
        rank: i + 1,
        pilotId: r.pilotId,
        displayName: r.displayName ?? 'Unnamed pilot',
        xp: r.xp ?? 0,
        catches: r.catches,
        bestTier: (r.bestTier as RarityTier | null) ?? null,
      }));
      return {
        period,
        entries: all.slice(0, 25),
        you: all.find((e) => e.pilotId === req.query.pilotId) ?? null,
      };
    },
  );
};
