import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

// Load .env from the repo root regardless of where the process was started.
loadEnv({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });

const schema = z.object({
  DATABASE_URL: z.string().default('postgres://tailwind:tailwind@localhost:5432/tailwind'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  REGION_LAT: z.coerce.number().default(38.7487),
  REGION_LON: z.coerce.number().default(-90.37),
  REGION_RADIUS_NM: z.coerce.number().min(1).max(250).default(250),
  REGION_TZ: z.string().default('America/Chicago'),
  POLL_INTERVAL_MS: z.coerce.number().min(5000).default(10000),
  /** Planespotters requires a contact in the User-Agent; the project's repo is the default one.
   *  Set it to an empty value in .env to skip photo lookups. */
  PLANESPOTTERS_USER_AGENT: z.string().optional().default('Tailwind-student-project/0.1 (+https://github.com/danmukhin/tailwind)'),
});

export const config = schema.parse(process.env);
export type Config = typeof config;

export const USER_AGENT = 'Tailwind-student-project/0.1';
