import { catchAttempts, users, type Db } from '@tw/db';
import { RARITY_TIERS, type LogbookResponse, type RarityTier } from '@tw/shared';
import { eq, sql } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';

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

export const logbookRoutes: FastifyPluginAsync<{ db: Db }> = async (app, { db }) => {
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

  app.get<{ Params: { id: string } }>('/pilots/:id/logbook', async (req, reply): Promise<LogbookResponse | void> => {
    const id = pilotId.safeParse(req.params.id);
    if (!id.success) return reply.code(400).send({ error: 'Invalid pilot id' });
    const me = id.data;
    const [games, totals, ledger, sent] = await Promise.all([
      db.execute<{ game: string; played: string; won: string; best: number | null }>(sql`
        select game, count(*) as played, count(*) filter (where won) as won, min(ms) filter (where won) as best
        from catch_attempts where user_id = ${me} group by game order by count(*) desc, game`),
      db.execute<{ since: Date | null; played: string; won: string; clean: string; wplayed: string; wwon: string }>(sql`
        select min(created_at) as since, count(*) as played, count(*) filter (where won) as won,
               count(*) filter (where won and misses = 0) as clean,
               count(*) filter (where wobbled) as wplayed, count(*) filter (where wobbled and won) as wwon
        from catch_attempts where user_id = ${me}`),
      db.execute<{ reason: string; n: string; xp: string }>(sql`
        select reason, count(*) as n, coalesce(sum(xp), 0) as xp from bonus_xp where user_id = ${me} group by reason`),
      db.execute<{ wobble: string; snipe: string; callout: string }>(sql`
        select count(*) filter (where perk like 'wobble%') as wobble, count(*) filter (where perk like 'snipe%') as snipe,
               count(*) filter (where perk = 'callout') as callout
        from perk_uses where user_id = ${me}`),
    ]);
    const t = totals[0];
    const by = (reason: string) => {
      const r = ledger.find((l) => l.reason === reason);
      return { n: n(r?.n), xp: n(r?.xp) };
    };
    const s = sent[0];
    return {
      since: t?.since ? new Date(t.since).toISOString() : null,
      played: n(t?.played),
      won: n(t?.won),
      clean: n(t?.clean),
      wobbled: { played: n(t?.wplayed), won: n(t?.wwon) },
      games: games.map((g) => ({ game: g.game, played: n(g.played), won: n(g.won), bestMs: g.best == null ? null : n(g.best) })),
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
