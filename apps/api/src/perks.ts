import { airlines, bonusXp, counters, perkUses, users, type Db } from '@tw/db';
import { PERK_NAME, PERKS, RARITY_TIERS, tipFor, type GroundedResponse, type PerkLogKind, type PerkLogResponse, type PerkNewsResponse, type PerksResponse, type RarityTier } from '@tw/shared';
import { and, eq, gt, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { forgetWeekBoard, recordsOf, weekBoard } from './board.ts';
import { timeZoneOf } from './challenge.ts';

/**
 * Record perks (2026-12-14: the user picked the mild versions, "i like the spicy ones but they cant
 * be that intense", then "you should get different boosts from the different records", then "a little
 * bit more spicy", the Medium set, then 5 wobbles a day, higher call-out stakes, and Snipe in place of
 * Borrow a sky: "the catch one isnt good cause it lets you see your friends zones"). Each record on the
 * Last 7 days board gives its holder one perk (PERK_OF in @tw/shared; the numbers are PERKS):
 * - Top XP, Tip jar: 5% of every friend's catch XP (at least 1), up to 50 a day. They keep all theirs.
 * - Rarest, Call-out: once a day, dare one friend to catch a plane as rare as your rarest within 24 h.
 *   They do: +100 to them. They don't: they lose 50 and you get +50.
 * - Catches, Snipe: 5 a day; each takes half the XP of a friend's next catch (within 24 h). They
 *   aren't told until that catch.
 * - Types, Wobble: 5 a day; each makes a friend's next catch game run 30% faster. Winning it anyway
 *   pays them +15; losing it (the plane gets away, or they walk away) moves 15 from them to you.
 * Call-outs can't go to the same friend two days running. Friends are pilots who played this week
 * (they're on the board), so nobody comes back to a pile of wobbles.
 */

/**
 * perk_uses keeps one row per pilot, perk and local day, so perks used several times a day take one
 * name per use: 'wobble', 'wobble2' ... 'wobble5'.
 */
const slots = (perk: string, n: number) => Array.from({ length: n }, (_, i) => (i ? `${perk}${i + 1}` : perk));
const WOBBLES = slots('wobble', PERKS.wobblesPerDay);
const SNIPES = slots('snipe', PERKS.snipesPerDay);
const PRESSURES = slots('pressure', PERKS.pressuresPerDay);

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

/** Pay (or, negative, take) perk XP: a ledger row (counts on the boards) and the pilot's total, never below 0. */
type PayReason = 'tip' | 'shrug' | 'wobble_won' | 'wobble_lost' | 'callout_won' | 'callout_held' | 'callout_lost' | 'snipe' | 'sniped';
async function pay(db: Db, userId: string, xp: number, reason: PayReason, fromUserId: string) {
  await db.insert(bonusXp).values({ userId, xp, reason, fromUserId });
  await db.update(users).set({ xp: sql`greatest(${users.xp} + ${xp}, 0)` }).where(eq(users.id, userId));
}

/** Tip XP a pilot has had today, in their own day. */
async function tipsToday(db: Db, pilotId: string, tz: string) {
  const [r] = await db
    .select({ xp: sql<number>`coalesce(sum(${bonusXp.xp}), 0)`.mapWith(Number) })
    .from(bonusXp)
    .where(and(eq(bonusXp.userId, pilotId), eq(bonusXp.reason, 'tip'), sql`(${bonusXp.createdAt} at time zone ${tz})::date = (now() at time zone ${tz})::date`));
  return r?.xp ?? 0;
}

/**
 * Ground stop (Airlines record, 2026-12-16): the stop on this pilot catching this airline right now,
 * if there is one (who set it and when it ends).
 */
export async function groundStopOn(db: Db, pilotId: string, airline: string): Promise<{ by: string; until: Date; airlineName: string } | undefined> {
  const [g] = await db
    .select({ by: users.displayName, at: perkUses.createdAt, name: airlines.name })
    .from(perkUses)
    .leftJoin(users, eq(users.id, perkUses.userId))
    .leftJoin(airlines, eq(airlines.icao, perkUses.detail))
    .where(and(eq(perkUses.friendId, pilotId), eq(perkUses.perk, 'ground'), eq(perkUses.detail, airline), sql`${perkUses.createdAt} > now() - make_interval(hours => ${PERKS.groundHours})`))
    .orderBy(sql`${perkUses.createdAt} desc`)
    .limit(1);
  return g ? { by: g.by ?? 'A pilot', until: new Date(g.at.getTime() + PERKS.groundHours * 3_600_000), airlineName: g.name ?? airline } : undefined;
}

const nameOf = async (db: Db, id: string) => (await db.select({ n: users.displayName }).from(users).where(eq(users.id, id)))[0]?.n ?? 'A pilot';

/**
 * After a catch worth `xp` by `catcherId`: the Top XP holder (unless it's them) gets 5% of it as a
 * tip, up to the daily cap. The catcher keeps all of theirs.
 */
export async function payTip(db: Db, catcherId: string, xp: number): Promise<{ to: string; xp: number } | undefined> {
  forgetWeekBoard();
  const board = await weekBoard(db);
  const h = board.holders.biggest;
  if (h == null || h === catcherId) return undefined;
  const { tz } = await localDays(db, h);
  const tip = Math.min(tipFor(xp), PERKS.tipCap - (await tipsToday(db, h, tz)));
  if (tip <= 0) return undefined;
  await pay(db, h, tip, 'tip', catcherId);
  forgetWeekBoard();
  return { to: board.pilots.get(h)?.displayName ?? 'A pilot', xp: tip };
}

/** After a catch: if its game was wobbled, the pilot shrugged it off, and gets paid for it. */
export async function settleWobble(db: Db, pilotId: string): Promise<{ xp: number; by: string } | undefined> {
  const [w] = await db
    .update(perkUses)
    .set({ shrugged: true })
    .where(
      and(
        eq(perkUses.friendId, pilotId),
        inArray(perkUses.perk, WOBBLES),
        eq(perkUses.shrugged, false),
        isNull(perkUses.detail),
        gt(perkUses.usedAt, new Date(Date.now() - WOBBLE_GAME_MS)),
        // Only the newest started one (a pilot plays one game at a time).
        sql`${perkUses.usedAt} = (select max(p2.used_at) from perk_uses p2 where p2.friend_id = ${pilotId} and p2.perk like 'wobble%')`,
      ),
    )
    .returning({ by: perkUses.userId });
  if (!w) return undefined;
  await pay(db, pilotId, PERKS.shrugXp, 'shrug', w.by);
  return { xp: PERKS.shrugXp, by: await nameOf(db, w.by) };
}

/** A wobbled game the pilot lost: they pay the wobbler. Marked with detail 'lost' so it settles once. */
async function payLostWobbles(db: Db, lost: { by: string; friend: string }[]) {
  for (const l of lost) {
    await pay(db, l.friend, -PERKS.wobbleLoss, 'wobble_lost', l.by);
    await pay(db, l.by, PERKS.wobbleLoss, 'wobble_won', l.friend);
  }
  if (lost.length) forgetWeekBoard();
}

/** The pilot's wobbled game just ended without a catch (the plane got away, or they closed it). */
export async function loseWobble(db: Db, pilotId: string): Promise<{ xp: number; by: string } | undefined> {
  const lost = await db
    .update(perkUses)
    .set({ detail: 'lost' })
    .where(
      and(
        eq(perkUses.friendId, pilotId),
        inArray(perkUses.perk, WOBBLES),
        eq(perkUses.shrugged, false),
        isNull(perkUses.detail),
        gt(perkUses.usedAt, new Date(Date.now() - WOBBLE_GAME_MS)),
        sql`${perkUses.usedAt} = (select max(p2.used_at) from perk_uses p2 where p2.friend_id = ${pilotId} and p2.perk like 'wobble%')`,
      ),
    )
    .returning({ by: perkUses.userId, friend: perkUses.friendId });
  await payLostWobbles(db, lost);
  return lost[0] ? { xp: PERKS.wobbleLoss, by: await nameOf(db, lost[0].by) } : undefined;
}

/**
 * Wobbled games that started over 15 minutes ago and never ended in a catch (the app was closed
 * mid-game): lost. Safe to call often.
 */
export async function expireWobbles(db: Db) {
  const lost = await db
    .update(perkUses)
    .set({ detail: 'lost' })
    .where(and(inArray(perkUses.perk, WOBBLES), eq(perkUses.shrugged, false), isNull(perkUses.detail), lt(perkUses.usedAt, new Date(Date.now() - WOBBLE_GAME_MS))))
    .returning({ by: perkUses.userId, friend: perkUses.friendId });
  await payLostWobbles(db, lost);
}

/**
 * After a catch worth `xp`: the oldest open snipe on the pilot (from the last 24 h) takes half of it
 * for the sniper. The pilot finds out now, on the catch card.
 */
export async function settleSnipe(db: Db, pilotId: string, xp: number): Promise<{ xp: number; by: string } | undefined> {
  const [s] = await db
    .update(perkUses)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(perkUses.friendId, pilotId),
        inArray(perkUses.perk, SNIPES),
        isNull(perkUses.usedAt),
        sql`(${perkUses.userId}, ${perkUses.perk}, ${perkUses.day}) = (select p2.user_id, p2.perk, p2.day from perk_uses p2 where p2.friend_id = ${pilotId} and p2.perk like 'snipe%' and p2.used_at is null and p2.created_at > now() - make_interval(hours => ${PERKS.snipeHours}) order by p2.created_at limit 1)`,
      ),
    )
    .returning({ by: perkUses.userId });
  if (!s) return undefined;
  const take = Math.round(xp * PERKS.snipeShare);
  if (take > 0) {
    await pay(db, pilotId, -take, 'sniped', s.by);
    await pay(db, s.by, take, 'snipe', pilotId);
    forgetWeekBoard();
  }
  return { xp: take, by: await nameOf(db, s.by) };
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

/** Call-outs nobody matched in time: the holder gets paid and the friend loses a little. Safe to call often. */
export async function expireCallouts(db: Db) {
  const kept = await db
    .update(perkUses)
    .set({ usedAt: new Date(), shrugged: false })
    .where(and(eq(perkUses.perk, 'callout'), isNull(perkUses.usedAt), lt(perkUses.createdAt, new Date(Date.now() - PERKS.calloutHours * 3_600_000))))
    .returning({ holder: perkUses.userId, friend: perkUses.friendId });
  for (const k of kept) {
    await pay(db, k.holder, PERKS.calloutHold, 'callout_held', k.friend);
    await pay(db, k.friend, -PERKS.calloutLoss, 'callout_lost', k.holder);
  }
  if (kept.length) forgetWeekBoard();
}

/**
 * The switch to one perk per record (2026-12-14, the user: "reset everyone's boosts", fresh start,
 * XP kept): every wobble, borrow and call-out used or waiting was cleared once, on the first start of
 * this version, so everyone can use their new record's perk straight away.
 */
export async function resetPerksOnce(db: Db) {
  const first = await db.insert(counters).values({ key: 'perks:reset:per-record', value: 1 }).onConflictDoNothing().returning({ key: counters.key });
  if (first.length) await db.delete(perkUses);
}

/**
 * Losing a wobbled game started costing XP on 2026-12-14. Wobbled games lost before that are marked
 * once (detail 'before-stakes') so expireWobbles doesn't charge for them.
 */
export async function markOldWobblesOnce(db: Db) {
  const first = await db.insert(counters).values({ key: 'perks:wobble-stakes', value: 1 }).onConflictDoNothing().returning({ key: counters.key });
  if (first.length) {
    await db
      .update(perkUses)
      .set({ detail: 'before-stakes' })
      .where(and(inArray(perkUses.perk, WOBBLES), eq(perkUses.shrugged, false), isNull(perkUses.detail), sql`${perkUses.usedAt} is not null`));
  }
}

const pilotId = z.string().uuid();

export const perkRoutes: FastifyPluginAsync<{ db: Db }> = async (app, { db }) => {
  app.get<{ Params: { id: string } }>('/pilots/:id/perks', async (req, reply): Promise<PerksResponse | void> => {
    const id = pilotId.safeParse(req.params.id);
    if (!id.success) return reply.code(400).send({ error: 'Invalid pilot id' });
    const me = id.data;
    await expireCallouts(db);
    await expireWobbles(db);
    const board = await weekBoard(db);
    const { tz, today, yesterday } = await localDays(db, me);
    // Wobbles and snipes on you stay secret until your catch (the user: "dont tell the person when
    // theyre wobbled or sniped till they catch"), so neither is listed here.
    const [mine, callouts, tips] = await Promise.all([
      db.select().from(perkUses).where(and(eq(perkUses.userId, me), sql`${perkUses.day} in (${today}, ${yesterday})`)),
      db
        .select({ by: users.displayName, tier: perkUses.detail, at: perkUses.createdAt })
        .from(perkUses)
        .leftJoin(users, eq(users.id, perkUses.userId))
        .where(and(eq(perkUses.friendId, me), eq(perkUses.perk, 'callout'), isNull(perkUses.usedAt)))
        .orderBy(perkUses.createdAt),
      tipsToday(db, me, tz),
    ]);
    const nameFor = (uid: string) => board.pilots.get(uid)?.displayName ?? 'a pilot';
    const todayUse = (perk: string) => mine.find((m) => m.perk === perk && m.day === today);
    const yesterdayOn = (perk: string) => mine.find((m) => m.perk === perk && m.day === yesterday)?.friendId;
    const callout = todayUse('callout');
    const usedToday = (names: string[]) => mine.filter((m) => m.day === today && names.includes(m.perk)).map((m) => nameFor(m.friendId));
    const records = recordsOf(board, me);
    const rarestTier = board.response.records.rarest?.detail;
    const ground = todayUse('ground');
    // The airlines to ground: the ones flying around here most this week (only the holder needs them).
    const groundAirlines = records.includes('mostAirlines')
      ? (
          await db.execute<{ icao: string; name: string | null }>(sql`
            select s.airline_icao as icao, a.name from area_sightings s left join airlines a on a.icao = s.airline_icao
            where s.day >= to_char(now() - interval '7 days', 'YYYY-MM-DD')
            group by s.airline_icao, a.name order by count(*) desc limit 40`)
        ).map((r) => ({ icao: r.icao, name: r.name ?? r.icao }))
      : [];
    const groundName = ground?.detail ? ((await db.select({ n: airlines.name }).from(airlines).where(eq(airlines.icao, ground.detail)))[0]?.n ?? ground.detail) : null;
    return {
      records,
      tipsToday: tips,
      wobbledToday: usedToday(WOBBLES),
      snipedToday: usedToday(SNIPES),
      pressuredToday: usedToday(PRESSURES),
      calloutToday: callout ? nameFor(callout.friendId) : null,
      calloutTier: records.includes('rarest') && rarestTier && (RARITY_TIERS as readonly string[]).includes(rarestTier) ? (rarestTier as RarityTier) : null,
      friends: [...board.pilots]
        .filter(([uid]) => uid !== me)
        .map(([uid, p]) => ({
          key: p.key,
          displayName: p.displayName,
          blocked: yesterdayOn('callout') === uid ? { callout: 'Called out yesterday' } : {},
        })),
      groundToday: ground ? { friend: nameFor(ground.friendId), airline: groundName ?? '' } : null,
      groundAirlines,
      calledOut: callouts.map((c) => ({ by: c.by ?? 'A pilot', tier: (c.tier ?? 'legendary') as RarityTier, endsAt: new Date(c.at.getTime() + PERKS.calloutHours * 3_600_000).toISOString() })),
    };
  });

  /**
   * Perk events for the asker since `after`, for toasts (polled every few seconds). XP that came to
   * you or went from someone else's doing, and friends who beat your wobble or call-out. Not your own
   * catch's perks (shrug, call-out matched, sniped): the catch card already shows those.
   */
  const MINE = ['tip', 'snipe', 'callout_held', 'callout_lost', 'wobble_won', 'wobble_lost'];
  const ABOUT_ME = ['shrug', 'callout_won'];
  app.get<{ Params: { id: string }; Querystring: { after?: string } }>('/pilots/:id/perk-news', async (req, reply): Promise<PerkNewsResponse | void> => {
    const id = pilotId.safeParse(req.params.id);
    const after = z.coerce.number().int().min(0).optional().safeParse(req.query.after);
    if (!id.success || !after.success) return reply.code(400).send({ error: 'Invalid request' });
    const me = id.data;
    // An unmatched call-out or an abandoned wobbled game pays out on time, not at the next catch.
    await expireCallouts(db);
    await expireWobbles(db);
    const [top] = await db.select({ id: sql<number>`coalesce(max(${bonusXp.id}), 0)`.mapWith(Number) }).from(bonusXp);
    const latest = top?.id ?? 0;
    if (after.data == null) return { latest, items: [] };
    const rows = await db
      .select({ id: bonusXp.id, reason: bonusXp.reason, xp: bonusXp.xp, userId: bonusXp.userId, fromUserId: bonusXp.fromUserId })
      .from(bonusXp)
      .where(
        and(
          gt(bonusXp.id, after.data),
          or(and(eq(bonusXp.userId, me), inArray(bonusXp.reason, MINE)), and(eq(bonusXp.fromUserId, me), inArray(bonusXp.reason, ABOUT_ME))),
        ),
      )
      .orderBy(bonusXp.id)
      .limit(60);
    const others = [...new Set(rows.map((r) => (r.userId === me ? r.fromUserId : r.userId)).filter((u): u is string => !!u))];
    const names = new Map(others.length ? (await db.select({ id: users.id, n: users.displayName }).from(users).where(inArray(users.id, others))).map((u) => [u.id, u.n]) : []);
    return {
      latest: Math.max(latest, ...rows.map((r) => r.id)),
      items: rows.map((r) => ({
        id: r.id,
        kind: r.reason as PerkNewsResponse['items'][number]['kind'],
        who: names.get((r.userId === me ? r.fromUserId : r.userId) ?? '') ?? 'A pilot',
        xp: r.xp,
      })),
    };
  });

  /**
   * Your perk history, last 7 days, newest first (the Perks tab in Alerts): every perk XP to or from
   * you, friends who beat your wobble or matched your call-out, and the perks you used on friends.
   * Everything here has already happened in the open: a wobble or snipe on you is only in the ledger
   * once your catch has settled it.
   */
  const LOGGED = new Set<string>(['tip', 'snipe', 'sniped', 'wobble_won', 'wobble_lost', 'shrug', 'callout_won', 'callout_held', 'callout_lost', 'landing_fee']);
  const SENT: [prefix: string, kind: PerkLogKind][] = [
    ['wobble', 'sent_wobble'],
    ['snipe', 'sent_snipe'],
    ['callout', 'sent_callout'],
    ['ground', 'sent_ground'],
    ['pressure', 'sent_pressure'],
  ];
  app.get<{ Params: { id: string } }>('/pilots/:id/perk-log', async (req, reply): Promise<PerkLogResponse | void> => {
    const id = pilotId.safeParse(req.params.id);
    if (!id.success) return reply.code(400).send({ error: 'Invalid pilot id' });
    const me = id.data;
    await expireCallouts(db);
    await expireWobbles(db);
    const week = sql`now() - interval '7 days'`;
    const [ledger, sent] = await Promise.all([
      db
        .select({ id: bonusXp.id, reason: bonusXp.reason, xp: bonusXp.xp, userId: bonusXp.userId, fromUserId: bonusXp.fromUserId, at: bonusXp.createdAt })
        .from(bonusXp)
        .where(and(sql`${bonusXp.createdAt} > ${week}`, or(eq(bonusXp.userId, me), and(eq(bonusXp.fromUserId, me), inArray(bonusXp.reason, ABOUT_ME)))))
        .orderBy(sql`${bonusXp.createdAt} desc`)
        .limit(150),
      db
        .select({ perk: perkUses.perk, day: perkUses.day, friendId: perkUses.friendId, at: perkUses.createdAt })
        .from(perkUses)
        .where(and(eq(perkUses.userId, me), sql`${perkUses.createdAt} > ${week}`)),
    ]);
    const others = [...new Set([...ledger.map((r) => (r.userId === me ? r.fromUserId : r.userId)), ...sent.map((u) => u.friendId)].filter((u): u is string => !!u))];
    const names = new Map(others.length ? (await db.select({ id: users.id, n: users.displayName }).from(users).where(inArray(users.id, others))).map((u) => [u.id, u.n]) : []);
    const who = (uid: string | null) => names.get(uid ?? '') ?? 'A pilot';
    const items: PerkLogResponse['items'] = [];
    for (const r of ledger) {
      if (!LOGGED.has(r.reason)) continue;
      const mine = r.userId === me;
      items.push({ id: `x${r.id}`, at: r.at.toISOString(), kind: r.reason as PerkLogKind, who: who(mine ? r.fromUserId : r.userId), xp: r.xp, mine });
    }
    for (const u of sent) {
      const kind = SENT.find(([prefix]) => u.perk.startsWith(prefix))?.[1];
      if (kind) items.push({ id: `u${u.perk}:${u.day}`, at: u.at.toISOString(), kind, who: who(u.friendId), xp: 0, mine: true });
    }
    items.sort((a, b) => b.at.localeCompare(a.at));
    return { items: items.slice(0, 120) };
  });

  const RECORD_FOR = { callout: 'rarest', wobble: 'mostTypes', snipe: 'mostCatches', ground: 'mostAirlines', pressure: 'mostStreaks' } as const;
  const RECORD_LABEL = { rarest: 'Rarest', mostTypes: 'Types', mostCatches: 'Catches', mostAirlines: 'Airlines', mostStreaks: 'Streaks' } as const;
  const USES = { callout: ['callout'], wobble: WOBBLES, snipe: SNIPES, ground: ['ground'], pressure: PRESSURES } as const;

  /**
   * Use a perk on a friend: the record it needs, a friend who played this week, a free use today
   * (call-outs: one a day, never the same friend two days running; wobbles and snipes: five a day,
   * any friends, the same one more than once too).
   */
  async function useOnFriend(me: string, friendKey: string, perk: 'wobble' | 'callout' | 'snipe' | 'ground' | 'pressure', airline?: string) {
    const board = await weekBoard(db);
    const need = RECORD_FOR[perk];
    if (board.holders[need] !== me) {
      // Streaks is all time (the Game streaks board), the others the Last 7 days board.
      return { code: 403, error: `${PERK_NAME[perk]} comes with the ${RECORD_LABEL[need]} record${need === 'mostStreaks' ? '' : ' on the Last 7 days board'}.` };
    }
    const friend = [...board.pilots].find(([uid, p]) => p.key === friendKey && uid !== me);
    if (!friend) return { code: 404, error: 'They haven’t played this week.' };
    const { today, yesterday } = await localDays(db, me);
    if (perk === 'callout') {
      const [last] = await db
        .select({ friendId: perkUses.friendId })
        .from(perkUses)
        .where(and(eq(perkUses.userId, me), eq(perkUses.perk, perk), eq(perkUses.day, yesterday)));
      if (last?.friendId === friend[0]) return { code: 409, error: `You picked ${friend[1].displayName} yesterday. Pick someone else today.` };
    }
    if (perk === 'ground') {
      const [a] = airline ? await db.select({ icao: airlines.icao }).from(airlines).where(eq(airlines.icao, airline)) : [];
      if (!a) return { code: 400, error: 'Pick an airline.' };
    }
    const detail = perk === 'callout' ? (board.response.records.rarest?.detail ?? null) : perk === 'ground' ? airline! : null;
    for (const name of USES[perk]) {
      const rows = await db.insert(perkUses).values({ userId: me, perk: name, day: today, friendId: friend[0], detail }).onConflictDoNothing().returning({ day: perkUses.day });
      if (rows.length) return { code: 200, friend: friend[1].displayName };
    }
    return {
      code: 409,
      error: perk === 'callout' ? 'You’ve used your call-out today.' : perk === 'ground' ? 'You’ve used your ground stop today.' : `You’ve used all ${USES[perk].length} ${perk}s today.`,
    };
  }

  for (const perk of ['callout', 'wobble', 'snipe', 'pressure'] as const) {
    /** Call out, wobble, snipe or pressure a friend (each needs its record). */
    app.post(`/perks/${perk}`, async (req, reply) => {
      const body = z.object({ pilotId, friendKey: z.string().regex(/^[0-9a-f]{12}$/) }).safeParse(req.body);
      if (!body.success) return reply.code(400).send({ error: 'Invalid request' });
      const r = await useOnFriend(body.data.pilotId, body.data.friendKey, perk);
      return r.code === 200 ? { ok: true, friend: r.friend } : reply.code(r.code).send({ error: r.error });
    });
  }

  /** Ground stop a friend: one airline they can't catch for PERKS.groundHours (needs the Airlines record). */
  app.post('/perks/ground', async (req, reply) => {
    const body = z.object({ pilotId, friendKey: z.string().regex(/^[0-9a-f]{12}$/), airline: z.string().regex(/^[A-Z0-9]{2,4}$/) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid request' });
    const r = await useOnFriend(body.data.pilotId, body.data.friendKey, 'ground', body.data.airline);
    return r.code === 200 ? { ok: true, friend: r.friend } : reply.code(r.code).send({ error: r.error });
  });

  /** Ground stops on you right now, so those planes show "Ground stop" instead of Catch. */
  app.get<{ Params: { id: string } }>('/pilots/:id/grounded', async (req, reply): Promise<GroundedResponse | void> => {
    const id = pilotId.safeParse(req.params.id);
    if (!id.success) return reply.code(400).send({ error: 'Invalid pilot id' });
    const rows = await db
      .select({ airline: perkUses.detail, name: airlines.name, by: users.displayName, at: perkUses.createdAt })
      .from(perkUses)
      .leftJoin(users, eq(users.id, perkUses.userId))
      .leftJoin(airlines, eq(airlines.icao, perkUses.detail))
      .where(and(eq(perkUses.friendId, id.data), eq(perkUses.perk, 'ground'), sql`${perkUses.createdAt} > now() - make_interval(hours => ${PERKS.groundHours})`));
    return {
      items: rows
        .filter((r) => r.airline)
        .map((r) => ({ airline: r.airline!, airlineName: r.name ?? r.airline!, by: r.by ?? 'A pilot', until: new Date(r.at.getTime() + PERKS.groundHours * 3_600_000).toISOString() })),
    };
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
          inArray(perkUses.perk, WOBBLES),
          isNull(perkUses.usedAt),
          sql`(${perkUses.userId}, ${perkUses.perk}, ${perkUses.day}) = (select p2.user_id, p2.perk, p2.day from perk_uses p2 where p2.friend_id = ${me} and p2.perk like 'wobble%' and p2.used_at is null order by p2.created_at limit 1)`,
        ),
      )
      .returning({ by: perkUses.userId });
    return { by: w ? await nameOf(db, w.by) : null };
  });

  /**
   * Pressure (Streaks record, 2026-12-16): a catch game is starting, so the oldest pressure on you is
   * used on it now: one miss and the plane gets away. Returns who sent it, or null.
   */
  app.post('/perks/pressure/start', async (req, reply) => {
    const body = z.object({ pilotId }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid request' });
    const me = body.data.pilotId;
    const [p] = await db
      .update(perkUses)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(perkUses.friendId, me),
          inArray(perkUses.perk, PRESSURES),
          isNull(perkUses.usedAt),
          sql`(${perkUses.userId}, ${perkUses.perk}, ${perkUses.day}) = (select p2.user_id, p2.perk, p2.day from perk_uses p2 where p2.friend_id = ${me} and p2.perk like 'pressure%' and p2.used_at is null order by p2.created_at limit 1)`,
        ),
      )
      .returning({ by: perkUses.userId });
    return { by: p ? await nameOf(db, p.by) : null };
  });

  /** The wobbled game just ended without a catch: the pilot pays the wobbler. */
  app.post('/perks/wobble/lost', async (req, reply) => {
    const body = z.object({ pilotId }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid request' });
    return { lost: (await loseWobble(db, body.data.pilotId)) ?? null };
  });
};
