import { aircraft, airlines, catches, users, type Db } from '@tw/db';
import {
  airportBoost,
  aircraftTypeName,
  catchXp,
  gameFor,
  haversineKm,
  insideZone,
  MAX_LOCK_BONUS,
  planeZoneFactor,
  type FairnessReport,
  ZONE_SLACK_KM,
  type CatchResponse,
  type ChallengeDay,
  type GameStreaksResponse,
  type LeaderboardResponse,
  type PilotHangarResponse,
  type RarityTier,
  rankFor,
  untilText,
  zoneReadyAt,
} from '@tw/shared';
import { and, count, countDistinct, desc, eq, inArray, sql } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { computeBoard, pilotKey } from '../board.ts';
import { bestStreaks, gameTops, streakOnCatch } from '../streaks.ts';
import { tierResolver } from '../localRarity.ts';
import { caughtToday, challengeDay, rerollChallenge, settleChallenge, timeZoneOf, validTimeZone } from '../challenge.ts';
import { findLive } from '../snapshot.ts';
import { expireCallouts, groundStopOn, payTip, settleCallouts, settleSnipe, settleWobble } from '../perks.ts';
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

const catchSchema = z.object({
  pilotId: z.string().uuid(),
  hex: z.string().regex(/^[0-9a-f]{6}$/),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  isRemote: z.boolean(),
  xp: z.number().int().min(1).max(10_000),
  misses: z.number().int().min(0).max(5).default(1),
  /** The game had a record holder's wobble on it (record perks). */
  wobbled: z.boolean().optional(),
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
    // Ground stop (Airlines record perk): a friend stopped you catching this airline for now.
    const stop = await groundStopOn(db, c.pilotId, plane.airlineIcao);
    if (stop) {
      return reply.code(409).send({
        ok: false,
        error: `Ground stop: ${stop.by} grounded ${stop.airlineName} for you until ${stop.until.toLocaleString('en-US', { timeZone: await timeZoneOf(db, c.pilotId), weekday: 'short', hour: 'numeric', minute: '2-digit' })}.`,
      });
    }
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

    // Perfect streak bonus (2026-12-16): the 3rd perfect game in a row in this plane's catch game on
    // earns +10%, rising to +50%. A failure here must not lose the catch.
    const game = gameFor(c.hex);
    const run = c.misses === 0 ? await streakOnCatch(db, c.pilotId, game).catch(() => null) : null;
    const streakXp = run && run.pct > 0 ? Math.max(1, Math.round(xp * run.pct)) : 0;
    const total = xp + streakXp;

    // A catch points at its airframe row. The collector writes one for every plane it watches, but
    // make sure here too, so a plane seen only outside the home region can never fail the catch.
    await db
      .insert(aircraft)
      .values({ hex: c.hex, registration: plane.registration, typeCode: plane.typeCode, airlineIcao: plane.airlineIcao, firstSeenAt: new Date(plane.seenAt), lastSeenAt: new Date(plane.seenAt) })
      .onConflictDoNothing({ target: aircraft.hex });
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
    const challenge = await settleChallenge(db, redis, c.pilotId).catch((err: unknown) => {
      req.log.warn({ err }, 'daily challenge check failed');
      return undefined;
    });
    // Record perks: a failure there must not lose the catch either.
    const perks = async () => {
      const shrug = c.wobbled ? await settleWobble(db, c.pilotId) : undefined;
      await expireCallouts(db);
      const callout = await settleCallouts(db, c.pilotId, tier);
      const sniped = await settleSnipe(db, c.pilotId, total);
      const tip = await payTip(db, c.pilotId, total);
      return { shrug, callout, tip, sniped };
    };
    const extra = await perks().catch((err: unknown) => {
      req.log.warn({ err }, 'record perks failed');
      return {};
    });
    return { ok: true, xp: total, challenge, ...extra, ...(run && streakXp ? { streak: { n: run.n, pct: run.pct, xp: streakXp, game } } : {}) };
  });

  /** Today's challenges for a pilot (the profile menu's Today). */
  app.get<{ Params: { id: string } }>('/pilots/:id/challenge', async (req, reply): Promise<ChallengeDay | void> => {
    const id = z.string().uuid().safeParse(req.params.id);
    if (!id.success) return reply.code(400).send({ error: 'Invalid pilot id' });
    return challengeDay(db, redis, id.data);
  });

  /** Reroll one of today's challenges (level 18+, once a day). */
  app.post<{ Params: { id: string }; Body: unknown }>('/pilots/:id/challenge/reroll', async (req, reply) => {
    const id = z.string().uuid().safeParse(req.params.id);
    const body = z.object({ slot: z.number().int().min(1).max(2) }).safeParse(req.body);
    if (!id.success || !body.success) return reply.code(400).send({ ok: false, error: 'Invalid reroll' });
    const r = await rerollChallenge(db, redis, id.data, body.data.slot);
    if (!r.ok) return reply.code(409).send(r);
    return r;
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
      db.select({ n: count(catches.id), types: countDistinct(catches.typeCode), airlines: countDistinct(catches.airlineIcao) }).from(catches).where(eq(catches.userId, id)),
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
      airlines: totals[0]?.airlines ?? 0,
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

  app.get<{ Querystring: { period?: string; pilotId?: string } }>('/leaderboard', async (req): Promise<LeaderboardResponse> => {
    const period = req.query.period === 'all' ? 'all' : req.query.period === 'day' ? 'day' : 'week';
    return (await computeBoard(db, period, req.query.pilotId)).response;
  });

  /** Best win streak in each catch game, and who has it (the Leaderboard's Game streaks). */
  app.get<{ Querystring: { pilotId?: string } }>('/leaderboard/streaks', async (req): Promise<GameStreaksResponse> => {
    const me = z.string().uuid().safeParse(req.query.pilotId).data;
    const [rows, names] = await Promise.all([bestStreaks(db), db.select({ id: users.id, displayName: users.displayName }).from(users)]);
    const nameOf = new Map(names.map((u) => [u.id, u.displayName ?? 'Unnamed pilot']));
    // Tied: whoever got there first goes first (gameTops).
    const games = gameTops(rows).map(({ game, best, top, all }) => ({
      game,
      best,
      holders: top.map((r) => ({ key: pilotKey(r.userId), displayName: nameOf.get(r.userId) ?? 'Unnamed pilot', mine: r.userId === me })),
      you: all.find((r) => r.userId === me)?.best ?? 0,
    }));
    return { games: games.sort((a, b) => b.best - a.best || a.game.localeCompare(b.game)) };
  });
};
