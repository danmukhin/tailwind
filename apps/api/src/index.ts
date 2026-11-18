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
import { pilotRoutes } from './routes/pilots.ts';
import { skyRoutes } from './routes/sky.ts';
import { spotterRoutes } from './routes/spotter.ts';
import { guideRoutes } from './routes/guide.ts';
import { statsRoutes } from './routes/stats.ts';
import { zoneRoutes } from './routes/zones.ts';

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
await app.register(goalRoutes, { prefix: '/api', db, redis });
await app.register(skyRoutes, { prefix: '/api', db, redis });
await app.register(spotterRoutes, { prefix: '/api', db, redis });
await app.register(guideRoutes, { prefix: '/api', db });

app.addHook('onClose', async () => {
  redis.disconnect();
  await close();
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => void app.close().then(() => process.exit(0)));
}

await app.listen({ port: config.API_PORT, host: '0.0.0.0' });
