import { createHash } from 'node:crypto';
import { users, type Db } from '@tw/db';
import { CHAT_MAX_LENGTH, CHAT_WINDOW_MS, rankFor, type ChatAuthor, type ChatMessage, type ChatResponse } from '@tw/shared';
import { eq, inArray } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import type { Redis } from 'ioredis';
import { z } from 'zod';

/**
 * Global chat (2026-12-13). Messages live in Redis under one key per 6-hour window (00, 06, 12, 18
 * UTC), so at each boundary everyone reads a fresh, empty key and the old one expires on its own.
 * Nothing is kept in Postgres. Pilots are rate limited and lines are capped at CHAT_MAX_LENGTH.
 */
const KEEP = 150;

interface Stored {
  id: number;
  uid: string;
  text: string;
  at: string;
}

const windowOf = (now: number) => Math.floor(now / CHAT_WINDOW_MS);
const keyOf = (w: number) => `chat:w:${w}`;
/** A stable public key for a pilot: the pilot id itself signs a pilot in, so it never leaves. */
const authorKey = (uid: string) => createHash('sha256').update(`chat:${uid}`).digest('hex').slice(0, 12);

/** One line of text: no control characters, runs of spaces and line breaks become one space. */
function clean(text: string) {
  return text
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const postSchema = z.object({ pilotId: z.string().uuid(), text: z.string().max(CHAT_MAX_LENGTH * 2) });

export const chatRoutes: FastifyPluginAsync<{ db: Db; redis: Redis }> = async (app, { db, redis }) => {
  app.get<{ Querystring: { pilotId?: string; since?: string } }>('/chat', async (req): Promise<ChatResponse> => {
    const now = Date.now();
    const w = windowOf(now);
    const clearsAt = new Date((w + 1) * CHAT_WINDOW_MS).toISOString();
    const raw = await redis.lrange(keyOf(w), 0, -1);
    const stored = raw.flatMap((r) => {
      try {
        return [JSON.parse(r) as Stored];
      } catch {
        return [];
      }
    });
    const latest = stored.at(-1)?.id ?? 0;
    if (req.query.since !== undefined && Number(req.query.since) === latest) {
      return { messages: [], authors: {}, clearsAt, latest, unchanged: true };
    }

    const uids = [...new Set(stored.map((m) => m.uid))];
    const people = uids.length
      ? await db.select({ id: users.id, name: users.displayName, avatar: users.avatar, xp: users.xp }).from(users).where(inArray(users.id, uids))
      : [];
    const authors: Record<string, ChatAuthor> = {};
    for (const p of people) {
      authors[authorKey(p.id)] = { name: p.name ?? `Pilot ${p.id.slice(0, 4).toUpperCase()}`, avatar: p.avatar, level: rankFor(p.xp).level };
    }
    const me = req.query.pilotId;
    const messages: ChatMessage[] = stored.map((m) => ({ id: m.id, author: authorKey(m.uid), text: m.text, at: m.at, mine: m.uid === me }));
    return { messages, authors, clearsAt, latest };
  });

  app.post('/chat', async (req, reply) => {
    const parsed = postSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'That message could not be sent.' });
    const { pilotId } = parsed.data;
    const text = clean(parsed.data.text);
    if (!text) return reply.code(400).send({ error: 'Write something first.' });
    if (text.length > CHAT_MAX_LENGTH) return reply.code(400).send({ error: `Keep it under ${CHAT_MAX_LENGTH} characters.` });

    const [pilot] = await db.select({ id: users.id }).from(users).where(eq(users.id, pilotId));
    if (!pilot) return reply.code(403).send({ error: 'Pick a pilot name first.' });

    // At most one message every 1.5 s, and 12 a minute.
    const gap = await redis.set(`chat:gap:${pilotId}`, '1', 'PX', 1500, 'NX');
    if (gap !== 'OK') return reply.code(429).send({ error: 'Slow down a little.' });
    const minuteKey = `chat:min:${pilotId}:${Math.floor(Date.now() / 60_000)}`;
    const inMinute = await redis.incr(minuteKey);
    if (inMinute === 1) await redis.expire(minuteKey, 70);
    if (inMinute > 12) return reply.code(429).send({ error: 'Slow down a little.' });

    const now = Date.now();
    const w = windowOf(now);
    const id = await redis.incr('chat:seq');
    const message: Stored = { id, uid: pilotId, text, at: new Date(now).toISOString() };
    await redis
      .multi()
      .rpush(keyOf(w), JSON.stringify(message))
      .ltrim(keyOf(w), -KEEP, -1)
      // Gone a little after its window ends (readers already moved on at the boundary).
      .pexpireat(keyOf(w), (w + 1) * CHAT_WINDOW_MS + 60_000)
      .exec();
    return { ok: true, id };
  });
};
