import { REDIS_KEYS, type LiveAircraft, type LiveSnapshot } from '@tw/shared';
import type { Redis } from 'ioredis';

/** Latest live snapshot written by the collector, or null if it isn't running. */
export async function readSnapshot(redis: Redis): Promise<LiveSnapshot | null> {
  const raw = await redis.get(REDIS_KEYS.liveSnapshot);
  return raw ? (JSON.parse(raw) as LiveSnapshot) : null;
}

export async function findLive(redis: Redis, hex: string): Promise<LiveAircraft | null> {
  const snap = await readSnapshot(redis);
  return snap?.aircraft.find((a) => a.hex === hex) ?? null;
}
