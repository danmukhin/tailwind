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
 * Community ADS-B networks with the same readsb JSON. Tried in order; a source that refuses
 * (rate limit, outage) is skipped until its cool-down ends. adsb.lol caps anonymous use at
 * 500 requests/day, so it's the fallback; adsb.fi allows ~1 request/second with no daily cap.
 */
const SOURCES = [
  { name: 'adsb.fi', url: (lat: number, lon: number, nm: number) => `https://opendata.adsb.fi/api/v2/lat/${lat}/lon/${lon}/dist/${nm}` },
  { name: 'adsb.lol', url: (lat: number, lon: number, nm: number) => `https://api.adsb.lol/v2/point/${lat}/${lon}/${nm}` },
];
const coolDownUntil = new Map<string, number>();

export interface FetchResult {
  /** Which network answered. */
  source: string;
  /** Total aircraft returned by the API (all kinds). */
  total: number;
  /** Only the airliners we care about. */
  airliners: LiveAircraft[];
  fetchedAt: number;
}

export async function fetchAirliners(lat: number, lon: number, radiusNm: number): Promise<FetchResult> {
  const errors: string[] = [];
  for (const src of SOURCES) {
    if ((coolDownUntil.get(src.name) ?? 0) > Date.now()) continue;
    try {
      const res = await fetch(src.url(lat, lon, radiusNm), {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) {
        // Rate limited: honor the reset header if there is one, else back off 10 minutes.
        const reset = Number(res.headers.get('x-ratelimit-reset') ?? res.headers.get('retry-after'));
        const waitS = res.status === 429 && reset > 0 ? Math.min(reset, 86_400) : 600;
        coolDownUntil.set(src.name, Date.now() + waitS * 1000);
        errors.push(`${src.name} ${res.status} (retry in ${Math.round(waitS / 60)} min)`);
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
