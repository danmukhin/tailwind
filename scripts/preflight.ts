/**
 * Runs before `npm run dev` (and as `npm run setup`) so a fresh clone needs only
 * `npm install` + `npm run dev`:
 *   1. Postgres and Redis reachable? If not, and they're meant to be local, start them
 *      with `docker compose up -d --wait`. Explains what to do if Docker is missing or closed.
 *   2. Tables there? If not (a brand-new database), create them with `npm run db:push`.
 */
import { spawnSync } from 'node:child_process';
import { connect } from 'node:net';
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import postgres from 'postgres';

loadEnv({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DATABASE_URL = process.env.DATABASE_URL || 'postgres://tailwind:tailwind@localhost:5432/tailwind';
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

const services = [
  { name: 'Postgres', url: new URL(DATABASE_URL), port: 5432 },
  { name: 'Redis', url: new URL(REDIS_URL), port: 6379 },
];
const isLocal = (u: URL) => ['localhost', '127.0.0.1', '::1', '[::1]'].includes(u.hostname);

function reachable(url: URL, fallbackPort: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: url.hostname.replace(/^\[|\]$/g, ''), port: Number(url.port) || fallbackPort });
    const done = (ok: boolean) => { socket.destroy(); resolve(ok); };
    socket.setTimeout(1500, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

async function down() {
  const result = await Promise.all(services.map(async (s) => ((await reachable(s.url, s.port)) ? null : s)));
  return result.filter((s) => s !== null);
}

function fail(lines: string[]): never {
  console.error(['', 'Tailwind could not start:', ...lines.map((l) => `  ${l}`), ''].join('\n'));
  process.exit(1);
}

// npm is a .cmd script on Windows, so it runs through a shell as one command line (the args here
// are fixed strings); docker is a real program and runs directly.
const run = (cmd: string, args: string[]) =>
  cmd === 'npm' && process.platform === 'win32'
    ? spawnSync([cmd, ...args].join(' '), { cwd: ROOT, stdio: 'inherit', shell: true })
    : spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit' });

// 1. Database + cache
let missing = await down();
if (missing.length > 0) {
  const names = missing.map((s) => s.name).join(' and ');
  const isnt = missing.length > 1 ? "aren't" : "isn't";
  if (!missing.every((s) => isLocal(s.url))) {
    fail([`${names} ${isnt} reachable at the address in .env.`, 'Check DATABASE_URL and REDIS_URL.']);
  }
  const docker = spawnSync('docker', ['info'], { stdio: 'ignore' });
  if (docker.error || docker.status === null) {
    fail([
      `${names} ${isnt} running, and Docker isn't installed.`,
      'Install Docker Desktop (https://www.docker.com/products/docker-desktop/), open it,',
      'then run `npm run dev` again.',
    ]);
  }
  if (docker.status !== 0) {
    fail([`${names} ${isnt} running, and Docker isn't open yet.`, 'Open Docker Desktop, wait until it says it is running, then run `npm run dev` again.']);
  }
  console.log(`Starting ${names} with Docker (the first time downloads them, about a minute)...`);
  if (run('docker', ['compose', 'up', '-d', '--wait']).status !== 0) {
    fail([
      'Docker could not start Postgres and Redis.',
      'If another Postgres or Redis already uses port 5432 or 6379, stop it and try again.',
    ]);
  }
  missing = await down();
  if (missing.length > 0) fail([`${names} still ${isnt} reachable after starting Docker.`]);
}

// 2. Tables (a brand-new database has none)
const sql = postgres(DATABASE_URL, { max: 1, onnotice: () => {} });
let hasTables = false;
try {
  const [row] = await sql<{ t: string | null }[]>`select to_regclass('public.users')::text as t`;
  hasTables = row?.t != null;
} catch (err) {
  fail([`Could not read the database: ${(err as Error).message}`]);
} finally {
  await sql.end();
}
if (!hasTables) {
  console.log('Creating the database tables (first run only)...');
  if (run('npm', ['run', 'db:push']).status !== 0) fail(['Creating the tables failed; see the messages above.']);
}

console.log('Postgres and Redis are ready.');
