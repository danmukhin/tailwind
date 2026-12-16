import { aircraft, airlines, routes, type Db } from '@tw/db';
import { haversineKm, type LiveAircraft } from '@tw/shared';
import { and, gt, isNotNull, eq, or } from 'drizzle-orm';
import type { Redis } from 'ioredis';
import { USER_AGENT, type Config } from './config.ts';

const ROUTE_TTL_MS = 7 * 24 * 3600 * 1000;
/** Airframes with no photo are looked up again after this long (new photos get uploaded). */
const NO_PHOTO_RECHECK_MS = 14 * 24 * 3600 * 1000;
/** Hexes the API asks for because someone is looking at them now; they go first. */
const PRIORITY_KEY = 'photo:priority';
/** Min gap between calls to each free API. */
const API_GAP_MS = 1_100;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Background enrichment: looks up routes (adsbdb) and photos (Planespotters)
 * for newly seen callsigns/airframes, one request at a time, and caches them in Postgres.
 */
export class Enricher {
  private knownRoutes = new Set<string>();
  private knownPhotos = new Set<string>();
  private routeQueue: string[] = [];
  private photoQueue: string[] = [];
  private running = false;

  constructor(
    private db: Db,
    private cfg: Config,
    private redis?: Redis,
  ) {}

  async init() {
    const since = new Date(Date.now() - ROUTE_TTL_MS);
    const cachedRoutes = await this.db
      .select({ callsign: routes.callsign })
      .from(routes)
      .where(gt(routes.fetchedAt, since));
    cachedRoutes.forEach((r) => this.knownRoutes.add(r.callsign));

    const checkedPhotos = await this.db
      .select({ hex: aircraft.hex })
      .from(aircraft)
      .where(
        and(
          isNotNull(aircraft.photoCheckedAt),
          or(isNotNull(aircraft.photoUrl), gt(aircraft.photoCheckedAt, new Date(Date.now() - NO_PHOTO_RECHECK_MS))),
        ),
      );
    checkedPhotos.forEach((a) => this.knownPhotos.add(a.hex));

    console.log(
      `[enrich] ${this.knownRoutes.size} cached routes, ${this.knownPhotos.size} airframes with photos checked`,
    );
  }

  /** Queue anything we haven't looked up yet. Cheap; call after every poll. */
  enqueue(planes: LiveAircraft[]) {
    // Closest planes first: those are the ones users see on the Nearby screen.
    const { REGION_LAT, REGION_LON } = this.cfg;
    const byDistance = [...planes].sort(
      (a, b) =>
        haversineKm(REGION_LAT, REGION_LON, a.lat, a.lon) - haversineKm(REGION_LAT, REGION_LON, b.lat, b.lon),
    );
    for (const p of byDistance) {
      if (!this.knownRoutes.has(p.callsign)) {
        this.knownRoutes.add(p.callsign);
        this.routeQueue.push(p.callsign);
      }
      if (this.cfg.PLANESPOTTERS_USER_AGENT && !this.knownPhotos.has(p.hex)) {
        this.knownPhotos.add(p.hex);
        this.photoQueue.push(p.hex);
      }
    }
    // Runs in the background: a failure here (a database or Redis hiccup) must not take the
    // collector down with it; the next poll starts the queue again.
    this.run().catch((e) => warn('queue', 'run', e));
  }

  get pending() {
    return { routes: this.routeQueue.length, photos: this.photoQueue.length };
  }

  private async run() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.routeQueue.length || this.photoQueue.length || (await this.priorityWaiting())) {
        const callsign = this.routeQueue.shift();
        const hex = (await this.nextPriority()) ?? this.photoQueue.shift();
        await Promise.all([
          callsign ? this.lookupRoute(callsign).catch((e) => warn('route', callsign, e)) : null,
          hex ? this.lookupPhoto(hex).catch((e) => warn('photo', hex, e)) : null,
        ]);
        await sleep(API_GAP_MS);
      }
    } finally {
      this.running = false;
    }
  }

  private async priorityWaiting() {
    return this.cfg.PLANESPOTTERS_USER_AGENT && this.redis ? (await this.redis.llen(PRIORITY_KEY)) > 0 : false;
  }

  /** A hex someone is viewing right now, if any (and not already done). */
  private async nextPriority(): Promise<string | null> {
    if (!this.cfg.PLANESPOTTERS_USER_AGENT || !this.redis) return null;
    for (let i = 0; i < 20; i++) {
      const hex = await this.redis.lpop(PRIORITY_KEY);
      if (!hex) return null;
      const queued = this.photoQueue.indexOf(hex);
      if (queued !== -1) this.photoQueue.splice(queued, 1);
      const [row] = await this.db.select({ checked: aircraft.photoCheckedAt }).from(aircraft).where(eq(aircraft.hex, hex));
      if (row && !row.checked) {
        this.knownPhotos.add(hex);
        return hex;
      }
    }
    return null;
  }

  private async lookupRoute(callsign: string) {
    const res = await fetch(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(callsign)}`, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 429) {
      // Rate limited: forget it so it's retried on a later poll, and back off.
      this.knownRoutes.delete(callsign);
      await sleep(30_000);
      return;
    }
    const body = (await res.json().catch(() => null)) as AdsbdbCallsignResponse | null;
    const fr = typeof body?.response === 'object' ? body.response.flightroute : undefined;

    if (fr?.airline?.icao) {
      await this.db
        .insert(airlines)
        .values({
          icao: fr.airline.icao,
          iata: fr.airline.iata ?? null,
          name: fr.airline.name,
          country: fr.airline.country ?? null,
          radioCallsign: fr.airline.callsign ?? null,
        })
        .onConflictDoNothing();
    }

    const row = {
      callsign,
      airlineIcao: fr?.airline?.icao ?? null,
      originIcao: fr?.origin?.icao_code ?? null,
      originIata: fr?.origin?.iata_code ?? null,
      originName: fr?.origin?.name ?? null,
      originLat: fr?.origin?.latitude ?? null,
      originLon: fr?.origin?.longitude ?? null,
      destinationIcao: fr?.destination?.icao_code ?? null,
      destinationIata: fr?.destination?.iata_code ?? null,
      destinationName: fr?.destination?.name ?? null,
      destinationLat: fr?.destination?.latitude ?? null,
      destinationLon: fr?.destination?.longitude ?? null,
      found: Boolean(fr),
      fetchedAt: new Date(),
    };
    await this.db.insert(routes).values(row).onConflictDoUpdate({ target: routes.callsign, set: row });
  }

  private async lookupPhoto(hex: string) {
    const res = await fetch(`https://api.planespotters.net/pub/photos/hex/${hex}`, {
      headers: { 'User-Agent': this.cfg.PLANESPOTTERS_USER_AGENT },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      this.knownPhotos.delete(hex);
      if (res.status === 429) await sleep(30_000);
      return;
    }
    const body = (await res.json()) as PlanespottersResponse;
    let photo = body.photos?.[0];
    // Nothing under this transponder code: try the registration (re-registered airframes).
    if (!photo) {
      const [row] = await this.db.select({ reg: aircraft.registration }).from(aircraft).where(eq(aircraft.hex, hex));
      if (row?.reg) {
        await sleep(API_GAP_MS);
        const byReg = await fetch(`https://api.planespotters.net/pub/photos/reg/${encodeURIComponent(row.reg)}`, {
          headers: { 'User-Agent': this.cfg.PLANESPOTTERS_USER_AGENT },
          signal: AbortSignal.timeout(10_000),
        });
        if (byReg.ok) photo = ((await byReg.json()) as PlanespottersResponse).photos?.[0];
      }
    }
    await this.db
      .update(aircraft)
      .set({
        photoUrl: photo?.thumbnail?.src ?? null,
        photoLargeUrl: photo?.thumbnail_large?.src ?? null,
        photoCredit: photo?.photographer ?? null,
        photoLink: photo?.link ?? null,
        photoCheckedAt: new Date(),
      })
      .where(and(eq(aircraft.hex, hex)));
  }
}

function warn(kind: string, key: string, err: unknown) {
  console.warn(`[enrich] ${kind} lookup failed for ${key}:`, err instanceof Error ? err.message : err);
}

interface AdsbdbAirport {
  icao_code?: string;
  iata_code?: string;
  name?: string;
  latitude?: number;
  longitude?: number;
}

interface AdsbdbCallsignResponse {
  response:
    | string
    | {
        flightroute?: {
          airline?: { name: string; icao: string; iata?: string; country?: string; callsign?: string };
          origin?: AdsbdbAirport;
          destination?: AdsbdbAirport;
        };
      };
}

interface PlanespottersResponse {
  photos?: {
    thumbnail?: { src: string };
    thumbnail_large?: { src: string };
    link?: string;
    photographer?: string;
  }[];
}
