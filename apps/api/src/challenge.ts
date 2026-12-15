import { catches, challengeCompletions, users, type Db } from '@tw/db';
import { challengeBonusFor, challengeProgress, rankFor, type ChallengeCatch, type ChallengeState, type RarityTier } from '@tw/shared';
import { and, eq, sql } from 'drizzle-orm';
import { config } from './config.ts';

/** A real IANA time zone name, or null. */
export function validTimeZone(tz: string | undefined | null): string | null {
  if (!tz) return null;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return tz;
  } catch {
    return null;
  }
}

/** The zone a pilot's "today" runs on: their own (from their browser), else the region's. */
export async function timeZoneOf(db: Db, pilotId: string): Promise<string> {
  const [u] = await db.select({ tz: users.timeZone }).from(users).where(eq(users.id, pilotId));
  return validTimeZone(u?.tz) ?? config.REGION_TZ;
}

/** Catches made today, by the given time zone's calendar day. */
export const caughtToday = (tz: string) => sql`(${catches.caughtAt} at time zone ${tz})::date = (now() at time zone ${tz})::date`;

/** Today's challenge for a pilot, with progress from today's catches. */
export async function challengeState(db: Db, pilotId: string): Promise<ChallengeState> {
  const tz = await timeZoneOf(db, pilotId);
  const [clock] = await db.execute<{ day: string; ends: string | Date }>(
    sql`select to_char((now() at time zone ${tz})::date, 'YYYY-MM-DD') as day,
               (((now() at time zone ${tz})::date + 1)::timestamp at time zone ${tz}) as ends`,
  );
  const day = clock!.day;
  const [rows, [done]] = await Promise.all([
    db
      .select({ typeCode: catches.typeCode, airlineIcao: catches.airlineIcao, tier: catches.tier })
      .from(catches)
      .where(and(eq(catches.userId, pilotId), caughtToday(tz))),
    db
      .select({ day: challengeCompletions.day })
      .from(challengeCompletions)
      .where(and(eq(challengeCompletions.userId, pilotId), eq(challengeCompletions.day, day))),
  ]);
  const p = challengeProgress(pilotId, day, rows.map((r) => ({ ...r, tier: r.tier as RarityTier }) satisfies ChallengeCatch));
  // Higher levels earn more from it (levels.ts `challengeBonusFor`: +25% from level 10, +50% from 24).
  const [u] = await db.select({ xp: users.xp }).from(users).where(eq(users.id, pilotId));
  const reward = Math.round(p.reward * challengeBonusFor(rankFor(u?.xp ?? 0).level));
  return { day, ...p, reward, done: Boolean(done), endsAt: new Date(clock!.ends).toISOString() };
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
