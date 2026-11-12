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
  ac?: RawAircraft[];
  now?: number;
}

export interface FetchResult {
  /** Total aircraft returned by the API (all kinds). */
  total: number;
  /** Only the airliners we care about. */
  airliners: LiveAircraft[];
  fetchedAt: number;
}

export async function fetchAirliners(lat: number, lon: number, radiusNm: number): Promise<FetchResult> {
  const url = `https://api.adsb.lol/v2/point/${lat}/${lon}/${radiusNm}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`adsb.lol responded ${res.status}`);

  const body = (await res.json()) as RawResponse;
  const now = body.now ?? Date.now();
  const raw = body.ac ?? [];

  const airliners: LiveAircraft[] = [];
  for (const a of raw) {
    const parsed = toAirliner(a, now);
    if (parsed) airliners.push(parsed);
  }
  return { total: raw.length, airliners, fetchedAt: now };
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
