import { catchAttempts, type Db } from '@tw/db';
import { streakBonusPct, type GameKind } from '@tw/shared';
import { and, desc, eq, sql } from 'drizzle-orm';

/**
 * Best perfect streaks by catch game (2026-12-16, the user picked "Best streak" to replace Quickest
 * in the Logbook, asked for "a leaderboard on the leaderboard page for the games", then: "the streak
 * should be for perfect games"): the most catch games of one kind won with no misses in a row, from
 * catch_attempts (tracked games only). A loss or a miss in that game ends the run; other games in
 * between don't. One row per pilot and game, `userId` to limit it to one
 * pilot. `at`: when that streak was reached (its last win), so ties go to whoever got there first.
 */
export async function bestStreaks(db: Db, userId?: string): Promise<{ userId: string; game: string; best: number; at: string }[]> {
  const rows = await db.execute<{ user_id: string; game: string; best: string; at: Date | string }>(sql`
    with ordered as (
      select user_id, game, (won and misses = 0) as perfect, created_at,
             row_number() over (partition by user_id, game order by created_at, id)
           - row_number() over (partition by user_id, game, (won and misses = 0) order by created_at, id) as run
      from catch_attempts
      ${userId ? sql`where user_id = ${userId}` : sql``}
    ),
    runs as (
      select user_id, game, count(*) as n, max(created_at) as ended
      from ordered where perfect group by user_id, game, run
    )
    select distinct on (user_id, game) user_id, game, n as best, ended as at
    from runs order by user_id, game, n desc, ended asc`);
  return rows.map((r) => ({ userId: r.user_id, game: r.game, best: Number(r.best), at: new Date(r.at).toISOString() }));
}

/**
 * Each game's streak record holder: the best streak in that game, and of the pilots on it, whoever
 * got there first (the Game streaks board shows them in that order).
 */
export function gameTops(rows: Awaited<ReturnType<typeof bestStreaks>>) {
  const byGame = new Map<string, typeof rows>();
  for (const r of rows) byGame.set(r.game, [...(byGame.get(r.game) ?? []), r]);
  return [...byGame].map(([game, rs]) => {
    const best = Math.max(...rs.map((r) => r.best));
    const top = rs.filter((r) => r.best === best).sort((a, b) => a.at.localeCompare(b.at));
    return { game, best, top, all: rs };
  });
}

/**
 * The Streaks record (2026-12-16, the user: "the person who has the most streak records in individual
 * minigames"): whoever holds the most games' streak records. Level on that: the longer streaks added
 * up, then whoever got there first. `level`: the others with as many games.
 */
export async function streakLeader(db: Db): Promise<{ userId: string; games: number; level: string[] } | null> {
  const held = new Map<string, { games: number; total: number; first: string }>();
  for (const g of gameTops(await bestStreaks(db))) {
    const h = g.top[0]!;
    const cur = held.get(h.userId) ?? { games: 0, total: 0, first: h.at };
    held.set(h.userId, { games: cur.games + 1, total: cur.total + g.best, first: cur.first < h.at ? cur.first : h.at });
  }
  const ranked = [...held].sort(([, a], [, b]) => b.games - a.games || b.total - a.total || a.first.localeCompare(b.first));
  const [lead] = ranked;
  if (!lead) return null;
  return { userId: lead[0], games: lead[1].games, level: ranked.slice(1).filter(([, h]) => h.games === lead[1].games).map(([uid]) => uid) };
}

/** A tracked game this recent is the one whose catch is being counted (its attempt can land first). */
const SAME_GAME_MS = 2 * 60_000;

/**
 * The perfect streak a perfect catch just extended in its catch game, and its bonus. The game's own
 * attempt may reach the server before or after the catch, so a perfect attempt from the last two
 * minutes is taken to be this one; otherwise this one is added to the run before it.
 */
export async function streakOnCatch(db: Db, pilotId: string, game: GameKind): Promise<{ n: number; pct: number }> {
  const recent = await db
    .select({ won: catchAttempts.won, misses: catchAttempts.misses, at: catchAttempts.createdAt })
    .from(catchAttempts)
    .where(and(eq(catchAttempts.userId, pilotId), eq(catchAttempts.game, game)))
    .orderBy(desc(catchAttempts.createdAt), desc(catchAttempts.id))
    .limit(60);
  const perfect = (a: (typeof recent)[number]) => a.won && a.misses === 0;
  const thisOne = recent[0] && perfect(recent[0]) && Date.now() - recent[0].at.getTime() < SAME_GAME_MS;
  let n = thisOne ? 0 : 1;
  for (const a of recent) {
    if (!perfect(a)) break;
    n += 1;
  }
  return { n, pct: streakBonusPct(n) };
}
