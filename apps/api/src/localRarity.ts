import { areaSightings, type Db } from '@tw/db';
import {
  areaFor,
  areaKey,
  estimateTier,
  LOCAL_MIN_DAYS,
  LOCAL_WINDOW_DAYS,
  localDate,
  localTier,
  type RarityTier,
} from '@tw/shared';
import { countDistinct, gte, inArray, sql } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import { config } from './config.ts';
import { readSnapshot } from './snapshot.ts';

/**
 * Local rarity on the API side (see `localTier` in @tw/shared): how often each watched area sees
 * every type + airline combo, cached for a quarter of an hour per area, and one function that
 * every endpoint uses to give a plane its tier, so the card, the alert and the catch always agree.
 */

const REFRESH_MS = 15 * 60_000;
type AreaCounts = { at: number; days: number; perDay: Map<string, number> };
const cache = new Map<string, AreaCounts>();

const combo = (typeCode: string | null, airlineIcao: string) => `${typeCode ?? ''}/${airlineIcao}`;

async function load(db: Db, keys: string[]) {
  const stale = keys.filter((k) => Date.now() - (cache.get(k)?.at ?? 0) > REFRESH_MS);
  if (stale.length === 0) return;
  const since = localDate(Date.now() - LOCAL_WINDOW_DAYS * 86_400_000, config.REGION_TZ);
  const where = sql`${inArray(areaSightings.area, stale)} and ${gte(areaSightings.day, since)}`;
  const [days, combos] = await Promise.all([
    db.select({ area: areaSightings.area, days: countDistinct(areaSightings.day) }).from(areaSightings).where(where).groupBy(areaSightings.area),
    db
      .select({ area: areaSightings.area, typeCode: areaSightings.typeCode, airlineIcao: areaSightings.airlineIcao, n: sql<number>`count(*)`.mapWith(Number) })
      .from(areaSightings)
      .where(where)
      .groupBy(areaSightings.area, areaSightings.typeCode, areaSightings.airlineIcao),
  ]);
  for (const key of stale) {
    const d = days.find((r) => r.area === key)?.days ?? 0;
    const perDay = new Map<string, number>();
    if (d > 0) for (const r of combos) if (r.area === key) perDay.set(combo(r.typeCode, r.airlineIcao), r.n / d);
    cache.set(key, { at: Date.now(), days: d, perDay });
  }
}

export type TierOf = (p: { typeCode: string | null; airlineIcao: string; lat: number; lon: number }) => RarityTier;

/**
 * A tier function for the current snapshot's areas. The rules' tier, made one or two steps more
 * common where that area sees the combo every day (once it has a few days of counts).
 */
export async function tierResolver(db: Db, redis: Redis): Promise<TierOf> {
  const areas = (await readSnapshot(redis))?.areas ?? [];
  try {
    await load(db, areas.map(areaKey));
  } catch {
    // Counts unavailable: the rules alone still give every plane a tier.
  }
  return (p) => {
    const base = estimateTier(p.typeCode, p.airlineIcao);
    const area = areaFor(areas, p.lat, p.lon);
    const counts = area ? cache.get(areaKey(area)) : undefined;
    if (!counts || counts.days < LOCAL_MIN_DAYS) return base;
    return localTier(base, counts.perDay.get(combo(p.typeCode, p.airlineIcao)));
  };
}
