import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { config } from '../config.ts';

/**
 * Passes a Planespotters thumbnail through to the web app (GET /api/photo?url=…), only so the
 * browser may read its pixels: Planespotters' image server sends no CORS header, so a canvas can't
 * look at a photo loaded from it directly. The web app uses this once per photo to find which way
 * the plane faces (lib/noseSide.ts) and still shows the photo itself straight from Planespotters.
 * Only Planespotters' thumbnail host is allowed. A few hundred recent photos are kept in memory so
 * a photo is fetched from Planespotters at most once per run.
 */
const querySchema = z.object({ url: z.string().url() });
const HOST = 't.plnspttrs.net';
const MAX_KEPT = 300;
const MAX_BYTES = 400_000;
const kept = new Map<string, Buffer>();

export const photoRoutes: FastifyPluginAsync = async (app) => {
  app.get('/photo', async (req, reply) => {
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: 'url required' });
    const url = new URL(parsed.data.url);
    if (url.protocol !== 'https:' || url.hostname !== HOST) return reply.code(400).send({ error: 'not a Planespotters thumbnail' });

    let body = kept.get(url.href);
    if (!body) {
      const res = await fetch(url, { headers: { 'User-Agent': config.PLANESPOTTERS_USER_AGENT } });
      if (!res.ok) return reply.code(502).send({ error: `photo server said ${res.status}` });
      body = Buffer.from(await res.arrayBuffer());
      if (body.length > MAX_BYTES) return reply.code(502).send({ error: 'photo too large' });
      kept.set(url.href, body);
      if (kept.size > MAX_KEPT) kept.delete(kept.keys().next().value!);
    }
    return reply.header('Content-Type', 'image/jpeg').header('Cache-Control', 'private, max-age=86400').send(body);
  });
};
