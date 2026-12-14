import { bonusXp, counters, perkUses, users, type Db } from '@tw/db';
import { insideZone, PERK_NAME, PERKS, planeZoneFactor, RARITY_TIERS, zoneReadyAt, type FairnessReport, type PerksResponse, type RarityTier } from '@tw/shared';
import { and, desc, eq, gt, inArray, isNull, lt, sql } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { forgetWeekBoard, recordsOf, weekBoard, type Board } from './board.ts';
import { timeZoneOf } from './challenge.ts';
import { catchingZonesOf } from './routes/zones.ts';

/**
 * Record perks (2026-12-14, the user picked the mild versions: "i like the spicy ones but they cant
 * be that intense", then "you should get different boosts from the different records"). Each record
 * on the Last 7 days board gives its holder one perk (PERK_OF in @tw/shared):
 * - Top XP, Tip jar: +1 XP whenever a friend catches a plane, up to 20 a day. They lose nothing.
 * - Rarest, Call-out: once a day, dare one friend to catch a plane as rare as your rarest within 24 h.
 *   They do: +40 to them. They don't: +15 to you.
 * - Catches, Borrow a sky: once a day, catch one plane inside a friend's zone. They get +5 as a
 *   landing fee and can still catch it themselves.
 * - Types, Wobble: once a day, give one friend's next catch game a cosmetic twist (never harder).
 *   Winning it anyway pays them +10.
 * Call-outs and wobbles can't go to the same friend two days running. Friends are pilots who played
 * this week (they're on the board), so nobody comes back to a pile of wobbles.
 */

/** A wobble started this long ago still counts when its game ends in a catch. */
const WOBBLE_GAME_MS = 15 * 60_000;

/** A pilot's local today and yesterday ("YYYY-MM-DD"). */
async function localDays(db: Db, pilotId: string) {
  const tz = await timeZoneOf(db, pilotId);
  const [r] = await db.execute<{ today: string; yesterday: string }>(
    sql`select to_char((now() at time zone ${tz})::date, 'YYYY-MM-DD') as today,
               to_char((now() at time zone ${tz})::date - 1, 'YYYY-MM-DD') as yesterday`,
  );
  return { tz, today: r!.today, yesterday: r!.yesterday };
}

/** Pay perk XP: a ledger row (counts on the boards) and the pilot's total. */
async function pay(db: Db, userId: string, xp: number, reason: 'tip' | 'shrug' | 'landing_fee' | 'callout_won' | 'callout_held', fromUserId: string) {
  await db.insert(bonusXp).values({ userId, xp, reason, fromUserId });
  await db.update(users).set({ xp: sql`${users.xp} + ${xp}` }).where(eq(users.id, userId));
}

/** Tip XP a pilot has had today, in their own day. */
async function tipsToday(db: Db, pilotId: string, tz: string) {
  const [r] = await db
    .select({ xp: sql<number>`coalesce(sum(${bonusXp.xp}), 0)`.mapWith(Number) })
    .from(bonusXp)
    .where(and(eq(bonusXp.userId, pilotId), eq(bonusXp.reason, 'tip'), sql`(${bonusXp.createdAt} at time zone ${tz})::date = (now() at time zone ${tz})::date`));
  return r?.xp ?? 0;
}

const nameOf = async (db: Db, id: string) => (await db.select({ n: users.displayName }).from(users).where(eq(users.id, id)))[0]?.n ?? 'A pilot';

/** After a catch by `catcherId`: the Top XP holder (unless it's them) gets a tip, up to the daily cap. */
export async function payTips(db: Db, catcherId: string): Promise<string[]> {
  forgetWeekBoard();
  const board = await weekBoard(db);
  const holders = [board.holders.biggest].filter((h): h is string => h != null && h !== catcherId);
  const tipped: string[] = [];
  for (const h of holders) {
    const { tz } = await localDays(db, h);
    if ((await tipsToday(db, h, tz)) + PERKS.tipXp > PERKS.tipCap) continue;
    await pay(db, h, PERKS.tipXp, 'tip', catcherId);
    tipped.push(board.pilots.get(h)?.displayName ?? 'A pilot');
  }
  if (tipped.length) forgetWeekBoard();
  return tipped;
}

/** After a catch: if its game was wobbled, the pilot shrugged it off, and gets paid for it. */
export async function settleWobble(db: Db, pilotId: string): Promise<{ xp: number; by: string } | undefined> {
  const [w] = await db
    .update(perkUses)
    .set({ shrugged: true })
    .where(
      and(
        eq(perkUses.friendId, pilotId),
        eq(perkUses.perk, 'wobble'),
        eq(perkUses.shrugged, false),
        gt(perkUses.usedAt, new Date(Date.now() - WOBBLE_GAME_MS)),
        // Only the newest started one (a pilot plays one game at a time).
        sql`${perkUses.usedAt} = (select max(p2.used_at) from perk_uses p2 where p2.friend_id = ${pilotId} and p2.perk = 'wobble')`,
      ),
    )
    .returning({ by: perkUses.userId });
  if (!w) return undefined;
  await pay(db, pilotId, PERKS.shrugXp, 'shrug', w.by);
  return { xp: PERKS.shrugXp, by: await nameOf(db, w.by) };
}

const tierRank = (t: string | null) => RARITY_TIERS.indexOf((t ?? 'legendary') as RarityTier);

/** After a catch of `tier`: any open call-out on the pilot it matches pays them (the first is returned). */
export async function settleCallouts(db: Db, pilotId: string, tier: RarityTier): Promise<{ xp: number; by: string } | undefined> {
  const matched = RARITY_TIERS.filter((t) => tierRank(t) <= tierRank(tier));
  const won = await db
    .update(perkUses)
    .set({ usedAt: new Date(), shrugged: true })
    .where(
      and(
        eq(perkUses.friendId, pilotId),
        eq(perkUses.perk, 'callout'),
        isNull(perkUses.usedAt),
        gt(perkUses.createdAt, new Date(Date.now() - PERKS.calloutHours * 3_600_000)),
        inArray(perkUses.detail, matched),
      ),
    )
    .returning({ by: perkUses.userId });
  for (const w of won) await pay(db, pilotId, PERKS.calloutWin, 'callout_won', w.by);
  return won[0] ? { xp: PERKS.calloutWin, by: await nameOf(db, won[0].by) } : undefined;
}

/** Call-outs nobody matched in time: the holder keeps them, and gets paid. Safe to call often. */
export async function expireCallouts(db: Db) {
  const kept = await db
    .update(perkUses)
    .set({ usedAt: new Date(), shrugged: false })
    .where(and(eq(perkUses.perk, 'callout'), isNull(perkUses.usedAt), lt(perkUses.createdAt, new Date(Date.now() - PERKS.calloutHours * 3_600_000))))
    .returning({ holder: perkUses.userId, friend: perkUses.friendId });
  for (const k of kept) await pay(db, k.holder, PERKS.calloutHold, 'callout_held', k.friend);
}

/**
 * The switch to one perk per record (2026-12-14, the user: "reset everyone's boosts", fresh start,
 * XP kept): every wobble, borrow and call-out used or waiting is cleared once, on the first start of
 * this version, so everyone can use their new record's perk straight away.
 */
export async function resetPerksOnce(db: Db) {
  const first = await db.insert(counters).values({ key: 'perks:reset:per-record', value: 1 }).onConflictDoNothing().returning({ key: counters.key });
  if (first.length) await db.delete(perkUses);
}

type ZoneRow = Awaited<ReturnType<typeof catchingZonesOf>>[number];
export interface FriendZone {
  zone: ZoneRow;
  friendId: string;
  friendName: string;
}

/** Friends' catching zones a Catches holder could borrow right now (none if they can't today). */
async function borrowableZones(db: Db, redis: Redis, pilotId: string, board: Board): Promise<FriendZone[]> {
  if (board.holders.mostCatches !== pilotId) return [];
  const { today } = await localDays(db, pilotId);
  const [used] = await db
    .select({ day: perkUses.day })
    .from(perkUses)
    .where(and(eq(perkUses.userId, pilotId), eq(perkUses.perk, 'borrow'), eq(perkUses.day, today)));
  if (used) return [];
  const out: FriendZone[] = [];
  for (const [id, p] of board.pilots) {
    if (id === pilotId) continue;
    for (const zone of await catchingZonesOf(db, redis, id)) out.push({ zone, friendId: id, friendName: p.displayName });
  }
  return out;
}

/** The map asks every few seconds: keep each pilot's borrowable zones for a short while. */
const zoneCache = new Map<string, { at: number; zones: Promise<FriendZone[]> }>();
export async function friendZonesFor(db: Db, redis: Redis, pilotId: string): Promise<FriendZone[]> {
  const hit = zoneCache.get(pilotId);
  if (hit && Date.now() - hit.at < 20_000) return hit.zones;
  const zones = weekBoard(db).then((b) => borrowableZones(db, redis, pilotId, b));
  zoneCache.set(pilotId, { at: Date.now(), zones });
  zones.catch(() => zoneCache.delete(pilotId));
  return zones;
}

/** The best friend's zone for a plane, ready for its rarity (null if none). */
export function bestFriendZone(zones: FriendZone[], plane: { lat: number; lon: number; altitudeFt: number }, tier: RarityTier, slackKm = 0) {
  const now = Date.now();
  const factorOf = (z: ZoneRow) => planeZoneFactor(z.fairness as FairnessReport, plane.altitudeFt);
  return (
    zones
      .filter((f) => insideZone(f.zone, plane.lat, plane.lon, slackKm) && zoneReadyAt(f.zone.activeAt, tier) <= now)
      .map((f) => ({ ...f, factor: factorOf(f.zone) }))
      .sort((a, b) => b.factor - a.factor)[0] ?? null
  );
}

/**
 * Use today's borrow for a catch in `friendId`'s sky. False if it was already used (two catches at
 * once). The friend's landing fee is paid by `payLandingFee` once the catch is saved.
 */
export async function claimBorrow(db: Db, pilotId: string, friendId: string) {
  const { today } = await localDays(db, pilotId);
  const rows = await db.insert(perkUses).values({ userId: pilotId, perk: 'borrow', day: today, friendId }).onConflictDoNothing().returning({ day: perkUses.day });
  zoneCache.delete(pilotId);
  return rows.length > 0;
}
export const payLandingFee = (db: Db, pilotId: string, friendId: string) => pay(db, friendId, PERKS.landingFee, 'landing_fee', pilotId);

const pilotId = z.string().uuid();

export const perkRoutes: FastifyPluginAsync<{ db: Db; redis: Redis }> = async (app, { db }) => {
  app.get<{ Params: { id: string } }>('/pilots/:id/perks', async (req, reply): Promise<PerksResponse | void> => {
    const id = pilotId.safeParse(req.params.id);
    if (!id.success) return reply.code(400).send({ error: 'Invalid pilot id' });
    const me = id.data;
    await expireCallouts(db);
    const board = await weekBoard(db);
    const { tz, today, yesterday } = await localDays(db, me);
    const [mine, waiting, callouts, news, tips] = await Promise.all([
      db.select().from(perkUses).where(and(eq(perkUses.userId, me), sql`${perkUses.day} in (${today}, ${yesterday})`)),
      db
        .select({ by: users.displayName })
        .from(perkUses)
        .leftJoin(users, eq(users.id, perkUses.userId))
        .where(and(eq(perkUses.friendId, me), eq(perkUses.perk, 'wobble'), isNull(perkUses.usedAt)))
        .orderBy(perkUses.createdAt),
      db
        .select({ by: users.displayName, tier: perkUses.detail, at: perkUses.createdAt })
        .from(perkUses)
        .leftJoin(users, eq(users.id, perkUses.userId))
        .where(and(eq(perkUses.friendId, me), eq(perkUses.perk, 'callout'), isNull(perkUses.usedAt)))
        .orderBy(perkUses.createdAt),
      db
        .select({ reason: bonusXp.reason, xp: bonusXp.xp, at: bonusXp.createdAt, from: users.displayName })
        .from(bonusXp)
        .leftJoin(users, eq(users.id, bonusXp.fromUserId))
        .where(and(eq(bonusXp.userId, me), sql`${bonusXp.reason} <> 'tip'`, gt(bonusXp.createdAt, sql`now() - interval '7 days'`)))
        .orderBy(desc(bonusXp.createdAt))
        .limit(8),
      tipsToday(db, me, tz),
    ]);
    const nameFor = (uid: string) => board.pilots.get(uid)?.displayName ?? 'a pilot';
    const todayUse = (perk: string) => mine.find((m) => m.perk === perk && m.day === today);
    const yesterdayOn = (perk: string) => mine.find((m) => m.perk === perk && m.day === yesterday)?.friendId;
    const wobble = todayUse('wobble');
    const callout = todayUse('callout');
    const borrow = todayUse('borrow');
    const records = recordsOf(board, me);
    const rarestTier = board.response.records.rarest?.detail;
    const feedText: Record<string, (from: string) => string> = {
      shrug: (f) => `Shrugged off ${f}'s wobble`,
      landing_fee: (f) => `${f} landed in your sky`,
      callout_won: (f) => `Matched ${f}'s call-out`,
      callout_held: (f) => `${f} didn't match your call-out`,
    };
    return {
      records,
      tipsToday: tips,
      wobbledToday: wobble ? nameFor(wobble.friendId) : null,
      calloutToday: callout ? nameFor(callout.friendId) : null,
      calloutTier: records.includes('rarest') && rarestTier && (RARITY_TIERS as readonly string[]).includes(rarestTier) ? (rarestTier as RarityTier) : null,
      friends: [...board.pilots]
        .filter(([uid]) => uid !== me)
        .map(([uid, p]) => ({
          key: p.key,
          displayName: p.displayName,
          blocked: {
            ...(yesterdayOn('wobble') === uid ? { wobble: 'Wobbled yesterday' } : {}),
            ...(yesterdayOn('callout') === uid ? { callout: 'Called out yesterday' } : {}),
          },
        })),
      borrowedToday: borrow ? nameFor(borrow.friendId) : null,
      wobblesWaiting: waiting.map((w) => w.by ?? 'A pilot'),
      calledOut: callouts.map((c) => ({ by: c.by ?? 'A pilot', tier: (c.tier ?? 'legendary') as RarityTier, endsAt: new Date(c.at.getTime() + PERKS.calloutHours * 3_600_000).toISOString() })),
      feed: news.map((n) => ({ text: (feedText[n.reason] ?? (() => 'Record perk'))(n.from ?? 'a pilot'), xp: n.xp, at: n.at.toISOString() })),
    };
  });

  /**
   * Use a once-a-day perk on a friend: the record it needs, a friend who played this week, not the
   * same friend two days running.
   */
  async function useOnFriend(me: string, friendKey: string, perk: 'wobble' | 'callout') {
    const board = await weekBoard(db);
    const need = perk === 'wobble' ? 'mostTypes' : 'rarest';
    if (board.holders[need] !== me) {
      return { code: 403, error: `${PERK_NAME[perk]} comes with the ${need === 'rarest' ? 'Rarest' : 'Types'} record on the Last 7 days board.` };
    }
    const friend = [...board.pilots].find(([uid, p]) => p.key === friendKey && uid !== me);
    if (!friend) return { code: 404, error: 'They haven’t played this week.' };
    const { today, yesterday } = await localDays(db, me);
    const [last] = await db
      .select({ friendId: perkUses.friendId })
      .from(perkUses)
      .where(and(eq(perkUses.userId, me), eq(perkUses.perk, perk), eq(perkUses.day, yesterday)));
    if (last?.friendId === friend[0]) return { code: 409, error: `You picked ${friend[1].displayName} yesterday. Pick someone else today.` };
    const detail = perk === 'callout' ? (board.response.records.rarest?.detail ?? null) : null;
    const rows = await db.insert(perkUses).values({ userId: me, perk, day: today, friendId: friend[0], detail }).onConflictDoNothing().returning({ day: perkUses.day });
    if (rows.length === 0) return { code: 409, error: `You’ve used your ${PERK_NAME[perk].toLowerCase()} today.` };
    return { code: 200, friend: friend[1].displayName };
  }

  /** Call out a friend (the Rarest holder, once a day). */
  app.post('/perks/callout', async (req, reply) => {
    const body = z.object({ pilotId, friendKey: z.string().regex(/^[0-9a-f]{12}$/) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid request' });
    const r = await useOnFriend(body.data.pilotId, body.data.friendKey, 'callout');
    return r.code === 200 ? { ok: true, friend: r.friend } : reply.code(r.code).send({ error: r.error });
  });

  /** Wobble a friend's next catch game (the Types holder, once a day). */
  app.post('/perks/wobble', async (req, reply) => {
    const body = z.object({ pilotId, friendKey: z.string().regex(/^[0-9a-f]{12}$/) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid request' });
    const r = await useOnFriend(body.data.pilotId, body.data.friendKey, 'wobble');
    return r.code === 200 ? { ok: true, friend: r.friend } : reply.code(r.code).send({ error: r.error });
  });

  /**
   * A catch game is starting: if someone wobbled you, it's used now (the oldest first). Returns who
   * sent it, for the game's twist, or null.
   */
  app.post('/perks/wobble/start', async (req, reply) => {
    const body = z.object({ pilotId }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid request' });
    const me = body.data.pilotId;
    const [w] = await db
      .update(perkUses)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(perkUses.friendId, me),
          eq(perkUses.perk, 'wobble'),
          isNull(perkUses.usedAt),
          sql`(${perkUses.userId}, ${perkUses.day}) = (select p2.user_id, p2.day from perk_uses p2 where p2.friend_id = ${me} and p2.perk = 'wobble' and p2.used_at is null order by p2.created_at limit 1)`,
        ),
      )
      .returning({ by: perkUses.userId });
    return { by: w ? await nameOf(db, w.by) : null };
  });
};
