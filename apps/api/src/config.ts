import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

loadEnv({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });

const schema = z.object({
  DATABASE_URL: z.string().default('postgres://tailwind:tailwind@localhost:5432/tailwind'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  API_PORT: z.coerce.number().default(3001),
  REGION_TZ: z.string().default('America/Chicago'),
  /** Comma-separated origins allowed to call the API (the web app). */
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  /** Wikipedia asks API clients for a descriptive User-Agent; add a contact URL here if you have one. */
  WIKI_USER_AGENT: z.string().default('Tailwind-student-project/0.1 (CSE2004 class project)'),
  /** Planespotters asks for a contact in the User-Agent; the project's repo is the default one. */
  PLANESPOTTERS_USER_AGENT: z.string().default('Tailwind-student-project/0.1 (+https://github.com/danmukhin/tailwind)'),
});

export const config = schema.parse(process.env);
