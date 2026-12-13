import { airlines, airportBuilds, airportSpots as spotsTable, catches, users, type Db } from '@tw/db';
import {
  aircraftTypeName,
  airportSpent,
  airportSpots,
  cantBuild,
  gateFits,
  PIECES,
  type AirportBuild,
  type AirportState,
  type FleetPlane,
  type PieceId,
  type RarityTier,
} from '@tw/shared';
import { and, desc, eq } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';

/**
 * My Airport (2026-12-13; rules in @tw/shared airport.ts). The airport lives here, not in the browser,
 * so it follows the pilot to every device, and every build and parked plane is checked: the budget is
 * total XP minus what's built, a gate only takes a plane that fits it, and each catch parks once.
 */
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

async function loadState(db: Db | Tx, pilotId: string, xp: number): Promise<AirportState> {
  const builds: AirportBuild[] = (await db.select().from(airportBuilds).where(eq(airportBuilds.userId, pilotId))).map((b) => ({
    plot: b.plot,
    piece: b.piece as PieceId,
    level: b.level,
  }));
  const rows = await db
    .select({
      catchId: catches.id,
      hex: catches.hex,
      callsign: catches.callsign,
      typeCode: catches.typeCode,
      airlineIcao: catches.airlineIcao,
      airlineName: airlines.name,
      tier: catches.tier,
    })
    .from(catches)
    .leftJoin(airlines, eq(airlines.icao, catches.airlineIcao))
    .where(eq(catches.userId, pilotId))
    .orderBy(desc(catches.caughtAt));
  const all: FleetPlane[] = rows.map((r) => ({ ...r, typeName: aircraftTypeName(r.typeCode), tier: r.tier as RarityTier }));
  const byId = new Map(all.map((p) => [p.catchId, p]));
  // One plane per type + airline (the latest catch of it): what the gate picker offers.
  const seen = new Set<string>();
  const fleet = all.filter((p) => {
    const k = `${p.typeCode ?? '?'}|${p.airlineIcao}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const parkedRows = await db.select().from(spotsTable).where(eq(spotsTable.userId, pilotId));
  const parked = parkedRows.flatMap((r) => {
    const p = byId.get(r.catchId);
    return p ? [{ ...p, spot: r.spot }] : [];
  });
  // A parked catch that isn't the latest of its kind still shows in the picker as itself.
  for (const p of parked) if (!fleet.some((f) => f.catchId === p.catchId)) fleet.push(byId.get(p.catchId)!);
  const spent = airportSpent(builds);
  return { builds, parked, fleet, xp, spent, budget: xp - spent };
}

export const airportRoutes: FastifyPluginAsync<{ db: Db }> = async (app, { db }) => {
  const pilotParam = z.string().uuid();

  app.get<{ Params: { id: string } }>('/pilots/:id/airport', async (req, reply): Promise<AirportState | void> => {
    const id = pilotParam.safeParse(req.params.id);
    if (!id.success) return reply.code(400).send({ error: 'Invalid pilot id' });
    const [u] = await db.select({ xp: users.xp }).from(users).where(eq(users.id, id.data));
    if (!u) return reply.code(404).send({ error: 'Unknown pilot' });
    return loadState(db, id.data, u.xp);
  });

  app.post<{ Params: { id: string } }>('/pilots/:id/airport/build', async (req, reply): Promise<AirportState | void> => {
    const id = pilotParam.safeParse(req.params.id);
    const body = z.object({ plot: z.string().max(16), piece: z.enum(Object.keys(PIECES) as [PieceId, ...PieceId[]]) }).safeParse(req.body);
    if (!id.success || !body.success) return reply.code(400).send({ error: 'Invalid request' });
    const { plot, piece } = body.data;
    const result = await db.transaction(async (tx) => {
      // Lock the pilot's row so two taps can't spend the same budget twice.
      const [u] = await tx.select({ xp: users.xp }).from(users).where(eq(users.id, id.data)).for('update');
      if (!u) return { code: 404, error: 'Unknown pilot' } as const;
      const state = await loadState(tx, id.data, u.xp);
      const why = cantBuild(state.builds, plot, piece, u.xp, state.fleet);
      if (why) return { code: 409, error: why } as const;
      const level = (state.builds.find((b) => b.plot === plot)?.level ?? 0) + 1;
      await tx
        .insert(airportBuilds)
        .values({ userId: id.data, plot, piece, level })
        .onConflictDoUpdate({ target: [airportBuilds.userId, airportBuilds.plot], set: { level, builtAt: new Date() } });
      return { state: await loadState(tx, id.data, u.xp) };
    });
    if (result.error || !result.state) return reply.code(result.code ?? 409).send({ error: result.error });
    return result.state;
  });

  app.post<{ Params: { id: string } }>('/pilots/:id/airport/park', async (req, reply): Promise<AirportState | void> => {
    const id = pilotParam.safeParse(req.params.id);
    const body = z.object({ spot: z.string().max(20), catchId: z.number().int().positive().nullable() }).safeParse(req.body);
    if (!id.success || !body.success) return reply.code(400).send({ error: 'Invalid request' });
    const { spot, catchId } = body.data;
    const result = await db.transaction(async (tx) => {
      const [u] = await tx.select({ xp: users.xp }).from(users).where(eq(users.id, id.data)).for('update');
      if (!u) return { code: 404, error: 'Unknown pilot' } as const;
      const state = await loadState(tx, id.data, u.xp);
      const target = airportSpots(state.builds).find((s) => s.spot === spot);
      if (!target) return { code: 409, error: 'There’s no gate there yet.' } as const;
      if (catchId == null) {
        await tx.delete(spotsTable).where(and(eq(spotsTable.userId, id.data), eq(spotsTable.spot, spot)));
      } else {
        const [c] = await tx
          .select({ typeCode: catches.typeCode, airlineIcao: catches.airlineIcao })
          .from(catches)
          .where(and(eq(catches.id, catchId), eq(catches.userId, id.data)));
        if (!c) return { code: 404, error: 'That plane isn’t in your hangar.' } as const;
        if (!gateFits(target.kind, c)) return { code: 409, error: 'That plane doesn’t fit this gate.' } as const;
        // A plane parks in one spot: moving it here frees where it was.
        await tx.delete(spotsTable).where(and(eq(spotsTable.userId, id.data), eq(spotsTable.catchId, catchId)));
        await tx
          .insert(spotsTable)
          .values({ userId: id.data, spot, catchId })
          .onConflictDoUpdate({ target: [spotsTable.userId, spotsTable.spot], set: { catchId, parkedAt: new Date() } });
      }
      return { state: await loadState(tx, id.data, u.xp) };
    });
    if (result.error || !result.state) return reply.code(result.code ?? 409).send({ error: result.error });
    return result.state;
  });
};
