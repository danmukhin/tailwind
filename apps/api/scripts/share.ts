// `npm run share`: opens a Cloudflare quick tunnel to the running app and publishes the link, so
// the app's "Invite friends" screen can show it (with a QR code). Ctrl+C stops sharing.
// Needs cloudflared (winget install --id Cloudflare.cloudflared) and `npm run dev` running.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { Redis } from 'ioredis';
import { config } from '../src/config.ts';

const SHARE_KEY = 'share:url';
const WEB = 'http://localhost:5173';

const up = await fetch(WEB).then(
  () => true,
  () => false,
);
if (!up) {
  console.error(`\nTailwind isn't running at ${WEB}. Start it first with:  npm run dev\n`);
  process.exit(1);
}

const redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: 2 });
// Terminals opened before cloudflared was installed don't have it on PATH yet, so also look in
// the places winget's installer puts it.
const CLOUDFLARED =
  ['C:/Program Files (x86)/cloudflared/cloudflared.exe', 'C:/Program Files/cloudflared/cloudflared.exe'].find((p) => existsSync(p)) ??
  'cloudflared';
const tunnel = spawn(CLOUDFLARED, ['tunnel', '--no-autoupdate', '--url', WEB], { stdio: ['ignore', 'pipe', 'pipe'] });

tunnel.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'ENOENT') {
    console.error('\ncloudflared isn\'t installed. Install it once with:\n\n  winget install --id Cloudflare.cloudflared\n\nthen open a new terminal and run  npm run share  again.\n');
  } else console.error(err);
  void stop(1);
});

let shared = false;
const onOutput = (chunk: Buffer) => {
  const url = chunk.toString().match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0];
  if (!url || shared) return;
  shared = true;
  void redis.set(SHARE_KEY, url);
  console.log(`\n  Sharing Tailwind at:\n\n    ${url}\n\n  Send that link to friends, or open "Invite friends" in the app for a QR code.`);
  console.log('  It works while this window and npm run dev are running. Ctrl+C stops sharing.\n');
};
tunnel.stdout.on('data', onOutput);
tunnel.stderr.on('data', onOutput);
tunnel.on('exit', () => void stop(0));

async function stop(code: number) {
  await redis.del(SHARE_KEY).catch(() => {});
  redis.disconnect();
  if (!tunnel.killed) tunnel.kill();
  process.exit(code);
}
process.on('SIGINT', () => void stop(0));
process.on('SIGTERM', () => void stop(0));
