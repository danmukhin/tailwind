import {
  airportSpots,
  gateFits,
  PIECES,
  RUNWAY_PLOT,
  runwayLevel,
  type AirportBuild,
  type FleetPlane,
  type GateKind,
  type ParkedPlane,
  type PieceId,
} from './airport.ts';
import { planeShapeFor } from './aircraftTypes.ts';
import type { RarityTier } from './types.ts';

/**
 * My Airport's simulation (2026-12-13, the user: "it has to make sense that adding this building will
 * help your airport grow or do some function"). Pure: the same numbers on the server (earnings) and in
 * the browser (what a build would add). Every building has one job:
 *
 * - Planes parked at gates fly: one departure per turnaround, earning passengers × fare (or cargo),
 *   times a rarity bonus, so rarer catches pay more. Hangar bays are for show and don't fly.
 * - Runway: movements per hour (a departure and its arrival use two). The usual bottleneck.
 * - Tower: runway capacity ×0.75 with none, then ×1 / 1.25 / 1.5.
 * - Car park: fuller planes. Fuel farm: faster turnarounds. Fire station: widebody and cargo planes
 *   fly full schedules (half without). Maintenance hangar: fewer cancelled flights.
 */

export interface SimPlane {
  spot: string;
  typeCode: string | null;
  airlineIcao: string;
  tier: RarityTier;
}

export interface AirportTip {
  text: string;
  /** Where to look: a plot to build on or upgrade, or a gate to fill. */
  plot?: string;
  spot?: string;
}

export interface AirportSim {
  /** Departures flown per hour. */
  flightsPerHour: number;
  passengersPerDay: number;
  cargoPerDay: number;
  cashPerHour: number;
  /** Share of flights that run (the rest are cancelled for maintenance). */
  reliability: number;
  /** Runway movements per hour: wanted by your planes, and what the runway and tower allow. */
  runway: { wanted: number; cap: number };
  load: number;
  planes: { spot: string; flightsPerHour: number; cashPerHour: number; note: string | null }[];
  /** What would help most right now. */
  tip: AirportTip;
}

export const RUNWAY_MOVES = [2, 6, 12, 24];
const TOWER_MULT = [0.75, 1, 1.25, 1.5];
const FUEL_MULT = [1, 0.85, 0.7];
const LOAD = [0.65, 0.75, 0.85];
const RELIABILITY = [0.9, 0.95, 1];
export const TIER_BONUS: Record<RarityTier, number> = { common: 1, uncommon: 1.1, rare: 1.25, epic: 1.5, legendary: 2 };
/** How long a round trip takes, by gate kind (hours). */
const TURN: Record<GateKind, number> = { narrowbody: 1, regional: 0.75, widebody: 2, cargo: 2, any: 1 };
const FARE = { short: 0.25, long: 0.4 };
const CARGO_RATE = 1.2;
/** Unbanked earnings stop growing after this many hours away. */
export const AIRPORT_CAP_HOURS = 12;

function seatsFor(typeCode: string | null): { seats: number; long: boolean } {
  const shape = planeShapeFor(typeCode);
  if (shape === 'jumbo') return { seats: 400, long: true };
  if (shape === 'widebody') return { seats: 300, long: true };
  if (shape === 'rearEngine' || shape === 'turboprop') return { seats: 76, long: false };
  return { seats: 160, long: false };
}

function tonnesFor(typeCode: string | null) {
  const shape = planeShapeFor(typeCode);
  return shape === 'jumbo' ? 110 : shape === 'widebody' ? 55 : 20;
}

const levelOf = (builds: AirportBuild[], piece: PieceId) => Math.max(0, ...builds.filter((b) => b.piece === piece).map((b) => b.level));

export function simulate(builds: AirportBuild[], parked: SimPlane[]): AirportSim {
  const spots = airportSpots(builds);
  const kindOf = new Map(spots.map((s) => [s.spot, s.kind]));
  const rl = runwayLevel(builds);
  const tower = levelOf(builds, 'tower');
  const fuel = levelOf(builds, 'fuel');
  const fire = levelOf(builds, 'fire') > 0;
  const parking = levelOf(builds, 'parking');
  const hangar = levelOf(builds, 'hangar');
  const load = LOAD[parking]!;
  const reliability = RELIABILITY[Math.min(2, hangar)]!;
  const cap = RUNWAY_MOVES[rl]! * TOWER_MULT[tower]!;

  // What each plane wants to fly before the runway has its say.
  const flying = parked.flatMap((p) => {
    const kind = kindOf.get(p.spot);
    if (!kind || kind === 'any') return []; // hangar bays are for show
    const big = kind === 'widebody' || kind === 'cargo';
    const slowed = big && !fire;
    const wanted = (1 / (TURN[kind] * FUEL_MULT[fuel]!)) * (slowed ? 0.5 : 1);
    const perFlight =
      kind === 'cargo'
        ? tonnesFor(p.typeCode) * CARGO_RATE
        : (() => {
            const { seats, long } = seatsFor(p.typeCode);
            return seats * load * (long ? FARE.long : FARE.short);
          })();
    return [{ p, kind, wanted, perFlight: perFlight * TIER_BONUS[p.tier], slowed }];
  });
  const wantedMoves = flying.reduce((s, f) => s + f.wanted * 2, 0);
  const squeeze = wantedMoves > cap ? cap / wantedMoves : 1;

  let flights = 0;
  let pax = 0;
  let cargo = 0;
  let cash = 0;
  const planes = flying.map((f) => {
    const flown = f.wanted * squeeze * reliability;
    flights += flown;
    if (f.kind === 'cargo') cargo += flown * tonnesFor(f.p.typeCode) * 24;
    else pax += flown * seatsFor(f.p.typeCode).seats * load * 2 * 24;
    cash += flown * f.perFlight;
    const note = f.slowed ? 'Half schedule: needs a fire station' : squeeze < 1 ? 'Waiting for the runway' : null;
    return { spot: f.p.spot, flightsPerHour: flown, cashPerHour: flown * f.perFlight, note };
  });

  return {
    flightsPerHour: flights,
    passengersPerDay: Math.round(pax),
    cargoPerDay: Math.round(cargo),
    cashPerHour: cash,
    reliability,
    runway: { wanted: wantedMoves, cap },
    load,
    planes,
    tip: tipFor(builds, parked, { squeeze, anySlowed: flying.some((f) => f.slowed), parking, fuel, reliability, tower, rl, spots }),
  };
}

function tipFor(
  builds: AirportBuild[],
  parked: SimPlane[],
  s: { squeeze: number; anySlowed: boolean; parking: number; fuel: number; reliability: number; tower: number; rl: number; spots: ReturnType<typeof airportSpots> },
): AirportTip {
  const plotOf = (piece: PieceId) => builds.find((b) => b.piece === piece)?.plot;
  const freePlot = () => ['n1', 'n2', 'n3', 'n4', 's1', 's2', 's3', 's4'].find((p) => !builds.some((b) => b.plot === p));
  const gates = s.spots.filter((x) => x.kind !== 'any');
  if (gates.length === 0) return { text: 'No gates yet: build a terminal so planes have somewhere to park.', plot: freePlot() };
  const empty = gates.find((g) => !parked.some((p) => p.spot === g.spot));
  if (parked.filter((p) => gates.some((g) => g.spot === p.spot)).length === 0)
    return { text: 'Your gates are empty: park a catch to start flying.', spot: empty?.spot };
  if (s.squeeze < 1) {
    const next = PIECES.runway.levels[s.rl];
    if (next) {
      const fits = Math.round(((RUNWAY_MOVES[s.rl + 1]! * TOWER_MULT[s.tower]!) / 2) * 10) / 10;
      return { text: `Runway full: your planes want more slots than it has. A ${next.name.toLowerCase()} fits ${fits} flights an hour.`, plot: RUNWAY_PLOT };
    }
    if (s.tower < 3) return { text: 'Runway full: a bigger control tower squeezes in more flights.', plot: plotOf('tower') ?? freePlot() };
  }
  if (s.anySlowed) return { text: 'Widebody and cargo planes fly half schedules: build a fire station.', plot: freePlot() };
  if (empty) return { text: 'An empty gate earns nothing: park a catch there.', spot: empty.spot };
  if (s.tower === 0) return { text: 'No control tower: the runway runs at three quarters. Build one.', plot: freePlot() };
  if (s.reliability < 1) return { text: `${Math.round((1 - s.reliability) * 100)} in 100 flights are cancelled for maintenance: a hangar fixes that.`, plot: plotOf('hangar') ?? freePlot() };
  if (s.parking < 2) return { text: 'Planes leave with empty seats: a car park brings more passengers.', plot: plotOf('parking') ?? freePlot() };
  if (s.fuel < 2) return { text: 'Turnarounds are slow: a fuel farm gets planes back out faster.', plot: plotOf('fuel') ?? freePlot() };
  return { text: 'Running smoothly. More gates and rarer planes mean more money.', plot: freePlot() };
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const pct = (n: number) => `${Math.round(n * 100)}%`;
const KIND_WORD: Record<GateKind, string> = { narrowbody: 'single-aisle', regional: 'regional', widebody: 'widebody', cargo: 'cargo', any: 'hangar' };

export interface AirportLike {
  builds: AirportBuild[];
  parked: ParkedPlane[];
  fleet: FleetPlane[];
}

export interface BuildEffect {
  /** Change in $/hour, with your best spare planes parked at any new gates. */
  cashPerHour: number;
  /** What the building does, in a few words: "Runway: 3 → 4.5 flights an hour". */
  line: string;
}

/** What building (or upgrading) `piece` on `plot` would do, before you buy it. */
export function buildEffect(a: AirportLike, plot: string, piece: PieceId): BuildEffect {
  const here = a.builds.find((b) => b.plot === plot);
  const level = (here?.level ?? 0) + 1;
  const after = here ? a.builds.map((b) => (b.plot === plot ? { ...b, level } : b)) : [...a.builds, { plot, piece, level }];
  const before = simulate(a.builds, a.parked);
  // Fill new gates with your best planes that aren't parked yet, to show what they'd earn.
  const oldSpots = new Set(airportSpots(a.builds).map((x) => x.spot));
  const used = new Set(a.parked.map((p) => p.catchId));
  const parked = [...a.parked];
  const added = airportSpots(after).filter((x) => !oldSpots.has(x.spot));
  let filled = 0;
  for (const x of added) {
    if (x.kind === 'any') continue;
    const best = a.fleet.filter((p) => !used.has(p.catchId) && gateFits(x.kind, p)).sort((p, q) => TIER_BONUS[q.tier] - TIER_BONUS[p.tier])[0];
    if (!best) continue;
    used.add(best.catchId);
    parked.push({ ...best, spot: x.spot });
    filled++;
  }
  const sim = simulate(after, parked);
  const cashPerHour = sim.cashPerHour - before.cashPerHour;
  const info = PIECES[piece];
  let line: string;
  if (piece === 'runway' || piece === 'tower') {
    line = `Runway: ${round1(before.runway.cap / 2)} → ${round1(sim.runway.cap / 2)} flights an hour`;
  } else if (piece === 'hangar') {
    line = `+${added.length} ${added.length === 1 ? 'bay' : 'bays'} · cancelled flights ${pct(1 - before.reliability)} → ${pct(1 - sim.reliability)}`;
  } else if (info.gateKind) {
    const n = added.length;
    line = `+${n} ${KIND_WORD[info.gateKind]} ${n === 1 ? 'gate' : 'gates'}`;
    if (filled > 0) line += ` · ${filled === n ? (n === 1 ? 'you have a plane for it' : 'you have planes for them') : `planes for ${filled}`}`;
  } else if (piece === 'parking') {
    line = `Seats filled: ${pct(before.load)} → ${pct(sim.load)}`;
  } else if (piece === 'fuel') {
    line = `Turnarounds ${level === 1 ? '15%' : '30%'} quicker${level > 1 ? ' (from 15%)' : ''}`;
  } else {
    line = 'Widebody and cargo planes fly full schedules';
  }
  return { cashPerHour, line };
}

/** What a plane would earn an hour parked at `spot` (moving it there if it's parked elsewhere). */
export function planeRateAt(a: AirportLike, spot: string, plane: FleetPlane): number {
  const parked = a.parked.filter((p) => p.spot !== spot && p.catchId !== plane.catchId);
  parked.push({ ...plane, spot });
  return simulate(a.builds, parked).planes.find((p) => p.spot === spot)?.cashPerHour ?? 0;
}
