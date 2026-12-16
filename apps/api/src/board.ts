import { createHash } from 'node:crypto';
import { airlines, bonusXp, catches, challengeCompletions, users, type Db } from '@tw/db';
import {
  aircraftTypeName,
  RARITY_TIERS,
  rankFor,
  type LeaderboardEntry,
  type LeaderboardPeriod,
  type LeaderboardResponse,
  type RarityTier,
  type RecordKey,
  type TieBreak,
} from '@tw/shared';
import { and, asc, count, countDistinct, desc, eq, gt, inArray, max, sql } from 'drizzle-orm';
import { config } from './config.ts';
import { streakLeader } from './streaks.ts';

/**
 * A pilot's public key on the leaderboard: a short hash of their id, like chat's author keys and
 * the Airports board's keys. Pilot ids work like passwords, so they never leave the server for
 * anyone but their owner.
 */
export const pilotKey = (uid: string) => createHash('sha256').update(`pilot:${uid}`).digest('hex').slice(0, 12);

export interface Board {
  response: LeaderboardResponse;
  /** Who holds each record (pilot ids, server only). */
  holders: Record<RecordKey, string | null>;
  /** Everyone on the board (pilot id → key and name). */
  pilots: Map<string, { key: string; displayName: string }>;
}

/** The leaderboard for a period, with record holders. `me` marks your own rows. */
export async function computeBoard(db: Db, period: LeaderboardPeriod, me?: string): Promise<Board> {
  // Today (added 2026-12-13, the user: "add a daily leaderboard"): since midnight in the region's
  // time zone, so everyone on the board shares the same day.
  const start =
    period === 'day'
      ? sql`(date_trunc('day', now() at time zone ${config.REGION_TZ}) at time zone ${config.REGION_TZ})`
      : period === 'week'
        ? sql`now() - interval '7 days'`
        : null;
  const since = start ? gt(catches.caughtAt, start) : undefined;
  // A period's XP is its catches plus the daily-challenge bonuses finished in it, plus record-perk
  // XP (tips, shrug-offs, landing fees) earned in it.
  const bonus = sql`coalesce((select sum(${challengeCompletions.xp}) from ${challengeCompletions} where ${challengeCompletions.userId} = ${users.id}${
    start ? sql` and ${challengeCompletions.completedAt} > ${start}` : sql``
  }), 0) + coalesce((select sum(${bonusXp.xp}) from ${bonusXp} where ${bonusXp.userId} = ${users.id}${start ? sql` and ${bonusXp.createdAt} > ${start}` : sql``}), 0)`;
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
        airlines: countDistinct(catches.airlineIcao),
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
      mine: r.pilotId === me,
      displayName: r.displayName ?? 'Unnamed pilot',
      xp: r.xp ?? 0,
      catches: r.catches,
      bestTier: (r.bestTier as RarityTier | null) ?? null,
      avatar: r.avatar,
      level: rankFor(r.totalXp).level,
      types: r.types,
      airlines: r.airlines,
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
  // Most different airlines (2026-12-16, the user: "i should get something for most amoutn of airlines").
  const mostAirlines = holder((e) => e.airlines);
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

  // Streaks (2026-12-16): whoever tops the most games on the Game streaks board, all time, so the
  // same whatever the period (they needn't be on this period's board).
  const streaks = await streakLeader(db);
  const streakNames = streaks
    ? new Map((await db.select({ id: users.id, n: users.displayName }).from(users).where(inArray(users.id, [streaks.userId, ...streaks.level]))).map((u) => [u.id, u.n ?? 'Unnamed pilot']))
    : new Map<string, string>();
  const mostStreaks = streaks
    ? {
        key: pilotKey(streaks.userId),
        mine: streaks.userId === me,
        displayName: streakNames.get(streaks.userId) ?? 'Unnamed pilot',
        value: `${streaks.games} ${streaks.games === 1 ? 'game' : 'games'}`,
        detail: '',
        tie: streaks.level.length ? { with: streaks.level.map((uid) => ({ displayName: streakNames.get(uid) ?? 'Unnamed pilot', mine: uid === me })), by: 'first' as const } : null,
      }
    : null;

  const you = all.find((e) => e.mine) ?? null;
  const aboveRow = you && you.rank > 1 ? all[you.rank - 2]! : null;
  const idFor = (h: ReturnType<typeof holder>) => (h ? idOf.get(h.win.key)! : null);

  return {
    response: {
      period,
      entries: all.slice(0, 25),
      you,
      above: aboveRow ? { displayName: aboveRow.displayName, gap: aboveRow.xp - you!.xp + 1, tie: aboveRow.xp === you!.xp ? splitBy(aboveRow, you!) : null } : null,
      records: {
        rarest: record(rarest, (e) => `${e.best!.airlineName ?? ''} ${e.best!.typeName}`.trim(), (e) => e.best!.tier),
        mostCatches: record(mostCatches, (e) => `${e.catches} catches`),
        mostTypes: record(mostTypes, (e) => `${e.types} types`),
        mostAirlines: record(mostAirlines, (e) => `${e.airlines} airlines`),
        biggest: bigCatch ? record(biggest, () => `+${bigCatch.xp} XP`, () => `${bigCatch.airline ?? ''} ${aircraftTypeName(bigCatch.typeCode)}`.trim()) : null,
        mostStreaks,
      },
    },
    holders: {
      rarest: idFor(rarest),
      mostCatches: idFor(mostCatches),
      mostTypes: idFor(mostTypes),
      biggest: bigCatch ? idFor(biggest) : null,
      mostAirlines: idFor(mostAirlines),
      mostStreaks: streaks?.userId ?? null,
    },
    pilots: new Map(all.map((e) => [idOf.get(e.key)!, { key: e.key, displayName: e.displayName }])),
  };
}

/**
 * The Last 7 days board, for record perks (who holds what, who played this week). Cached briefly:
 * the map asks on every refresh. A catch clears it (`forgetWeekBoard`).
 */
let cached: { at: number; board: Promise<Board> } | null = null;
export function weekBoard(db: Db): Promise<Board> {
  if (!cached || Date.now() - cached.at > 20_000) {
    const board = computeBoard(db, 'week');
    cached = { at: Date.now(), board };
    board.catch(() => (cached = null));
  }
  return cached.board;
}
export const forgetWeekBoard = () => {
  cached = null;
};

/** The records a pilot holds on the Last 7 days board. */
export const recordsOf = (b: Board, pilotId: string) => (Object.keys(b.holders) as RecordKey[]).filter((k) => b.holders[k] === pilotId);
