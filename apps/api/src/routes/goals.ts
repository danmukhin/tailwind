import { catches, pilotAwards, users, type Db } from '@tw/db';
import { COLLECTION_SETS, setProgress, type Award, type Caught, type ProgressResponse } from '@tw/shared';
import { eq } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';

/** Collection sets (rules in packages/shared/src/goals.ts). XP is decided here, never trusted from the browser. */

/** The types and airlines a pilot has caught (from verified catches). */
async function caughtBy(db: Db, pilotId: string): Promise<Caught & { any: boolean }> {
  const rows = await db.selectDistinct({ typeCode: catches.typeCode, airlineIcao: catches.airlineIcao }).from(catches).where(eq(catches.userId, pilotId));
  return {
    types: new Set(rows.flatMap((r) => (r.typeCode ? [r.typeCode] : []))),
    airlines: new Set(rows.map((r) => r.airlineIcao)),
    any: rows.length > 0,
  };
}

/**
 * Sets this catch completes, decided before it's stored. Each is saved once (pilot_awards), so a
 * set can never pay twice; returns only what was newly saved.
 */
export async function awardCatch(db: Db, pilotId: string, plane: { typeCode: string | null; airlineIcao: string }): Promise<Award[]> {
  const [caught, had] = await Promise.all([
    caughtBy(db, pilotId),
    db.select({ id: pilotAwards.awardId }).from(pilotAwards).where(eq(pilotAwards.userId, pilotId)),
  ]);
  const owned = new Set(had.map((h) => h.id));
  const after: Caught = {
    types: new Set([...caught.types, ...(plane.typeCode ? [plane.typeCode] : [])]),
    airlines: new Set([...caught.airlines, plane.airlineIcao]),
  };
  const out: Award[] = COLLECTION_SETS.filter((set) => !owned.has(`set:${set.id}`) && setProgress(set, after).complete).map((set) => ({
    id: `set:${set.id}`,
    title: `Set complete: ${set.name}`,
    detail: `+${set.reward.xp} XP.`,
    xp: set.reward.xp,
  }));
  if (out.length === 0) return [];
  const saved = await db
    .insert(pilotAwards)
    .values(out.map((a) => ({ userId: pilotId, awardId: a.id })))
    .onConflictDoNothing()
    .returning({ id: pilotAwards.awardId });
  return out.filter((a) => saved.some((s) => s.id === a.id));
}

const idSchema = z.string().uuid();

export const goalRoutes: FastifyPluginAsync<{ db: Db }> = async (app, { db }) => {
  /** A pilot's progress on every collection set. */
  app.get<{ Params: { id: string } }>('/pilots/:id/progress', async (req, reply): Promise<ProgressResponse | void> => {
    const id = idSchema.safeParse(req.params.id);
    if (!id.success) return reply.code(400).send({ error: 'Invalid pilot' });
    const [u] = await db.select({ id: users.id }).from(users).where(eq(users.id, id.data));
    if (!u) return reply.code(404).send({ error: 'Unknown pilot' });
    const caught = await caughtBy(db, id.data);
    return { sets: COLLECTION_SETS.map((s) => setProgress(s, caught)) };
  });
};
