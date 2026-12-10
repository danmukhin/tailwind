import dns from 'node:dns';
import cors from '@fastify/cors';
import { createDb } from '@tw/db';
import Fastify from 'fastify';
import { Redis } from 'ioredis';
import { config } from './config.ts';
import { aircraftRoutes } from './routes/aircraft.ts';
import { goalRoutes } from './routes/goals.ts';
import { alertRoutes } from './routes/alerts.ts';
import { landmarkRoutes } from './routes/landmarks.ts';
import { liveRoutes } from './routes/live.ts';
import { photoRoutes } from './routes/photos.ts';
import { pilotRoutes } from './routes/pilots.ts';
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
// The public link while `npm run share` is running (null otherwise), for the Invite friends screen.
app.get('/api/share', async () => ({ url: await redis.get('share:url') }));
await app.register(liveRoutes, { prefix: '/api', db, redis });
await app.register(statsRoutes, { prefix: '/api', db });
await app.register(aircraftRoutes, { prefix: '/api', db, redis });
await app.register(pilotRoutes, { prefix: '/api', db, redis });
await app.register(alertRoutes, { prefix: '/api', db, redis });
await app.register(landmarkRoutes, { prefix: '/api', redis });
await app.register(zoneRoutes, { prefix: '/api', db, redis });
await app.register(goalRoutes, { prefix: '/api', db });
await app.register(photoRoutes, { prefix: '/api' });

app.addHook('onClose', async () => {
  redis.disconnect();
  await close();
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => void app.close().then(() => process.exit(0)));
}

await app.listen({ port: config.API_PORT, host: '0.0.0.0' });
