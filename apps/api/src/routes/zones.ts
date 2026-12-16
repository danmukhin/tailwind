import { catches, coverageAreas, users, zones, type Db } from '@tw/db';
import {
  AREA_IN_USE_S,
  AREA_RADIUS_KM,
  AREA_ROUND_DEG,
  AREA_SNAP_KM,
  DEFAULT_COVERAGE,
  haversineKm,
  HOME_CHANGE_COOLDOWN_MS,
  KM_PER_NM,
  NEW_PILOT_MS,
  projectPosition,
  rankFor,
  REDIS_KEYS,
  reachForLevel,
  rootedActiveAt,
  untilText,
  ZONE_RADIUS_KM,
  ZONE_SETTLE_MS,
  zoneInCoverage,
  zonesForLevel,
  type Coverage,
  type FairnessReport,
  type Home,
  type PlacementReport,
  type ProfileResponse,
  type Zone,
  type ZonesResponse,
} from '@tw/shared';
import { and, count, eq } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { densityGeoJson, evaluateFairness, fairnessGeoJson } from '../fairness/index.ts';
import { readSnapshot } from '../snapshot.ts';

const pilotId = z.string().uuid();
const point = { lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) };
const areaQuery = z.object({ lat: z.coerce.number().min(-90).max(90), lon: z.coerce.number().min(-180).max(180), radiusKm: z.coerce.number().min(10).max(600) });

/** Round to 2 decimals (~1 km): we never store anyone's exact location. */
const coarse = (v: number) => Math.round(v * 100) / 100;
const roundTo = (v: number, step: number) => Math.round(v / step) * step;

type User = typeof users.$inferSelect;
export type PilotCoverage = Coverage & { id: number | null; ready: boolean };

/** The collector's home region (always watched). */
export async function coverageOf(redis: Redis): Promise<Coverage> {
  return (await readSnapshot(redis))?.coverage ?? DEFAULT_COVERAGE;
}

/** The live coverage area a pilot's home falls in: the home region, or an area made for them. */
export async function pilotCoverage(db: Db, redis: Redis, u: Pick<User, 'areaId'>): Promise<PilotCoverage> {
  if (u.areaId != null) {
    const [a] = await db.select().from(coverageAreas).where(eq(coverageAreas.id, u.areaId));
    if (a) return { id: a.id, lat: a.lat, lon: a.lon, radiusKm: a.radiusKm, ready: a.lastPolledAt != null };
  }
  return { id: null, ...(await coverageOf(redis)), ready: true };
}

/**
 * Someone has the app open in this pilot's coverage area (or the home region, for pilots without
 * an area or without an id): keep it on the collector's list for the next few minutes. The
 * collector only polls areas marked like this, so an area nobody is looking at costs no requests.
 */
export async function markAreaInUse(db: Db, redis: Redis, pilotId: string | undefined, areaId?: number | null) {
  let id = areaId;
  if (id === undefined && pilotId) {
    const [u] = await db.select({ areaId: users.areaId }).from(users).where(eq(users.id, pilotId));
    id = u?.areaId ?? null;
  }
  await redis.set(REDIS_KEYS.areaInUse(id ?? 'home'), '1', 'EX', AREA_IN_USE_S).catch(() => undefined);
}

/** Pilots who joined in the last day: their first zone (on their home) is rooted at once. */
const isNewPilot = (u: { createdAt: Date }) => Date.now() - u.createdAt.getTime() < NEW_PILOT_MS;

/** A pilot's zones, as stored rows. */
export async function zonesOf(db: Db, id: string) {
  return db.select().from(zones).where(eq(zones.userId, id)).orderBy(zones.id);
}

/**
 * Zones that can catch right now: settled, and inside the pilot's current coverage area.
 * (After you move, zones left outside your new area stop catching until you move them.)
 * Rarer planes also need the zone to have taken root (`zoneReadyAt`); callers check that.
 */
export async function catchingZonesOf(db: Db, redis: Redis, id: string) {
  const now = Date.now();
  return (await coverageZonesOf(db, redis, id)).filter((z) => z.activeAt.getTime() <= now);
}

/** Zones inside the pilot's current coverage area, settled or still settling. */
export async function coverageZonesOf(db: Db, redis: Redis, id: string) {
  const [u] = await db.select({ areaId: users.areaId }).from(users).where(eq(users.id, id));
  if (!u) return [];
  const area = await pilotCoverage(db, redis, u);
  return (await zonesOf(db, id)).filter((z) => zoneInCoverage(z, area));
}

const toZone = (r: typeof zones.$inferSelect, area: Coverage): Zone => ({
  id: r.id,
  lat: r.lat,
  lon: r.lon,
  radiusKm: r.radiusKm,
  activeAt: r.activeAt.toISOString(),
  inCoverage: zoneInCoverage(r, area),
  fairness: r.fairness as FairnessReport,
});

const toHome = (u: User): Home | null =>
  u.homeLat != null && u.homeLon != null
    ? { lat: u.homeLat, lon: u.homeLon, source: (u.homeSource as Home['source']) ?? 'gps', setAt: (u.homeSetAt ?? u.createdAt).toISOString() }
    : null;

/**
 * Changes to one pilot's home and zones run one at a time, so two requests at once (a double
 * click, two tabs) can't both pass the "how many zones do you have" check. One API process,
 * so an in-memory queue per pilot is enough.
 */
const queues = new Map<string, Promise<unknown>>();
function serialize<T>(pilot: string, fn: () => Promise<T>): Promise<T> {
  const prev = queues.get(pilot) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  queues.set(pilot, next.catch(() => undefined));
  void next.finally(() => queues.get(pilot) === next && queues.delete(pilot)).catch(() => undefined);
  return next;
}

export const zoneRoutes: FastifyPluginAsync<{ db: Db; redis: Redis }> = async (app, { db, redis }) => {
  async function pilot(id: string) {
    const [u] = await db.select().from(users).where(eq(users.id, id));
    return u ?? null;
  }

  /**
   * Which coverage area a home belongs to: the home region or an existing area if its center is
   * close enough, otherwise a new area centered near the home (rounded to ~25 km).
   */
  async function assignArea(lat: number, lon: number): Promise<number | null> {
    const home = await coverageOf(redis);
    const areas = await db.select().from(coverageAreas);
    const options = [{ id: null as number | null, lat: home.lat, lon: home.lon }, ...areas.map((a) => ({ id: a.id as number | null, lat: a.lat, lon: a.lon }))]
      .map((a) => ({ ...a, km: haversineKm(lat, lon, a.lat, a.lon) }))
      .sort((a, b) => a.km - b.km);
    const best = options[0];
    if (best && best.km <= AREA_SNAP_KM) {
      if (best.id != null) await db.update(coverageAreas).set({ lastUsedAt: new Date() }).where(eq(coverageAreas.id, best.id));
      return best.id;
    }
    const [created] = await db
      .insert(coverageAreas)
      .values({ lat: roundTo(lat, AREA_ROUND_DEG), lon: roundTo(lon, AREA_ROUND_DEG), radiusKm: AREA_RADIUS_KM })
      .returning({ id: coverageAreas.id });
    return created!.id;
  }

  /** Everything the placement rules need to know about a pilot. */
  async function state(u: User): Promise<ZonesResponse> {
    const { level } = rankFor(u.xp);
    const area = await pilotCoverage(db, redis, u);
    const rows = await zonesOf(db, u.id);
    const manualUntil = u.homeSource === 'map' && u.homeSetAt ? u.homeSetAt.getTime() + HOME_CHANGE_COOLDOWN_MS : 0;
    return {
      home: toHome(u),
      level,
      verifiedXp: u.xp,
      allowed: zonesForLevel(level),
      reachKm: reachForLevel(level),
      coverage: toHome(u) ? { lat: area.lat, lon: area.lon, radiusKm: area.radiusKm, ready: area.ready } : null,
      zones: rows.map((r) => toZone(r, area)),
      homeChangeAt: manualUntil > Date.now() ? new Date(manualUntil).toISOString() : null,
    };
  }

  /** Fairness plus the placement rules (count, reach, your coverage area) for a proposed center. */
  async function check(u: User, lat: number, lon: number, movingId?: number): Promise<PlacementReport> {
    const s = await state(u);
    const area = await pilotCoverage(db, redis, u);
    const others = s.zones.filter((zz) => zz.id !== movingId);
    const fairness = await evaluateFairness(db, { lat, lon, radiusKm: ZONE_RADIUS_KM }, others, area);
    const problems: string[] = [];
    if (!s.home) problems.push('Set your home location first.');
    else {
      const fromHome = haversineKm(s.home.lat, s.home.lon, lat, lon);
      if (fromHome > s.reachKm) problems.push(`At level ${s.level} a zone's center must be within ${s.reachKm} km of home (this is ${Math.round(fromHome)} km).`);
    }
    if (movingId == null && s.zones.length >= s.allowed) {
      problems.push(`Level ${s.level} allows ${s.allowed} ${s.allowed === 1 ? 'zone' : 'zones'}. Level up to unlock more.`);
    }
    if (!zoneInCoverage({ lat, lon, radiusKm: ZONE_RADIUS_KM }, area)) {
      problems.push('The whole zone has to fit inside your live coverage area (the dashed circle).');
    }
    for (const r of fairness.reasons) if (r.severity === 'blocked') problems.push(r.text);
    return { ...fairness, allowed: problems.length === 0, problems };
  }

  app.get<{ Querystring: { pilotId?: string } }>('/zones', async (req, reply) => {
    const id = pilotId.safeParse(req.query.pilotId);
    if (!id.success) return reply.code(400).send({ error: 'pilotId required' });
    const u = await pilot(id.data);
    if (!u) return reply.code(404).send({ error: 'Unknown pilot' });
    // Opening the app keeps your area on the collector's list (this week), and polled (right now).
    if (u.areaId != null) await db.update(coverageAreas).set({ lastUsedAt: new Date() }).where(eq(coverageAreas.id, u.areaId));
    await markAreaInUse(db, redis, u.id, u.areaId);
    return state(u);
  });

  /** Preview a placement before confirming it. */
  app.post('/zones/evaluate', async (req, reply) => {
    const body = z.object({ pilotId, ...point, zoneId: z.number().int().optional() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid request' });
    const u = await pilot(body.data.pilotId);
    if (!u) return reply.code(404).send({ error: 'Unknown pilot' });
    return check(u, body.data.lat, body.data.lon, body.data.zoneId);
  });

  app.post('/zones', async (req, reply) => {
    const body = z.object({ pilotId, ...point }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid request' });
    return serialize(body.data.pilotId, async () => {
      const u = await pilot(body.data.pilotId);
      if (!u) return reply.code(404).send({ error: 'Unknown pilot' });
      const lat = coarse(body.data.lat);
      const lon = coarse(body.data.lon);
      const report = await check(u, lat, lon);
      if (!report.allowed) return reply.code(409).send({ error: report.problems[0], report });
      // A brand-new pilot's first zone starts right away, rooted for every rarity; any later one
      // (including a lone zone placed after removing them all) settles and takes root.
      const first = (await zonesOf(db, u.id)).length === 0 && isNewPilot(u);
      const { allowed: _a, problems: _p, ...fairness } = report;
      await db.insert(zones).values({
        userId: u.id,
        lat,
        lon,
        radiusKm: ZONE_RADIUS_KM,
        fairness,
        multiplier: fairness.multiplier,
        activeAt: first ? rootedActiveAt() : new Date(Date.now() + ZONE_SETTLE_MS),
      });
      return state(u);
    });
  });

  app.patch<{ Params: { id: string } }>('/zones/:id', async (req, reply) => {
    const body = z.object({ pilotId, ...point }).safeParse(req.body);
    const zoneId = Number(req.params.id);
    if (!body.success || !Number.isInteger(zoneId)) return reply.code(400).send({ error: 'Invalid request' });
    return serialize(body.data.pilotId, async () => {
      const u = await pilot(body.data.pilotId);
      if (!u) return reply.code(404).send({ error: 'Unknown pilot' });
      const lat = coarse(body.data.lat);
      const lon = coarse(body.data.lon);
      const report = await check(u, lat, lon, zoneId);
      if (!report.allowed) return reply.code(409).send({ error: report.problems[0], report });
      const { allowed: _a, problems: _p, ...fairness } = report;
      const moved = await db
        .update(zones)
        .set({ lat, lon, fairness, multiplier: fairness.multiplier, activeAt: new Date(Date.now() + ZONE_SETTLE_MS) })
        .where(and(eq(zones.id, zoneId), eq(zones.userId, u.id)))
        .returning({ id: zones.id });
      if (moved.length === 0) return reply.code(404).send({ error: 'No such zone' });
      return state(u);
    });
  });

  /**
   * Bring my zones home (2026-12-13, for friends going home for break): every zone left outside your
   * coverage after a move goes to a spot around your new home, the first on home itself, the rest on
   * a ring round it (30 km out, then 55 km), each passing the same checks as moving it by hand.
   * They settle for the usual 5 minutes, like any move.
   */
  app.post('/zones/bring-home', async (req, reply) => {
    const body = z.object({ pilotId }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid request' });
    return serialize(body.data.pilotId, async () => {
      const u = await pilot(body.data.pilotId);
      if (!u) return reply.code(404).send({ error: 'Unknown pilot' });
      const start = await state(u);
      if (!start.home) return reply.code(409).send({ error: 'Set your home location first.' });
      const home = start.home;
      const away = start.zones.filter((zz) => !zz.inCoverage);
      // Spots to try, nearest first: home, then rings, staying within your reach.
      const at = (km: number, deg: number) => (km === 0 ? { lat: home.lat, lon: home.lon } : projectPosition(home.lat, home.lon, deg, km / KM_PER_NM, 3600));
      const spots = [
        at(0, 0),
        ...[0, 60, 120, 180, 240, 300].map((d) => at(30, d)),
        ...[30, 90, 150, 210, 270, 330, 0, 60, 120, 180, 240, 300].map((d) => at(55, d)),
      ].filter((p) => haversineKm(home.lat, home.lon, p.lat, p.lon) <= start.reachKm + 0.5);
      let moved = 0;
      for (const zone of away) {
        for (const spot of spots) {
          const lat = coarse(spot.lat);
          const lon = coarse(spot.lon);
          // check() reads the zones as they are now, so each move sees the ones already brought home.
          const report = await check(u, lat, lon, zone.id);
          if (!report.allowed) continue;
          const { allowed: _a, problems: _p, ...fairness } = report;
          await db
            .update(zones)
            .set({ lat, lon, fairness, multiplier: fairness.multiplier, activeAt: new Date(Date.now() + ZONE_SETTLE_MS) })
            .where(and(eq(zones.id, zone.id), eq(zones.userId, u.id)));
          moved++;
          break;
        }
      }
      return { ...(await state(u)), moved, left: away.length - moved };
    });
  });

  app.delete<{ Params: { id: string }; Querystring: { pilotId?: string } }>('/zones/:id', async (req, reply) => {
    const id = pilotId.safeParse(req.query.pilotId);
    if (!id.success) return reply.code(400).send({ error: 'pilotId required' });
    return serialize(id.data, async () => {
      const u = await pilot(id.data);
      if (!u) return reply.code(404).send({ error: 'Unknown pilot' });
      await db.delete(zones).where(and(eq(zones.id, Number(req.params.id)), eq(zones.userId, u.id)));
      return state(u);
    });
  });

  /** Verified protection zones and estimated corridors inside an area, for drawing on the map. */
  app.get('/fairness/zones', async (req, reply) => {
    const q = areaQuery.safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: 'lat, lon and radiusKm required' });
    return fairnessGeoJson(db, q.data);
  });
  app.get('/fairness/density', async (req, reply) => {
    const q = areaQuery.safeParse(req.query);
    if (!q.success) return reply.code(400).send({ error: 'lat, lon and radiusKm required' });
    return densityGeoJson(db, q.data);
  });

  /**
   * Save the pilot's home and the coverage area it falls in. GPS fixes may update it whenever
   * you move; picking it on the map is limited to one change per cooldown so home can't hop
   * around. The first time a home is set, your first zone is placed on it (if the spot allows).
   */
  app.post('/pilots/home', async (req, reply) => {
    const body = z.object({ pilotId, ...point, source: z.enum(['gps', 'map']) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid request' });
    return serialize(body.data.pilotId, async () => {
      const u = await pilot(body.data.pilotId);
      if (!u) return reply.code(404).send({ error: 'Unknown pilot' });
      const lat = coarse(body.data.lat);
      const lon = coarse(body.data.lon);
      const s = await state(u);
      if (s.home && haversineKm(s.home.lat, s.home.lon, lat, lon) < 1 && s.home.source === body.data.source) return s;
      if (body.data.source === 'map' && s.homeChangeAt) {
        return reply.code(429).send({ error: `You can pick a new home on the map again ${untilText(s.homeChangeAt)}. Your device location can still update it.`, state: s });
      }
      const areaId = await assignArea(lat, lon);
      await db.update(users).set({ homeLat: lat, homeLon: lon, homeSource: body.data.source, homeSetAt: new Date(), areaId }).where(eq(users.id, u.id));
      const updated = (await pilot(u.id))!;
      if (s.zones.length === 0) {
        const report = await check(updated, lat, lon);
        if (report.allowed) {
          const { allowed: _a, problems: _p, ...fairness } = report;
          await db.insert(zones).values({ userId: u.id, lat, lon, radiusKm: ZONE_RADIUS_KM, fairness, multiplier: fairness.multiplier, activeAt: isNewPilot(u) ? rootedActiveAt() : new Date(Date.now() + ZONE_SETTLE_MS) });
        }
      }
      return state(updated);
    });
  });

  /** Profile picture: a small JPEG/PNG/WebP data URL made in the browser, or null to reset. */
  app.post('/pilots/avatar', { bodyLimit: 200_000 }, async (req, reply) => {
    const body = z
      .object({
        pilotId,
        avatar: z
          .string()
          .max(120_000)
          .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/)
          .nullable(),
      })
      .safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'That image is too large or not a JPEG, PNG or WebP.' });
    const updated = await db.update(users).set({ avatar: body.data.avatar }).where(eq(users.id, body.data.pilotId)).returning({ id: users.id });
    if (updated.length === 0) return reply.code(404).send({ error: 'Unknown pilot' });
    return { ok: true };
  });

  app.get<{ Params: { id: string } }>('/pilots/:id', async (req, reply): Promise<ProfileResponse | void> => {
    const id = pilotId.safeParse(req.params.id);
    if (!id.success) return reply.code(400).send({ error: 'Invalid pilot id' });
    const u = await pilot(id.data);
    if (!u) return reply.code(404).send({ error: 'Unknown pilot' });
    const [c] = await db.select({ n: count() }).from(catches).where(eq(catches.userId, u.id));
    return { id: u.id, displayName: u.displayName, avatar: u.avatar, verifiedXp: u.xp, verifiedCatches: c?.n ?? 0, joinedAt: u.createdAt.toISOString() };
  });
};
