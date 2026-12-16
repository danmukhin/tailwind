import { isAirlinerCategory, isBusinessJetType, parseAirlineCallsign, type LiveAircraft } from '@tw/shared';
import { USER_AGENT } from './config.ts';

/** Subset of the adsb.lol / readsb aircraft JSON we use. */
interface RawAircraft {
  hex: string;
  flight?: string;
  r?: string;
  t?: string;
  category?: string;
  alt_baro?: number | 'ground';
  gs?: number;
  track?: number;
  baro_rate?: number;
  geom_rate?: number;
  lat?: number;
  lon?: number;
  seen_pos?: number;
}

interface RawResponse {
  /** adsb.lol uses `ac`, adsb.fi uses `aircraft`; both are readsb format. */
  ac?: RawAircraft[];
  aircraft?: RawAircraft[];
  now?: number;
}

/**
 * Community ADS-B networks with the same readsb JSON. adsb.fi is the feed (about one request a
 * second allowed, no daily cap); adsb.lol caps anonymous use at 500 requests a day, so it only
 * stands in when asked (the home region) while adsb.fi is cooling down.
 */
const SOURCES = [
  { name: 'adsb.fi', url: (lat: number, lon: number, nm: number) => `https://opendata.adsb.fi/api/v2/lat/${lat}/lon/${lon}/dist/${nm}` },
  { name: 'adsb.lol', url: (lat: number, lon: number, nm: number) => `https://api.adsb.lol/v2/point/${lat}/${lon}/${nm}` },
];
const coolDownUntil = new Map<string, number>();

/**
 * Pace (2026-12-16): one request every 2.5 s at most, across all areas. A 429 doubles the gap (up
 * to 10 s) and pauses that source for 1, 2, 4, 8, then 10 minutes in a row, unless it says how
 * long; five calm minutes on adsb.fi ease the gap back down.
 */
const BASE_GAP_MS = 2500;
const MAX_GAP_MS = 10_000;
let gapMs = BASE_GAP_MS;
let strikes = 0;
let calmSince = Date.now();

/** How long to wait between ADS-B requests right now. */
export const requestGapMs = () => gapMs;

function rateLimited(src: string, resetS: number) {
  strikes++;
  gapMs = Math.min(MAX_GAP_MS, gapMs * 2);
  calmSince = Date.now();
  const waitS = resetS > 0 ? Math.min(resetS, 86_400) : Math.min(600, 60 * 2 ** (strikes - 1));
  coolDownUntil.set(src, Date.now() + waitS * 1000);
  return waitS;
}

function answered(src: string) {
  if (src !== 'adsb.fi') return;
  strikes = 0;
  if (gapMs > BASE_GAP_MS && Date.now() - calmSince > 5 * 60_000) {
    gapMs = Math.max(BASE_GAP_MS, Math.round(gapMs * 0.8));
    calmSince = Date.now();
  }
}

export interface FetchResult {
  /** Which network answered. */
  source: string;
  /** Total aircraft returned by the API (all kinds). */
  total: number;
  /** Only the airliners we care about. */
  airliners: LiveAircraft[];
  fetchedAt: number;
}

/** `fallback`: may adsb.lol answer when adsb.fi can't (default yes, for the dry run). */
export async function fetchAirliners(lat: number, lon: number, radiusNm: number, { fallback = true } = {}): Promise<FetchResult> {
  const errors: string[] = [];
  for (const src of fallback ? SOURCES : SOURCES.slice(0, 1)) {
    if ((coolDownUntil.get(src.name) ?? 0) > Date.now()) continue;
    try {
      const res = await fetch(src.url(lat, lon, radiusNm), {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        if (res.status === 429) {
          const reset = Number(res.headers.get('x-ratelimit-reset') ?? res.headers.get('retry-after'));
          const waitS = rateLimited(src.name, reset);
          errors.push(`${src.name} 429 (retry in ${Math.max(1, Math.round(waitS / 60))} min)`);
        } else {
          // An outage, not a refusal: try again in a minute.
          coolDownUntil.set(src.name, Date.now() + 60_000);
          errors.push(`${src.name} ${res.status} (retry in 1 min)`);
        }
        continue;
      }
      const body = (await res.json()) as RawResponse;
      // adsb.lol sends `now` in milliseconds, adsb.fi in seconds: normalize to ms.
      const now = body.now == null ? Date.now() : body.now < 1e12 ? Math.round(body.now * 1000) : body.now;
      const raw = body.ac ?? body.aircraft ?? [];
      const airliners: LiveAircraft[] = [];
      for (const a of raw) {
        const parsed = toAirliner(a, now);
        if (parsed) airliners.push(parsed);
      }
      answered(src.name);
      return { source: src.name, total: raw.length, airliners, fetchedAt: now };
    } catch (err) {
      coolDownUntil.set(src.name, Date.now() + 60_000);
      errors.push(`${src.name} ${err instanceof Error ? err.message : 'failed'}`);
    }
  }
  throw new Error(errors.length ? `all sources failed: ${errors.join('; ')}` : 'all sources cooling down');
}

function toAirliner(a: RawAircraft, now: number): LiveAircraft | null {
  // "~" prefixed hexes are non-ICAO (TIS-B) targets without a real airframe id.
  if (!a.hex || a.hex.startsWith('~')) return null;
  if (a.lat == null || a.lon == null) return null;
  if (!isAirlinerCategory(a.category)) return null;
  if (isBusinessJetType(a.t)) return null;

  const callsign = a.flight?.trim().toUpperCase() ?? '';
  const airlineIcao = parseAirlineCallsign(callsign);
  if (!airlineIcao) return null;

  const onGround = a.alt_baro === 'ground';
  return {
    hex: a.hex.toLowerCase(),
    callsign,
    airlineIcao,
    registration: a.r?.trim() || null,
    typeCode: a.t?.trim().toUpperCase() || null,
    lat: a.lat,
    lon: a.lon,
    altitudeFt: onGround ? 0 : Math.round(typeof a.alt_baro === 'number' ? a.alt_baro : 0),
    onGround,
    groundSpeedKt: a.gs ?? null,
    trackDeg: a.track ?? null,
    verticalRateFpm: a.baro_rate ?? a.geom_rate ?? null,
    seenAt: Math.round(now - (a.seen_pos ?? 0) * 1000),
  };
}
