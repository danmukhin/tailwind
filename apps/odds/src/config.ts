import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import { z } from 'zod';

// Load .env from the repo root regardless of where the process was started.
loadEnv({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });

export const config = z
  .object({
    DATABASE_URL: z.string().default('postgres://tailwind:tailwind@localhost:5432/tailwind'),
  })
  .parse(process.env);

/** Where the BTS monthly zips are downloaded (gitignored). */
export const BTS_DIR = fileURLToPath(new URL('../../../data/bts/', import.meta.url));
