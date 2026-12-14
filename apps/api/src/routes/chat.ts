import { createHash } from 'node:crypto';
import { aircraft, airlines, catches, users, type Db } from '@tw/db';
import {
  aircraftTypeName,
  CHAT_MAX_LENGTH,
  CHAT_REACTIONS,
  CHAT_TTL_MS,
  rankFor,
  type ChatAuthor,
  type ChatMessage,
  type ChatPlane,
  type ChatReaction,
  type ChatResponse,
  type RarityTier,
  type ShareableCatch,
} from '@tw/shared';
import { and, desc, eq, inArray } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import type { Redis } from 'ioredis';
import { z } from 'zod';

/**
 * Global chat (2026-12-13). Messages live only in Redis, in one sorted set scored by send time: each
 * one is dropped 6 hours after it was sent (rolling), and the set itself expires 6 hours after the
 * last message. Nothing is kept in Postgres. A message can carry one of the sender's catches, checked
 * here against their own catches, with a fun line if they didn't write one.
 *
 * Reactions (2026-12-13): one hash per message, `chat:react:<id>`, a field per reaction and reactor
 * (`<emoji index>:<author key>`), set to expire with its message. `chat:rev` goes up with every
 * message and reaction, so a poll can be answered "unchanged" when nothing at all has changed.
 */
const LOG = 'chat:log';
const REV = 'chat:rev';
const reactKey = (id: number) => `chat:react:${id}`;
const KEEP = 150;

interface Stored {
  id: number;
  uid: string;
  text: string;
  plane: ChatPlane | null;
  at: string;
}

/** A stable public key for a pilot: the pilot id itself signs a pilot in, so it never leaves. */
const authorKey = (uid: string) => createHash('sha256').update(`chat:${uid}`).digest('hex').slice(0, 12);

/** One line of text: no control characters, runs of spaces and line breaks become one space. */
function clean(text: string) {
  return text
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** What goes with a shared catch when the pilot didn't write anything. {p} is the plane. */
const FUN_LINES: Record<RarityTier, string[]> = {
  common: ['Another {p} for the hangar. Every collection starts somewhere.', 'Bagged a {p}. Steady as she goes.', 'Just caught a {p}. Bread and butter.'],
  uncommon: ['Ooh, a {p}. You don\'t see those every day.', 'Caught a {p}. Getting warmer.', 'A {p} just flew into my hangar.'],
  rare: ['Rare one! A {p}, and it\'s mine.', 'Look what I found: a {p}. Rare!', 'Snagged a rare {p}. Not bad for a Tuesday.'],
  epic: ['EPIC catch: a {p}. Try and top that.', 'A {p}! My hands are still shaking.', 'Epic {p} in the bag. Who\'s next?'],
  legendary: ['LEGENDARY. A {p}. I\'m framing this one.', 'I just caught a {p}. Legendary. Bow down.', 'A legendary {p}! Somebody pinch me.'],
};

const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]!;
const planeName = (p: ChatPlane) => `${p.airlineName ? `${p.airlineName.split(' ')[0]} ` : ''}${p.typeName}`;

const postSchema = z.object({
  pilotId: z.string().uuid(),
  text: z.string().max(CHAT_MAX_LENGTH * 2).default(''),
  catchId: z.number().int().positive().optional(),
});

export const chatRoutes: FastifyPluginAsync<{ db: Db; redis: Redis }> = async (app, { db, redis }) => {
  /** The pilot's latest catches with the plane, rarity and photo. */
  const catchesOf = (pilotId: string, ids?: number[]) =>
    db
      .select({
        catchId: catches.id,
        callsign: catches.callsign,
        typeCode: catches.typeCode,
        airlineName: airlines.name,
        tier: catches.tier,
        caughtAt: catches.caughtAt,
        photoUrl: aircraft.photoLargeUrl,
        photoSmall: aircraft.photoUrl,
        photoCredit: aircraft.photoCredit,
      })
      .from(catches)
      .leftJoin(aircraft, eq(aircraft.hex, catches.hex))
      .leftJoin(airlines, eq(airlines.icao, catches.airlineIcao))
      .where(ids ? and(eq(catches.userId, pilotId), inArray(catches.id, ids)) : eq(catches.userId, pilotId))
      .orderBy(desc(catches.caughtAt))
      .limit(5)
      .then((rows) =>
        rows.map(
          (r): ShareableCatch => ({
            catchId: r.catchId,
            caughtAt: r.caughtAt.toISOString(),
            callsign: r.callsign,
            typeName: aircraftTypeName(r.typeCode),
            airlineName: r.airlineName,
            tier: r.tier as RarityTier,
            photo: r.photoSmall || r.photoUrl ? { url: (r.photoSmall ?? r.photoUrl)!, credit: r.photoCredit } : null,
          }),
        ),
      );

  app.get<{ Querystring: { pilotId?: string; since?: string } }>('/chat', async (req): Promise<ChatResponse> => {
    const now = Date.now();
    await redis.zremrangebyscore(LOG, '-inf', now - CHAT_TTL_MS);
    const raw = await redis.zrange(LOG, 0, -1);
    const stored = raw.flatMap((r) => {
      try {
        return [JSON.parse(r) as Stored];
      } catch {
        return [];
      }
    });
    const latest = stored.at(-1)?.id ?? 0;
    const rev = Number(await redis.get(REV)) || 0;
    // The browser drops messages past 6 hours itself, so only changes matter here.
    if (req.query.since !== undefined && Number(req.query.since) === rev) {
      return { messages: [], authors: {}, latest, rev, unchanged: true };
    }
    const reactRows = stored.length
      ? ((await stored.reduce((p, m) => p.hgetall(reactKey(m.id)), redis.pipeline()).exec()) ?? [])
      : [];

    const uids = [...new Set(stored.map((m) => m.uid))];
    const people = uids.length
      ? await db.select({ id: users.id, name: users.displayName, avatar: users.avatar, xp: users.xp }).from(users).where(inArray(users.id, uids))
      : [];
    const authors: Record<string, ChatAuthor> = {};
    for (const p of people) {
      authors[authorKey(p.id)] = { name: p.name ?? `Pilot ${p.id.slice(0, 4).toUpperCase()}`, avatar: p.avatar, level: rankFor(p.xp).level };
    }
    const me = req.query.pilotId;
    const meKey = me ? authorKey(me) : null;
    const messages: ChatMessage[] = stored.map((m, i) => {
      const fields = Object.keys((reactRows[i]?.[1] as Record<string, string> | null) ?? {});
      const reactions: ChatReaction[] = CHAT_REACTIONS.flatMap((emoji, k) => {
        const who = fields.filter((f) => f.startsWith(`${k}:`));
        return who.length ? [{ emoji, count: who.length, mine: meKey != null && who.includes(`${k}:${meKey}`) }] : [];
      });
      return { id: m.id, author: authorKey(m.uid), text: m.text, plane: m.plane ?? null, at: m.at, mine: m.uid === me, reactions };
    });
    return { messages, authors, latest, rev };
  });

  /** Your latest catches, to pick one to share. */
  app.get<{ Querystring: { pilotId?: string } }>('/chat/catches', async (req, reply): Promise<{ catches: ShareableCatch[] } | void> => {
    const id = z.string().uuid().safeParse(req.query.pilotId);
    if (!id.success) return reply.code(400).send({ error: 'Invalid pilot id' });
    return { catches: await catchesOf(id.data) };
  });

  app.post('/chat', async (req, reply) => {
    const parsed = postSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'That message could not be sent.' });
    const { pilotId, catchId } = parsed.data;
    let text = clean(parsed.data.text);
    if (!text && !catchId) return reply.code(400).send({ error: 'Write something first.' });
    if (text.length > CHAT_MAX_LENGTH) return reply.code(400).send({ error: `Keep it under ${CHAT_MAX_LENGTH} characters.` });

    const [pilot] = await db.select({ id: users.id }).from(users).where(eq(users.id, pilotId));
    if (!pilot) return reply.code(403).send({ error: 'Pick a pilot name first.' });

    // No cooldown (the user asked, 2026-12-13); just a cap against a stuck key or a runaway script.
    const minuteKey = `chat:min:${pilotId}:${Math.floor(Date.now() / 60_000)}`;
    const inMinute = await redis.incr(minuteKey);
    if (inMinute === 1) await redis.expire(minuteKey, 70);
    if (inMinute > 40) return reply.code(429).send({ error: 'Whoa, that\'s a lot of messages. Give it a minute.' });

    let plane: ChatPlane | null = null;
    if (catchId) {
      const [found] = await catchesOf(pilotId, [catchId]);
      if (!found) return reply.code(404).send({ error: 'That catch isn\'t in your hangar.' });
      const { catchId: _id, caughtAt: _at, ...rest } = found;
      plane = rest;
      if (!text) text = pick(FUN_LINES[plane.tier]).replace('{p}', planeName(plane));
    }

    const now = Date.now();
    const id = await redis.incr('chat:seq');
    const message: Stored = { id, uid: pilotId, text, plane, at: new Date(now).toISOString() };
    await redis
      .multi()
      .zadd(LOG, now, JSON.stringify(message))
      .zremrangebyscore(LOG, '-inf', now - CHAT_TTL_MS)
      .zremrangebyrank(LOG, 0, -(KEEP + 1))
      .pexpire(LOG, CHAT_TTL_MS)
      .incr(REV)
      .exec();
    return { ok: true, id };
  });

  /** Put a reaction on someone else's message, or take yours back (a toggle). */
  app.post('/chat/react', async (req, reply) => {
    const parsed = z
      .object({ pilotId: z.string().uuid(), id: z.number().int().positive(), emoji: z.enum(CHAT_REACTIONS) })
      .safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'That reaction didn\'t work.' });
    const { pilotId, id, emoji } = parsed.data;
    const [pilot] = await db.select({ id: users.id }).from(users).where(eq(users.id, pilotId));
    if (!pilot) return reply.code(403).send({ error: 'Pick a pilot name first.' });

    const minuteKey = `chat:rmin:${pilotId}:${Math.floor(Date.now() / 60_000)}`;
    const inMinute = await redis.incr(minuteKey);
    if (inMinute === 1) await redis.expire(minuteKey, 70);
    if (inMinute > 120) return reply.code(429).send({ error: 'Easy on the reactions. Give it a minute.' });

    const message = (await redis.zrange(LOG, 0, -1)).flatMap((r) => {
      try {
        const m = JSON.parse(r) as Stored;
        return m.id === id ? [m] : [];
      } catch {
        return [];
      }
    })[0];
    if (!message) return reply.code(404).send({ error: 'That message is gone.' });
    if (message.uid === pilotId) return reply.code(409).send({ error: 'React to other pilots\' messages.' });

    const key = reactKey(id);
    const field = `${CHAT_REACTIONS.indexOf(emoji)}:${authorKey(pilotId)}`;
    const added = await redis.hsetnx(key, field, '1');
    if (!added) await redis.hdel(key, field);
    await redis.multi().pexpireat(key, Date.parse(message.at) + CHAT_TTL_MS).incr(REV).exec();
    return { ok: true, on: added === 1 };
  });
};
