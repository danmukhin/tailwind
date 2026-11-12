import { catches, users, type Db } from '@tw/db';
import {
  CATCH_RADIUS_KM,
  catchXp,
  estimateTier,
  haversineKm,
  MAX_LOCK_BONUS,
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
});

/** Allow for the plane moving between the collector's poll and the tap. */
const DISTANCE_SLACK_KM = 3;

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

    const [pilot] = await db.select({ id: users.id }).from(users).where(eq(users.id, c.pilotId));
    if (!pilot) return reply.code(404).send({ ok: false, error: 'Unknown pilot' });

    const plane = await findLive(redis, c.hex);
    if (!plane) return reply.code(409).send({ ok: false, error: 'That plane is no longer in live data' });
    if (plane.onGround) return reply.code(409).send({ ok: false, error: 'Planes on the ground can’t be caught' });
    const distanceKm = haversineKm(c.lat, c.lon, plane.lat, plane.lon);
    if (distanceKm > CATCH_RADIUS_KM + DISTANCE_SLACK_KM) {
      return reply.code(409).send({ ok: false, error: 'That plane is out of range' });
    }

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
    const maxXp = Math.round(catchXp({ ...plane, tier }, repeats?.n ?? 0).xp * MAX_LOCK_BONUS);
    const xp = Math.min(c.xp, maxXp);

    await db.insert(catches).values({
      userId: c.pilotId,
      hex: c.hex,
      callsign: plane.callsign,
      typeCode: plane.typeCode,
      airlineIcao: plane.airlineIcao,
      tier,
      xpEarned: xp,
      lat: c.lat,
      lon: c.lon,
      distanceKm,
      isRemote: c.isRemote,
    });
    await db.update(users).set({ xp: sql`${users.xp} + ${xp}` }).where(eq(users.id, c.pilotId));
    return { ok: true, xp };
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
