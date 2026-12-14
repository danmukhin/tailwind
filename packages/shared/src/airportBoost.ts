import { gateFits, PIECES, type AirportBuild, type FleetPlane, type GateKind, type ParkedPlane, type PieceId } from './airport.ts';
import type { RarityTier } from './types.ts';

/**
 * My Airport's point (reworked 2026-12-13, the user: "it has to be directly connected to the xp and
 * the concept is confusing"; picked "Catch boosts", counting on the leaderboard). Your airport makes
 * catches worth more XP. Every building boosts one kind of catch, and each plane parked at your airport
 * boosts catches of its airline. No other currency: you build with XP, and the airport gives XP back.
 *
 * - A building's boost comes from its level; building two of the same thing doesn't stack (the best
 *   one counts), so more terminals are for more gates, and more gates are for more airlines.
 * - Parked planes: +5% on catches of that airline per plane, up to +15% per airline.
 * - The whole boost on one catch is capped at MAX_AIRPORT_BOOST.
 */

type Target = GateKind | 'all' | 'rare' | 'longhaul' | 'passenger';

interface PieceBoost {
  /** Percent at each level (level 1 first). */
  pct: number[];
  on: Target;
}

export const PIECE_BOOST: Record<PieceId, PieceBoost> = {
  runway: { pct: [3, 6, 10], on: 'all' },
  terminal: { pct: [5, 10, 15], on: 'narrowbody' },
  regional: { pct: [10, 20], on: 'regional' },
  widebody: { pct: [5, 10, 15], on: 'widebody' },
  cargo: { pct: [5, 10, 15], on: 'cargo' },
  hangar: { pct: [5, 10], on: 'rare' },
  tower: { pct: [5, 10, 15], on: 'all' },
  fire: { pct: [5], on: 'all' },
  fuel: { pct: [5, 10], on: 'longhaul' },
  parking: { pct: [5, 10], on: 'passenger' },
};

/** What each target is called: "+10% XP on {single-aisle catches}". */
const TARGET_WORDS: Record<Target, string> = {
  narrowbody: 'single-aisle catches',
  regional: 'regional jet and turboprop catches',
  widebody: 'widebody and jumbo catches',
  cargo: 'cargo airline catches',
  any: 'every catch',
  all: 'every catch',
  rare: 'rare, epic and legendary catches',
  longhaul: 'widebody, jumbo and cargo catches',
  passenger: 'single-aisle and regional catches',
};

export const PARKED_BOOST = 5;
export const AIRLINE_BOOST_MAX = 15;
export const MAX_AIRPORT_BOOST = 75;

const RARE: RarityTier[] = ['rare', 'epic', 'legendary'];

type Plane = { typeCode: string | null; airlineIcao: string; tier: RarityTier };

function hits(on: Target, p: Plane): boolean {
  if (on === 'all' || on === 'any') return true;
  if (on === 'rare') return RARE.includes(p.tier);
  if (on === 'longhaul') return gateFits('widebody', p) || gateFits('cargo', p);
  if (on === 'passenger') return gateFits('narrowbody', p) || gateFits('regional', p);
  return gateFits(on, p);
}

export interface BoostSource {
  /** "Control tower", "United planes at your gates". */
  name: string;
  pct: number;
  /** "every catch", "United catches". */
  on: string;
  /** Where it comes from, to select it in the scene. */
  plot?: string;
  spot?: string;
  /** Whether it applies to a given plane. */
  applies: (p: Plane) => boolean;
}

/** Every boost your airport gives, biggest first. */
export function airportBoosts(builds: AirportBuild[], parked: ParkedPlane[]): BoostSource[] {
  const out: BoostSource[] = [];
  // The best of each kind of building counts.
  const best = new Map<PieceId, AirportBuild>();
  for (const b of builds) if ((best.get(b.piece)?.level ?? 0) < b.level) best.set(b.piece, b);
  for (const [piece, b] of best) {
    const rule = PIECE_BOOST[piece];
    const pct = rule.pct[b.level - 1] ?? 0;
    if (pct <= 0) continue;
    const levelName = PIECES[piece].levels[b.level - 1]?.name ?? PIECES[piece].name;
    out.push({ name: levelName, pct, on: TARGET_WORDS[rule.on], plot: b.plot, applies: (p) => hits(rule.on, p) });
  }
  // Parked planes: per airline.
  const byAirline = new Map<string, ParkedPlane[]>();
  for (const p of parked) byAirline.set(p.airlineIcao, [...(byAirline.get(p.airlineIcao) ?? []), p]);
  for (const [icao, planes] of byAirline) {
    const name = planes[0]!.airlineName ?? icao;
    out.push({
      name: `${name} ${planes.length === 1 ? 'plane' : 'planes'} parked here`,
      pct: Math.min(AIRLINE_BOOST_MAX, PARKED_BOOST * planes.length),
      on: `${name} catches`,
      spot: planes[0]!.spot,
      applies: (p) => p.airlineIcao === icao,
    });
  }
  return out.sort((a, b) => b.pct - a.pct);
}

/** The boost on one catch: the sources that apply, added up, capped. */
export function airportBoost(builds: AirportBuild[], parked: ParkedPlane[], plane: Plane): { pct: number; sources: BoostSource[] } {
  const sources = airportBoosts(builds, parked).filter((s) => s.applies(plane));
  const pct = Math.min(MAX_AIRPORT_BOOST, sources.reduce((s, x) => s + x.pct, 0));
  return { pct, sources };
}

/** What building `piece` up to `level` does: "+10% XP on single-aisle catches" (or "+5% → +10% …"). */
export function boostLine(builds: AirportBuild[], piece: PieceId, level: number): string {
  const rule = PIECE_BOOST[piece];
  const next = rule.pct[level - 1] ?? 0;
  const now = Math.max(0, ...builds.filter((b) => b.piece === piece).map((b) => rule.pct[b.level - 1] ?? 0));
  const words = TARGET_WORDS[rule.on];
  if (next <= now) return now > 0 ? `Your airport already has +${now}% on ${words}` : '';
  return now > 0 ? `+${now}% → +${next}% XP on ${words}` : `+${next}% XP on ${words}`;
}

/** What parking `plane` would add: "+5% XP on United catches" (or nothing new, at the airline's cap). */
export function parkLine(parked: ParkedPlane[], plane: FleetPlane, spot: string): string {
  const others = parked.filter((p) => p.airlineIcao === plane.airlineIcao && p.catchId !== plane.catchId && p.spot !== spot).length;
  const now = Math.min(AIRLINE_BOOST_MAX, PARKED_BOOST * others);
  const next = Math.min(AIRLINE_BOOST_MAX, PARKED_BOOST * (others + 1));
  const name = plane.airlineName ?? plane.airlineIcao;
  return next > now ? `+${next - now}% XP on ${name} catches` : `${name} is at its +${AIRLINE_BOOST_MAX}% already`;
}
