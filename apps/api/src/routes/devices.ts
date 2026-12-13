import { aircraft, airlines, catches, registry, users, type Db } from '@tw/db';
import { aircraftTypeName, type LinkCodeResponse, type LinkResponse, type PilotCatch, type RarityTier } from '@tw/shared';
import { randomInt } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import type { Redis } from 'ioredis';
import { z } from 'zod';

/**
 * Playing on more than one device (2026-12-13, the user: "i want to be able to play on my phone with
 * the same stuff im playing on my computer"). There are no accounts: a pilot is a random id kept in
 * the browser. A signed-in device makes a one-time code (10 minutes, single use, kept in Redis); the
 * new device trades it for the pilot id and becomes you. The hangar then fills from the server's
 * catches, so every device shows the same cards.
 */
const CODE_TTL_S = 10 * 60;
/** No 0/O, 1/I/L: easy to read off a screen and type on a phone. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const codeKey = (code: string) => `link:${code}`;
const normalize = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '');

/**
 * Wrong codes, counted across everyone: a code is one of ~887 million and lives 10 minutes, and at
 * most 30 wrong guesses per 10 minutes are answered, so guessing one is hopeless.
 */
const misses: number[] = [];
const MAX_MISSES = 30;
const MISS_WINDOW_MS = 10 * 60_000;

export const deviceRoutes: FastifyPluginAsync<{ db: Db; redis: Redis }> = async (app, { db, redis }) => {
  app.post('/pilots/link-code', async (req, reply): Promise<LinkCodeResponse | void> => {
    const body = z.object({ pilotId: z.string().uuid() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid request' });
    const [u] = await db.select({ id: users.id }).from(users).where(eq(users.id, body.data.pilotId));
    if (!u) return reply.code(404).send({ error: 'Unknown pilot' });
    const code = Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    await redis.set(codeKey(code), u.id, 'EX', CODE_TTL_S);
    return { code: `${code.slice(0, 3)}-${code.slice(3)}`, expiresAt: new Date(Date.now() + CODE_TTL_S * 1000).toISOString() };
  });

  app.post('/pilots/link', async (req, reply): Promise<LinkResponse | void> => {
    const body = z.object({ code: z.string().max(20) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: 'Enter the code from your other device.' });
    const now = Date.now();
    while (misses.length && now - misses[0]! > MISS_WINDOW_MS) misses.shift();
    if (misses.length >= MAX_MISSES) return reply.code(429).send({ error: 'Too many wrong codes. Try again in a few minutes.' });
    // GETDEL: a code works once.
    const id = await redis.getdel(codeKey(normalize(body.data.code)));
    if (!id) {
      misses.push(now);
      return reply.code(404).send({ error: 'That code didn’t work. It may have expired: make a new one on your other device.' });
    }
    const [u] = await db.select({ id: users.id, displayName: users.displayName }).from(users).where(eq(users.id, id));
    if (!u) return reply.code(404).send({ error: 'That pilot no longer exists.' });
    return { pilotId: u.id, displayName: u.displayName };
  });

  app.get<{ Params: { id: string } }>('/pilots/:id/catches', async (req, reply): Promise<{ catches: PilotCatch[] } | void> => {
    const id = z.string().uuid().safeParse(req.params.id);
    if (!id.success) return reply.code(400).send({ error: 'Invalid pilot id' });
    const rows = await db
      .select({
        hex: catches.hex,
        callsign: catches.callsign,
        typeCode: catches.typeCode,
        airlineIcao: catches.airlineIcao,
        airlineName: airlines.name,
        registration: aircraft.registration,
        photoUrl: aircraft.photoLargeUrl,
        photoSmall: aircraft.photoUrl,
        photoCredit: aircraft.photoCredit,
        yearBuilt: registry.yearBuilt,
        tier: catches.tier,
        xp: catches.xpEarned,
        isRemote: catches.isRemote,
        caughtAt: catches.caughtAt,
      })
      .from(catches)
      .leftJoin(aircraft, eq(aircraft.hex, catches.hex))
      .leftJoin(airlines, eq(airlines.icao, catches.airlineIcao))
      .leftJoin(registry, eq(registry.hex, catches.hex))
      .where(eq(catches.userId, id.data))
      .orderBy(desc(catches.caughtAt));
    return {
      catches: rows.map(({ photoSmall, ...r }) => ({
        ...r,
        typeName: aircraftTypeName(r.typeCode),
        photoUrl: r.photoUrl ?? photoSmall,
        tier: r.tier as RarityTier,
        caughtAt: r.caughtAt.getTime(),
      })),
    };
  });
};
