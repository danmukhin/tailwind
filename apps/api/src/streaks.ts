import type { Db } from '@tw/db';
import { sql } from 'drizzle-orm';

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
