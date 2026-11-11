import { aircraft, airlines, routes, type Db } from '@tw/db';
import { haversineKm, type LiveAircraft } from '@tw/shared';
import { and, gt, isNotNull, eq } from 'drizzle-orm';
import { USER_AGENT, type Config } from './config.ts';

const ROUTE_TTL_MS = 7 * 24 * 3600 * 1000;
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
      .where(isNotNull(aircraft.photoCheckedAt));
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
    void this.run();
  }

  get pending() {
    return { routes: this.routeQueue.length, photos: this.photoQueue.length };
  }

  private async run() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.routeQueue.length || this.photoQueue.length) {
        const callsign = this.routeQueue.shift();
        const hex = this.photoQueue.shift();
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
    const photo = body.photos?.[0];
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
