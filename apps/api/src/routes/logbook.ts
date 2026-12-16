import { catchAttempts, counters, users, type Db } from '@tw/db';
import { gameFor, RARITY_TIERS, type LogbookResponse, type PassportResponse, type RarityTier } from '@tw/shared';
import { eq, sql } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { bestStreaks } from '../streaks.ts';

/**
 * The Hangar's Logbook (2026-12-16): every real catch game, won or lost, goes in catch_attempts, and
 * the Logbook adds them up with your perk ledger.
 */
const pilotId = z.string().uuid();
const attempt = z.object({
  pilotId,
  game: z.string().regex(/^[a-z]{2,20}$/),
  tier: z.enum(RARITY_TIERS as unknown as [RarityTier, ...RarityTier[]]),
  wobbled: z.boolean(),
  won: z.boolean(),
  misses: z.number().int().min(0).max(20),
  ms: z.number().int().min(0).max(30 * 60_000),
});

const n = (v: unknown) => Number(v ?? 0);

/**
 * When games started being tracked, kept once in `counters` (epoch seconds, key
 * logbook:attempts-since): the first tracked game (less a few seconds, so its own catch isn't counted
 * twice), or now if there are none yet. Catches before it count as won games in the Logbook.
 */
let trackedSince: Promise<number> | null = null;
function trackingStart(db: Db): Promise<number> {
  trackedSince ??= (async () => {
    const [first] = await db.execute<{ at: Date | null }>(sql`select min(created_at) as at from catch_attempts`);
    const at = first?.at ? new Date(first.at).getTime() - 10_000 : Date.now();
    await db.insert(counters).values({ key: 'logbook:attempts-since', value: Math.floor(at / 1000) }).onConflictDoNothing();
    const [row] = await db.select({ value: counters.value }).from(counters).where(eq(counters.key, 'logbook:attempts-since'));
    return (row?.value ?? Math.floor(at / 1000)) * 1000;
  })().catch((err: unknown) => {
    trackedSince = null;
    throw err;
  });
  return trackedSince;
}

export const logbookRoutes: FastifyPluginAsync<{ db: Db }> = async (app, { db }) => {
  /**
   * The Airline passport (2026-12-16, the user picked it: "i like airline passport"): every airline
   * you've caught, from your catches, so old accounts have theirs straight away.
   */
  app.get<{ Params: { id: string } }>('/pilots/:id/passport', async (req, reply): Promise<PassportResponse | void> => {
    const id = pilotId.safeParse(req.params.id);
    if (!id.success) return reply.code(400).send({ error: 'Invalid pilot id' });
    const rows = await db.execute<{ icao: string; name: string | null; country: string | null; is_cargo: boolean | null; n: string; first: Date | string; best: RarityTier }>(sql`
      select c.airline_icao as icao, a.name, a.country, a.is_cargo, count(*) as n, min(c.caught_at) as first, max(c.tier) as best
      from catches c left join airlines a on a.icao = c.airline_icao
      where c.user_id = ${id.data} and c.airline_icao is not null
      group by c.airline_icao, a.name, a.country, a.is_cargo`);
    const airlines = rows.map((r) => ({
      icao: r.icao,
      name: r.name ?? r.icao,
      country: r.country,
      isCargo: !!r.is_cargo,
      count: n(r.n),
      firstAt: new Date(r.first).toISOString(),
      best: r.best,
    }));
    return { airlines, countries: new Set(airlines.map((a) => a.country).filter(Boolean)).size };
  });

  /** One real catch game, won or lost. Never anything to do with XP: that's the catch route. */
  app.post('/attempts', async (req, reply) => {
    const body = attempt.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid attempt' });
    const { pilotId: userId, ...a } = body.data;
    const [user] = await db.select({ id: users.id }).from(users).where(eq(users.id, userId));
    if (!user) return reply.code(404).send({ error: 'Unknown pilot' });
    await db.insert(catchAttempts).values({ userId, ...a });
    return { ok: true };
  });

  /**
   * ?escaped=N: how many planes have got away on the asking device, all time (it only ever counted them
   * in localStorage). Less the games tracked here as lost, that's how many got away before tracking;
   * the most any device has said is kept (counters, logbook:escaped:<id>), so it's "at least".
   */
  app.get<{ Params: { id: string }; Querystring: { escaped?: string } }>('/pilots/:id/logbook', async (req, reply): Promise<LogbookResponse | void> => {
    const id = pilotId.safeParse(req.params.id);
    if (!id.success) return reply.code(400).send({ error: 'Invalid pilot id' });
    const me = id.data;
    const deviceEscaped = Math.min(100_000, Math.max(0, Math.floor(Number(req.query.escaped) || 0)));
    const since = await trackingStart(db);
    const cutoff = new Date(since).toISOString();
    const [games, totals, earlier, ledger, sent, streaks] = await Promise.all([
      db.execute<{ game: string; played: string; won: string; lost: string }>(sql`
        select game, count(*) as played, count(*) filter (where won) as won, count(*) filter (where not won) as lost
        from catch_attempts where user_id = ${me} group by game`),
      db.execute<{ played: string; won: string; clean: string }>(sql`
        select count(*) as played, count(*) filter (where won) as won, count(*) filter (where won and misses = 0) as clean
        from catch_attempts where user_id = ${me}`),
      // Catches from before tracking: every one was a won game.
      db.execute<{ hex: string }>(sql`select hex from catches where user_id = ${me} and caught_at < ${cutoff}`),
      db.execute<{ reason: string; n: string; xp: string }>(sql`
        select reason, count(*) as n, coalesce(sum(xp), 0) as xp from bonus_xp where user_id = ${me} group by reason`),
      db.execute<{ wobble: string; snipe: string; callout: string }>(sql`
        select count(*) filter (where perk like 'wobble%') as wobble, count(*) filter (where perk like 'snipe%') as snipe,
               count(*) filter (where perk = 'callout') as callout
        from perk_uses where user_id = ${me}`),
      bestStreaks(db, me),
    ]);
    const t = totals[0];
    const lostTracked = n(t?.played) - n(t?.won);
    const escapedKey = `logbook:escaped:${me}`;
    const reported = Math.max(0, deviceEscaped - lostTracked);
    if (reported > 0) {
      await db
        .insert(counters)
        .values({ key: escapedKey, value: reported })
        .onConflictDoUpdate({ target: counters.key, set: { value: sql`greatest(${counters.value}, ${reported})` } });
    }
    const [stored] = await db.select({ value: counters.value }).from(counters).where(eq(counters.key, escapedKey));
    const by = (reason: string) => {
      const r = ledger.find((l) => l.reason === reason);
      return { n: n(r?.n), xp: n(r?.xp) };
    };
    const s = sent[0];
    const streakOf = new Map(streaks.map((r) => [r.game, r.best]));
    const perGame = new Map<string, { won: number; played: number; lost: number; bestStreak: number }>();
    for (const g of games) perGame.set(g.game, { won: n(g.won), played: n(g.played), lost: n(g.lost), bestStreak: streakOf.get(g.game) ?? 0 });
    for (const c of earlier) {
      const g = perGame.get(gameFor(c.hex)) ?? { won: 0, played: 0, lost: 0, bestStreak: 0 };
      g.won += 1;
      perGame.set(gameFor(c.hex), g);
    }
    return {
      trackedSince: cutoff,
      earlier: earlier.length,
      escapedEarlier: stored?.value ?? 0,
      played: n(t?.played),
      won: n(t?.won),
      clean: n(t?.clean),
      wobbles: { beaten: by('shrug').n, lost: by('wobble_lost').n },
      games: [...perGame].map(([game, g]) => ({ game, ...g })).sort((x, y) => y.won - x.won || y.lost - x.lost || x.game.localeCompare(y.game)),
      perks: {
        snipes: by('snipe'),
        sniped: by('sniped'),
        wobblesWon: by('wobble_won'),
        wobblesLost: by('wobble_lost'),
        shrugs: by('shrug'),
        tips: by('tip'),
        calloutsHeld: by('callout_held'),
        calloutsWon: by('callout_won'),
        calloutsLost: by('callout_lost'),
        sent: { wobble: n(s?.wobble), snipe: n(s?.snipe), callout: n(s?.callout) },
      },
    };
  });
};
