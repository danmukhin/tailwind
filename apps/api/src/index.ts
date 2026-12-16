import dns from 'node:dns';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import cors from '@fastify/cors';
import { createDb } from '@tw/db';
import { REDIS_KEYS } from '@tw/shared';
import Fastify from 'fastify';
import { Redis } from 'ioredis';
import { config } from './config.ts';
import { aircraftRoutes } from './routes/aircraft.ts';
import { alertRoutes } from './routes/alerts.ts';
import { landmarkRoutes } from './routes/landmarks.ts';
import { logbookRoutes } from './routes/logbook.ts';
import { liveRoutes } from './routes/live.ts';
import { photoRoutes } from './routes/photos.ts';
import { deviceRoutes } from './routes/devices.ts';
import { airportRoutes } from './routes/airport.ts';
import { chatRoutes } from './routes/chat.ts';
import { pilotRoutes } from './routes/pilots.ts';
import { markOldWobblesOnce, perkRoutes, resetPerksOnce } from './perks.ts';
import { statsRoutes } from './routes/stats.ts';
import { zoneRoutes } from './routes/zones.ts';

// Some image and data hosts publish an IPv6 address first; on networks where IPv6 doesn't route,
// Node's fetch waits 10 s on it and fails. Try IPv4 first.
dns.setDefaultResultOrder('ipv4first');

const app = Fastify({ logger: { level: 'info' } });
const { db, close } = createDb(config.DATABASE_URL);
const redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: 2 });

await app.register(cors, { origin: config.CORS_ORIGINS.split(',') });

app.get('/api/health', async () => ({ ok: true }));
// Is live plane data coming in? Up when there's a snapshot (it expires a minute after the last
// good poll) or the collector says it's idle (nobody has the app open, so it polls nothing).
// Down when the collector has stopped (its health key expired) or every area is failing.
// The web app checks this for its outage banner.
app.get('/api/status', async () => {
  const [snapshot, health] = await Promise.all([
    redis.exists(REDIS_KEYS.liveSnapshot).catch(() => 0),
    redis.get(REDIS_KEYS.collectorHealth).catch(() => null),
  ]);
  return { collectorOnline: health !== 'failing' && (snapshot === 1 || health === 'idle') };
});
// The public link while `npm run share` is running (null otherwise), for the Invite friends screen.
app.get('/api/share', async () => ({ url: await redis.get('share:url') }));
await app.register(liveRoutes, { prefix: '/api', db, redis });
await app.register(statsRoutes, { prefix: '/api', db });
await app.register(aircraftRoutes, { prefix: '/api', db, redis });
await app.register(pilotRoutes, { prefix: '/api', db, redis });
await app.register(perkRoutes, { prefix: '/api', db });
await app.register(logbookRoutes, { prefix: '/api', db });
// One perk per record (2026-12-14): clear the old perks' uses once, keeping the XP they paid.
await resetPerksOnce(db).catch((err: unknown) => app.log.warn({ err }, 'perk reset failed'));
await markOldWobblesOnce(db).catch((err: unknown) => app.log.warn({ err }, 'wobble stakes mark failed'));
await app.register(deviceRoutes, { prefix: '/api', db, redis });
await app.register(airportRoutes, { prefix: '/api', db });
await app.register(chatRoutes, { prefix: '/api', db, redis });
await app.register(alertRoutes, { prefix: '/api', db, redis });
await app.register(landmarkRoutes, { prefix: '/api', redis });
await app.register(zoneRoutes, { prefix: '/api', db, redis });
await app.register(photoRoutes, { prefix: '/api' });

// In production the API also serves the built website (apps/web/dist, from `npm run build -w
// @tw/web`), so the browser talks to one origin just like the dev proxy. In dev there's no build,
// and Vite serves the site as before.
const WEB_DIST = fileURLToPath(new URL('../../web/dist/', import.meta.url));
if (existsSync(`${WEB_DIST}index.html`)) {
  await app.register(fastifyStatic, {
    root: WEB_DIST,
    wildcard: false,
    // Vite names built files by content hash, so they never change; the page itself always reloads.
    setHeaders: (res, path) => {
      res.setHeader('Cache-Control', path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  });
  // Pages like /map or /ride/abc123 are routes inside the app: send the page and let React pick.
  app.setNotFoundHandler((req, reply) => {
    if (req.method === 'GET' && !req.url.startsWith('/api')) return reply.header('Cache-Control', 'no-cache').sendFile('index.html');
    return reply.code(404).send({ error: 'Not found' });
  });
}

app.addHook('onClose', async () => {
  redis.disconnect();
  await close();
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => void app.close().then(() => process.exit(0)));
}

await app.listen({ port: config.API_PORT, host: '0.0.0.0' });
