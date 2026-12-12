import { catches, challengeCompletions, users, type Db } from '@tw/db';
import { challengeProgress, type ChallengeCatch, type ChallengeState, type RarityTier } from '@tw/shared';
import { and, eq, sql } from 'drizzle-orm';
import { config } from './config.ts';

/** Today's catches, by the region's local day. */
export const caughtToday = sql`(${catches.caughtAt} at time zone ${config.REGION_TZ})::date = (now() at time zone ${config.REGION_TZ})::date`;

/** Today's challenge for a pilot, with progress from today's catches. */
export async function challengeState(db: Db, pilotId: string): Promise<ChallengeState> {
  const [clock] = await db.execute<{ day: string; ends: string | Date }>(
    sql`select to_char((now() at time zone ${config.REGION_TZ})::date, 'YYYY-MM-DD') as day,
               (((now() at time zone ${config.REGION_TZ})::date + 1)::timestamp at time zone ${config.REGION_TZ}) as ends`,
  );
  const day = clock!.day;
  const [rows, [done]] = await Promise.all([
    db
      .select({ typeCode: catches.typeCode, airlineIcao: catches.airlineIcao, tier: catches.tier })
      .from(catches)
      .where(and(eq(catches.userId, pilotId), caughtToday)),
    db
      .select({ day: challengeCompletions.day })
      .from(challengeCompletions)
      .where(and(eq(challengeCompletions.userId, pilotId), eq(challengeCompletions.day, day))),
  ]);
  const p = challengeProgress(pilotId, day, rows.map((r) => ({ ...r, tier: r.tier as RarityTier }) satisfies ChallengeCatch));
  return { day, ...p, done: Boolean(done), endsAt: new Date(clock!.ends).toISOString() };
}

/** After a catch: if it finished today's challenge, pay the bonus once. */
export async function settleChallenge(db: Db, pilotId: string): Promise<ChallengeState & { justDone: boolean }> {
  const state = await challengeState(db, pilotId);
  if (state.done || state.have < state.need) return { ...state, justDone: false };
  // The primary key (pilot, day) makes the bonus a one-off even if two catches land at once.
  const paid = await db
    .insert(challengeCompletions)
    .values({ userId: pilotId, day: state.day, challengeId: state.id, xp: state.reward })
    .onConflictDoNothing()
    .returning({ day: challengeCompletions.day });
  if (paid.length === 0) return { ...state, done: true, justDone: false };
  await db.update(users).set({ xp: sql`${users.xp} + ${state.reward}` }).where(eq(users.id, pilotId));
  return { ...state, done: true, justDone: true };
}
