import { createHash } from 'node:crypto';
import { airlines, airportBuilds, airportMeta, airportSpots as spotsTable, catches, users, type Db } from '@tw/db';
import {
  aircraftTypeName,
  AIRPORT_CAP_HOURS,
  airportClass,
  airportSpent,
  airportSpots,
  cantBuild,
  gateFits,
  PIECES,
  rankFor,
  simulate,
  type AirportBoardEntry,
  type AirportBuild,
  type AirportPeek,
  type AirportState,
  type FleetPlane,
  type ParkedPlane,
  type PieceId,
  type RarityTier,
} from '@tw/shared';
import { and, desc, eq, inArray } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';

/**
 * My Airport (2026-12-13; rules in @tw/shared airport.ts). The airport lives here, not in the browser,
 * so it follows the pilot to every device, and every build and parked plane is checked: the budget is
 * total XP plus cash collected minus what's built, a gate only takes a plane that fits it, and each
 * catch parks once. Cash comes from the simulation (@tw/shared airportSim.ts) and piles up while the
 * pilot is away, up to AIRPORT_CAP_HOURS of flying, until they collect it.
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
  const sim = simulate(builds, parked);
  // The money row is made the first time the airport is opened; its clock starts then.
  await db.insert(airportMeta).values({ userId: pilotId }).onConflictDoNothing();
  const [meta] = await db.select().from(airportMeta).where(eq(airportMeta.userId, pilotId));
  const m = meta ?? { cashEarned: 0, banked: 0, clockAt: new Date() };
  const now = new Date();
  const { pending, cap } = pendingCash(m, sim.cashPerHour, now);
  return {
    builds,
    parked,
    fleet,
    xp,
    cashEarned: m.cashEarned,
    spent,
    budget: xp + m.cashEarned - spent,
    sim,
    pending,
    pendingAt: now.toISOString(),
    pendingCap: cap,
    capHours: AIRPORT_CAP_HOURS,
  };
}

/** Uncollected cash: what was banked plus what's been earned since, up to the cap. Whole dollars. */
function pendingCash(m: { banked: number; clockAt: Date }, perHour: number, now: Date) {
  const hours = Math.max(0, (now.getTime() - m.clockAt.getTime()) / 3_600_000);
  const cap = Math.max(m.banked, Math.floor(perHour * AIRPORT_CAP_HOURS));
  return { pending: Math.floor(Math.min(m.banked + perHour * hours, cap)), cap };
}

/** Before a build or a park changes the rate: bank what's piled up so far and restart the clock. */
async function bank(tx: Tx, pilotId: string, state: AirportState) {
  await tx.update(airportMeta).set({ banked: state.pending, clockAt: new Date() }).where(eq(airportMeta.userId, pilotId));
}

/** The Airports board's key for a pilot: opaque, so the board never hands out pilot ids. */
const boardKey = (uid: string) => createHash('sha256').update(`airport:${uid}`).digest('hex').slice(0, 12);

/** Every airport with something built (or just the one pilot's): builds and parked planes per pilot. */
async function loadLayouts(db: Db, only?: string) {
  const builds = await db.select().from(airportBuilds).where(only ? eq(airportBuilds.userId, only) : undefined);
  const ids = [...new Set(builds.map((b) => b.userId))];
  if (ids.length === 0) return [];
  const [spots, people] = await Promise.all([
    db
      .select({
        userId: spotsTable.userId,
        spot: spotsTable.spot,
        catchId: catches.id,
        hex: catches.hex,
        callsign: catches.callsign,
        typeCode: catches.typeCode,
        airlineIcao: catches.airlineIcao,
        airlineName: airlines.name,
        tier: catches.tier,
      })
      .from(spotsTable)
      .innerJoin(catches, eq(catches.id, spotsTable.catchId))
      .leftJoin(airlines, eq(airlines.icao, catches.airlineIcao))
      .where(inArray(spotsTable.userId, ids)),
    db.select({ id: users.id, displayName: users.displayName, avatar: users.avatar, xp: users.xp }).from(users).where(inArray(users.id, ids)),
  ]);
  return people.map((u) => {
    const mine = builds.filter((b) => b.userId === u.id).map((b) => ({ plot: b.plot, piece: b.piece as PieceId, level: b.level }));
    const parked: ParkedPlane[] = spots
      .filter((s) => s.userId === u.id)
      .map(({ userId: _u, ...s }) => ({ ...s, typeName: aircraftTypeName(s.typeCode), tier: s.tier as RarityTier }));
    const sim = simulate(mine, parked);
    return { user: u, builds: mine, parked, sim, className: airportClass(sim.passengersPerDay).name };
  });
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
      const why = cantBuild(state.builds, plot, piece, state.budget, state.fleet);
      if (why) return { code: 409, error: why } as const;
      await bank(tx, id.data, state);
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
      await bank(tx, id.data, state);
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

  app.post<{ Params: { id: string } }>('/pilots/:id/airport/collect', async (req, reply): Promise<AirportState | void> => {
    const id = pilotParam.safeParse(req.params.id);
    if (!id.success) return reply.code(400).send({ error: 'Invalid pilot id' });
    const result = await db.transaction(async (tx) => {
      const [u] = await tx.select({ xp: users.xp }).from(users).where(eq(users.id, id.data)).for('update');
      if (!u) return { code: 404, error: 'Unknown pilot' } as const;
      const state = await loadState(tx, id.data, u.xp);
      await tx
        .update(airportMeta)
        .set({ cashEarned: state.cashEarned + state.pending, banked: 0, clockAt: new Date() })
        .where(eq(airportMeta.userId, id.data));
      return { state: await loadState(tx, id.data, u.xp) };
    });
    if (result.error || !result.state) return reply.code(result.code ?? 409).send({ error: result.error });
    return result.state;
  });

  // The Airports board (2026-12-13, the user picked "Airports board"): busiest first, by passengers a day.
  app.get<{ Querystring: { pilotId?: string } }>('/airports/leaderboard', async (req): Promise<AirportBoardEntry[]> => {
    const all = await loadLayouts(db);
    all.sort((a, b) => b.sim.passengersPerDay - a.sim.passengersPerDay || b.sim.cashPerHour - a.sim.cashPerHour);
    return all.slice(0, 50).map((a, i) => ({
      rank: i + 1,
      key: boardKey(a.user.id),
      displayName: a.user.displayName ?? 'Unnamed pilot',
      avatar: a.user.avatar,
      level: rankFor(a.user.xp).level,
      className: a.className,
      passengersPerDay: a.sim.passengersPerDay,
      cashPerHour: a.sim.cashPerHour,
      gates: airportSpots(a.builds).length,
      planes: a.parked.length,
      mine: a.user.id === req.query.pilotId,
    }));
  });

  app.get<{ Params: { key: string } }>('/airports/:key', async (req, reply): Promise<AirportPeek | void> => {
    if (!/^[0-9a-f]{12}$/.test(req.params.key)) return reply.code(400).send({ error: 'Invalid airport' });
    const ids = await db.selectDistinct({ id: airportBuilds.userId }).from(airportBuilds);
    const id = ids.find((r) => boardKey(r.id) === req.params.key)?.id;
    if (!id) return reply.code(404).send({ error: 'No such airport' });
    const [a] = await loadLayouts(db, id);
    if (!a) return reply.code(404).send({ error: 'No such airport' });
    return {
      displayName: a.user.displayName ?? 'Unnamed pilot',
      avatar: a.user.avatar,
      level: rankFor(a.user.xp).level,
      className: a.className,
      builds: a.builds,
      parked: a.parked,
      sim: a.sim,
    };
  });
};
