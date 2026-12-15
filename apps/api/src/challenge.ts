import { catches, challengeCompletions, users, type Db } from '@tw/db';
import {
  canRerollChallenge,
  challengeBonusFor,
  challengeProgress,
  challengesFor,
  dailyChallenges,
  rankFor,
  type ChallengeCatch,
  type ChallengeDay,
  type ChallengeState,
  type RarityTier,
} from '@tw/shared';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Redis } from 'ioredis';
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

/** Which of today's challenges a pilot rerolled (Redis; 0 for none). Kept 3 days, past any time zone's today. */
const rerollKey = (pilotId: string, day: string) => `challenge:reroll:${pilotId}:${day}`;
/** A completion row per challenge: the day for the first, "day#2" for the second (the table's key is pilot + day). */
const completionDay = (day: string, slot: number) => (slot === 1 ? day : `${day}#${slot}`);

/**
 * Today's challenges for a pilot, with progress from today's catches: one, or two from level 29;
 * rewards raised by level (+25% from 10, +50% from 24); a reroll once a day from 18 (levels.ts).
 */
export async function challengeDay(db: Db, redis: Redis, pilotId: string): Promise<ChallengeDay> {
  const tz = await timeZoneOf(db, pilotId);
  const [clock] = await db.execute<{ day: string; ends: string | Date }>(
    sql`select to_char((now() at time zone ${tz})::date, 'YYYY-MM-DD') as day,
               (((now() at time zone ${tz})::date + 1)::timestamp at time zone ${tz}) as ends`,
  );
  const day = clock!.day;
  const endsAt = new Date(clock!.ends).toISOString();
  const [rows, doneRows, [u], rerolled] = await Promise.all([
    db
      .select({ typeCode: catches.typeCode, airlineIcao: catches.airlineIcao, tier: catches.tier })
      .from(catches)
      .where(and(eq(catches.userId, pilotId), caughtToday(tz))),
    db
      .select({ day: challengeCompletions.day })
      .from(challengeCompletions)
      .where(and(eq(challengeCompletions.userId, pilotId), inArray(challengeCompletions.day, [day, `${day}#2`]))),
    db.select({ xp: users.xp }).from(users).where(eq(users.id, pilotId)),
    redis.get(rerollKey(pilotId, day)).then((v) => Number(v) || 0),
  ]);
  const level = rankFor(u?.xp ?? 0).level;
  const done = new Set(doneRows.map((r) => r.day));
  const today = rows.map((r) => ({ ...r, tier: r.tier as RarityTier }) satisfies ChallengeCatch);
  const challenges = dailyChallenges(pilotId, day, challengesFor(level), rerolled).map((c, i): ChallengeState => {
    const p = challengeProgress(c, today);
    const slot = i + 1;
    return { day, slot, rerolled: rerolled === slot, ...p, reward: Math.round(p.reward * challengeBonusFor(level)), done: done.has(completionDay(day, slot)), endsAt };
  });
  return { challenges, canReroll: canRerollChallenge(level) && !rerolled, endsAt };
}

/** Pay any of today's challenges that are complete and not paid yet; the first one just paid, if any. */
async function payDone(db: Db, pilotId: string, state: ChallengeDay): Promise<ChallengeState | null> {
  let first: ChallengeState | null = null;
  for (const c of state.challenges) {
    if (c.done || c.have < c.need) continue;
    // The primary key (pilot, day) makes each bonus a one-off even if two catches land at once.
    const paid = await db
      .insert(challengeCompletions)
      .values({ userId: pilotId, day: completionDay(c.day, c.slot), challengeId: c.id, xp: c.reward })
      .onConflictDoNothing()
      .returning({ day: challengeCompletions.day });
    c.done = true;
    if (paid.length === 0) continue;
    await db.update(users).set({ xp: sql`${users.xp} + ${c.reward}` }).where(eq(users.id, pilotId));
    first ??= c;
  }
  return first;
}

/** After a catch: pay any challenge it finished, once. Returns the one just finished, else the first. */
export async function settleChallenge(db: Db, redis: Redis, pilotId: string): Promise<ChallengeState & { justDone: boolean }> {
  const state = await challengeDay(db, redis, pilotId);
  const just = await payDone(db, pilotId, state);
  return just ? { ...just, justDone: true } : { ...state.challenges[0]!, justDone: false };
}

/**
 * Swap one of today's challenges for another (level 18+, once a day, not one already done). If
 * today's catches already finish the new one, it's paid straight away.
 */
export async function rerollChallenge(
  db: Db,
  redis: Redis,
  pilotId: string,
  slot: number,
): Promise<{ ok: true; day: ChallengeDay; justDone: ChallengeState | null } | { ok: false; error: string }> {
  const before = await challengeDay(db, redis, pilotId);
  const c = before.challenges.find((x) => x.slot === slot);
  if (!c) return { ok: false, error: 'No such challenge today' };
  if (!before.canReroll) return { ok: false, error: 'No reroll left today' };
  if (c.done) return { ok: false, error: 'That challenge is already done' };
  // NX: two taps at once still only reroll once.
  const set = await redis.set(rerollKey(pilotId, c.day), String(slot), 'EX', 3 * 24 * 3600, 'NX');
  if (set !== 'OK') return { ok: false, error: 'No reroll left today' };
  const day = await challengeDay(db, redis, pilotId);
  const justDone = await payDone(db, pilotId, day);
  return { ok: true, day, justDone };
}
