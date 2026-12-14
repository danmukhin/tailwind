import { createHash } from 'node:crypto';
import { aircraft, airlines, catches, challengeCompletions, users, type Db } from '@tw/db';
import {
  airportBoost,
  aircraftTypeName,
  catchXp,
  haversineKm,
  insideZone,
  MAX_LOCK_BONUS,
  planeZoneFactor,
  type FairnessReport,
  ZONE_SLACK_KM,
  type CatchResponse,
  type ChallengeState,
  type LeaderboardEntry,
  type LeaderboardResponse,
  type PilotHangarResponse,
  type RarityTier,
  type TieBreak,
  RARITY_TIERS,
  rankFor,
  untilText,
  zoneReadyAt,
} from '@tw/shared';
import { and, asc, count, countDistinct, desc, eq, gt, inArray, max, sql } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { config } from '../config.ts';
import { tierResolver } from '../localRarity.ts';
import { caughtToday, challengeState, settleChallenge, timeZoneOf, validTimeZone } from '../challenge.ts';
import { findLive } from '../snapshot.ts';
import { loadLayouts } from './airport.ts';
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
  /** The browser's time zone, e.g. "America/Denver". Anything unknown is ignored. */
  timeZone: z.string().max(64).optional(),
});

/**
 * A pilot's public key on the leaderboard: a short hash of their id, like chat's author keys and
 * the Airports board's keys. Pilot ids work like passwords, so they never leave the server for
 * anyone but their owner.
 */
const pilotKey = (uid: string) => createHash('sha256').update(`pilot:${uid}`).digest('hex').slice(0, 12);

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
    const timeZone = validTimeZone(parsed.data.timeZone);
    await db
      .insert(users)
      .values({ id, displayName, timeZone })
      .onConflictDoUpdate({ target: users.id, set: timeZone ? { displayName, timeZone } : { displayName } });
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
    // It has to be inside one of your zones that has settled and, for rarer planes, taken root
    // (moved zones catch rare planes after 1 h, epic 3 h, legendary 12 h); the best one counts.
    const tier = (await tierResolver(db, redis))(plane);
    const now = Date.now();
    const factorOf = (z: { fairness: unknown }) => planeZoneFactor(z.fairness as FairnessReport, plane.altitudeFt);
    const around = (await catchingZonesOf(db, redis, c.pilotId)).filter((z) => insideZone(z, plane.lat, plane.lon, ZONE_SLACK_KM));
    const zone = around.filter((z) => zoneReadyAt(z.activeAt, tier) <= now).sort((a, b) => factorOf(b) - factorOf(a))[0];
    if (!zone) {
      const soonest = Math.min(...around.map((z) => zoneReadyAt(z.activeAt, tier)));
      const error = around.length
        ? `That zone was moved too recently to catch a ${tier} plane. It can catch it ${untilText(new Date(soonest).toISOString())}.`
        : 'That plane is not inside one of your active zones';
      return reply.code(409).send({ ok: false, error });
    }
    const distanceKm = haversineKm(zone.lat, zone.lon, plane.lat, plane.lon);

    const today = caughtToday(await timeZoneOf(db, c.pilotId));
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

    // Same fair-catch rules as the client (including their airport's boost on this plane), then cap
    // at the best possible lock bonus.
    const [layout] = await loadLayouts(db, c.pilotId);
    const boost = layout ? airportBoost(layout.builds, layout.parked, { typeCode: plane.typeCode, airlineIcao: plane.airlineIcao, tier }).pct : 0;
    const maxXp = Math.round(catchXp({ ...plane, tier }, repeats?.n ?? 0, factorOf(zone), boost).xp * MAX_LOCK_BONUS);
    const xp = Math.min(c.xp, maxXp);

    const total = xp;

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
    // The daily challenge counts this catch; a failure there must not lose the catch itself.
    const challenge = await settleChallenge(db, c.pilotId).catch((err: unknown) => {
      req.log.warn({ err }, 'daily challenge check failed');
      return undefined;
    });
    return { ok: true, xp: total, challenge };
  });

  /** Today's challenge for a pilot (the header's Today item). */
  app.get<{ Params: { id: string } }>('/pilots/:id/challenge', async (req, reply): Promise<ChallengeState | void> => {
    const id = z.string().uuid().safeParse(req.params.id);
    if (!id.success) return reply.code(400).send({ error: 'Invalid pilot id' });
    return challengeState(db, id.data);
  });

  /**
   * A peek into a pilot's hangar (opened from the leaderboard): totals and their best six planes.
   * Found by the leaderboard's opaque key, never a pilot id (2026-12-13: the board used to hand
   * out pilot ids, and anyone holding one could sign in as that pilot).
   */
  app.get<{ Params: { key: string } }>('/pilots/peek/:key/hangar', async (req, reply): Promise<PilotHangarResponse | void> => {
    if (!/^[0-9a-f]{12}$/.test(req.params.key)) return reply.code(400).send({ error: 'Invalid pilot' });
    const ids = await db.select({ id: users.id }).from(users);
    const id = ids.find((r) => pilotKey(r.id) === req.params.key)?.id;
    if (!id) return reply.code(404).send({ error: 'Unknown pilot' });
    const [u] = await db.select({ displayName: users.displayName, avatar: users.avatar, xp: users.xp }).from(users).where(eq(users.id, id));
    if (!u) return reply.code(404).send({ error: 'Unknown pilot' });
    const [totals, rows] = await Promise.all([
      db.select({ n: count(catches.id), types: countDistinct(catches.typeCode) }).from(catches).where(eq(catches.userId, id)),
      db
        .select({
          hex: catches.hex,
          callsign: catches.callsign,
          typeCode: catches.typeCode,
          airlineIcao: catches.airlineIcao,
          tier: catches.tier,
          caughtAt: catches.caughtAt,
          photoUrl: aircraft.photoUrl,
          photoCredit: aircraft.photoCredit,
        })
        .from(catches)
        .leftJoin(aircraft, eq(aircraft.hex, catches.hex))
        .where(eq(catches.userId, id))
        .orderBy(desc(catches.tier), desc(catches.caughtAt))
        .limit(60),
    ]);
    // One card per airframe.
    const seen = new Set<string>();
    const best = rows.filter((r) => (seen.has(r.hex) ? false : (seen.add(r.hex), true))).slice(0, 6);
    const codes = [...new Set(best.map((r) => r.airlineIcao))];
    const names = codes.length ? await db.select({ icao: airlines.icao, name: airlines.name }).from(airlines).where(inArray(airlines.icao, codes)) : [];
    return {
      displayName: u.displayName ?? 'Unnamed pilot',
      avatar: u.avatar,
      level: rankFor(u.xp).level,
      xp: u.xp,
      catches: totals[0]?.n ?? 0,
      types: totals[0]?.types ?? 0,
      planes: best.map((r) => ({
        hex: r.hex,
        callsign: r.callsign,
        typeName: aircraftTypeName(r.typeCode),
        airlineName: names.find((n) => n.icao === r.airlineIcao)?.name ?? null,
        tier: r.tier as RarityTier,
        caughtAt: r.caughtAt.toISOString(),
        photo: r.photoUrl ? { url: r.photoUrl, credit: r.photoCredit } : null,
      })),
    };
  });

  app.get<{ Querystring: { period?: string; pilotId?: string } }>(
    '/leaderboard',
    async (req): Promise<LeaderboardResponse> => {
      const period = req.query.period === 'all' ? 'all' : req.query.period === 'day' ? 'day' : 'week';
      // Today (added 2026-12-13, the user: "add a daily leaderboard"): since midnight in the region's
      // time zone, so everyone on the board shares the same day.
      const start =
        period === 'day'
          ? sql`(date_trunc('day', now() at time zone ${config.REGION_TZ}) at time zone ${config.REGION_TZ})`
          : period === 'week'
            ? sql`now() - interval '7 days'`
            : null;
      const since = start ? gt(catches.caughtAt, start) : undefined;
      // A period's XP is its catches plus the daily-challenge bonuses finished in it.
      const bonus = sql`coalesce((select sum(${challengeCompletions.xp}) from ${challengeCompletions} where ${challengeCompletions.userId} = ${users.id}${
        start ? sql` and ${challengeCompletions.completedAt} > ${start}` : sql``
      }), 0)`;
      const periodXp = sql<number>`(coalesce(sum(${catches.xpEarned}), 0) + ${bonus})`;

      const [rows, bestRows] = await Promise.all([
        db
          .select({
            pilotId: users.id,
            displayName: users.displayName,
            avatar: users.avatar,
            totalXp: users.xp,
            xp: periodXp.mapWith(Number),
            catches: count(catches.id),
            types: countDistinct(catches.typeCode),
            bestTier: max(catches.tier),
            topXp: max(catches.xpEarned),
          })
          .from(catches)
          .innerJoin(users, eq(users.id, catches.userId))
          .where(since)
          .groupBy(users.id, users.displayName, users.avatar, users.xp)
          // Level on XP? Fewer catches ranks higher (more XP a catch; 2026-12-14, the user: "fewer
          // catches wins"), then whoever got there first (their last catch is the earlier).
          .orderBy(desc(periodXp), asc(count(catches.id)), asc(max(catches.caughtAt))),
        // Each pilot's rarest catch in the period (newest first among equals).
        db
          .selectDistinctOn([catches.userId], { userId: catches.userId, tier: catches.tier, typeCode: catches.typeCode, airlineIcao: catches.airlineIcao, caughtAt: catches.caughtAt })
          .from(catches)
          .where(since)
          .orderBy(catches.userId, desc(catches.tier), desc(catches.caughtAt)),
      ]);

      const codes = [...new Set(bestRows.map((r) => r.airlineIcao))];
      const names = codes.length ? await db.select({ icao: airlines.icao, name: airlines.name }).from(airlines).where(inArray(airlines.icao, codes)) : [];
      const airlineName = (icao: string) => names.find((n) => n.icao === icao)?.name ?? null;
      const bestOf = new Map(bestRows.map((r) => [r.userId, r]));

      // Pilot ids stay on the server: each entry carries an opaque key instead.
      const keyOf = new Map(rows.map((r) => [r.pilotId, pilotKey(r.pilotId)]));
      const idOf = new Map(rows.map((r) => [pilotKey(r.pilotId), r.pilotId]));
      const topXpOf = new Map(rows.map((r) => [pilotKey(r.pilotId), r.topXp ?? 0]));
      const all: LeaderboardEntry[] = rows.map((r, i) => {
        const b = bestOf.get(r.pilotId);
        return {
          rank: i + 1,
          key: keyOf.get(r.pilotId)!,
          mine: r.pilotId === req.query.pilotId,
          displayName: r.displayName ?? 'Unnamed pilot',
          xp: r.xp ?? 0,
          catches: r.catches,
          bestTier: (r.bestTier as RarityTier | null) ?? null,
          avatar: r.avatar,
          level: rankFor(r.totalXp).level,
          types: r.types,
          best: b ? { tier: b.tier as RarityTier, typeName: aircraftTypeName(b.typeCode), airlineName: airlineName(b.airlineIcao) } : null,
        };
      });

      /** What puts `a` ahead of `b` when they're level: fewer catches, more XP, or getting there first. */
      const splitBy = (a: LeaderboardEntry, b: LeaderboardEntry): TieBreak => (a.catches !== b.catches ? 'catches' : a.xp !== b.xp ? 'xp' : 'first');
      /**
       * A record's holder: of the pilots with the best value, whoever has fewer catches, then whoever's
       * higher on the board (more XP, then first to get there). The others level with them are listed.
       */
      const holder = (value: (e: LeaderboardEntry) => number, pool = all) => {
        if (!pool.length) return null;
        const best = Math.max(...pool.map(value));
        const [win, ...rest] = pool.filter((e) => value(e) === best).sort((a, b) => a.catches - b.catches || a.rank - b.rank);
        return { win: win!, tie: rest.length ? { with: rest.map((e) => ({ displayName: e.displayName, mine: e.mine })), by: splitBy(win!, rest[0]!) } : null };
      };
      const record = (h: ReturnType<typeof holder>, value: (e: LeaderboardEntry) => string, detail: (e: LeaderboardEntry) => string = () => '') =>
        h ? { key: h.win.key, mine: h.win.mine, displayName: h.win.displayName, value: value(h.win), detail: detail(h.win), tie: h.tie } : null;

      const rarest = holder((e) => RARITY_TIERS.indexOf(e.best!.tier), all.filter((e) => e.best));
      const mostCatches = holder((e) => e.catches);
      const mostTypes = holder((e) => e.types);
      const biggest = holder((e) => topXpOf.get(e.key) ?? 0);
      // The biggest single catch's plane: the holder's catch worth that much (their first, if more than one).
      const [bigCatch] = biggest
        ? await db
            .select({ xp: catches.xpEarned, typeCode: catches.typeCode, airline: airlines.name })
            .from(catches)
            .leftJoin(airlines, eq(airlines.icao, catches.airlineIcao))
            .where(and(since, eq(catches.userId, idOf.get(biggest.win.key)!), eq(catches.xpEarned, topXpOf.get(biggest.win.key) ?? 0)))
            .orderBy(asc(catches.caughtAt))
            .limit(1)
        : [];

      const you = all.find((e) => e.mine) ?? null;
      const aboveRow = you && you.rank > 1 ? all[you.rank - 2]! : null;

      return {
        period,
        entries: all.slice(0, 25),
        you,
        above: aboveRow ? { displayName: aboveRow.displayName, gap: aboveRow.xp - you!.xp + 1, tie: aboveRow.xp === you!.xp ? splitBy(aboveRow, you!) : null } : null,
        records: {
          rarest: record(rarest, (e) => `${e.best!.airlineName ?? ''} ${e.best!.typeName}`.trim(), (e) => e.best!.tier),
          mostCatches: record(mostCatches, (e) => `${e.catches} catches`),
          mostTypes: record(mostTypes, (e) => `${e.types} types`),
          biggest: bigCatch ? record(biggest, () => `+${bigCatch.xp} XP`, () => `${bigCatch.airline ?? ''} ${aircraftTypeName(bigCatch.typeCode)}`.trim()) : null,
        },
      };
    },
  );
};
