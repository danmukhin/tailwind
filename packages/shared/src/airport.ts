import { planeShapeFor } from './aircraftTypes.ts';
import type { RarityTier } from './types.ts';
import type { AirportSim } from './airportSim.ts';

/**
 * My Airport (planned 2026-12-13, the user: "build your own airport with xp and you use your existing
 * planes to somehow expand the airport ... a permanent thing that you can keep on building").
 *
 * - A runway in the middle and eight plots around it. Pick what to build on a plot, then upgrade it.
 * - Building spends an **airport budget** in $: every XP you've earned ($1 each) plus the cash your
 *   flights have earned, minus what you've built. Your total XP, level and leaderboard place never go
 *   down. Planes at your gates fly and earn cash (see airportSim.ts).
 * - Gates and stands hold planes you've caught that fit them (a widebody stand takes a widebody).
 *   A parked plane stays there for good; planes are never used up. Each one parks in one spot.
 *
 * The server checks every build and every parked plane against these rules (apps/api/src/routes/airport.ts).
 */

export type PieceId = 'runway' | 'terminal' | 'regional' | 'widebody' | 'cargo' | 'hangar' | 'tower' | 'fire' | 'fuel' | 'parking';

/** What a gate takes: narrowbody jets, regional jets and turboprops, widebodies, cargo airlines, or anything (a hangar bay). */
export type GateKind = 'narrowbody' | 'regional' | 'widebody' | 'cargo' | 'any';

export interface PieceLevel {
  /** XP from the budget to build this level (on top of the levels below it). */
  cost: number;
  /** Gates or stands at this level (0 for buildings without any). */
  gates: number;
  /** What this level is called: "Paved runway", "Glass-cab tower". */
  name: string;
}

export interface PieceInfo {
  id: PieceId;
  /** Shown in the build list. */
  name: string;
  /** One line about it. */
  blurb: string;
  levels: PieceLevel[];
  /** The kind of plane its gates take. */
  gateKind?: GateKind;
  /** Lowest runway level it needs (big planes need a proper runway). */
  runway?: number;
  /** Only one per airport (the tower, the fire station, the fuel farm). */
  single?: boolean;
}

export const PIECES: Record<PieceId, PieceInfo> = {
  runway: {
    id: 'runway',
    name: 'Runway',
    blurb: 'Starts as a grass strip. Pave it, stretch it, light it.',
    levels: [
      { cost: 150, gates: 0, name: 'Paved runway' },
      { cost: 1200, gates: 0, name: 'Long runway' },
      { cost: 4000, gates: 0, name: 'Lit runway and taxiways' },
    ],
  },
  terminal: {
    id: 'terminal',
    name: 'Terminal',
    blurb: 'Gates for everyday jets like the 737 and A320.',
    gateKind: 'narrowbody',
    levels: [
      { cost: 80, gates: 2, name: 'Small terminal' },
      { cost: 800, gates: 4, name: 'Terminal' },
      { cost: 3000, gates: 6, name: 'Big terminal' },
    ],
  },
  regional: {
    id: 'regional',
    name: 'Regional apron',
    blurb: 'Stands for regional jets and turboprops.',
    gateKind: 'regional',
    levels: [
      { cost: 120, gates: 2, name: 'Regional apron' },
      { cost: 900, gates: 4, name: 'Big regional apron' },
    ],
  },
  widebody: {
    id: 'widebody',
    name: 'Widebody stands',
    blurb: 'Room for the big twin-aisle jets and jumbos.',
    gateKind: 'widebody',
    runway: 1,
    levels: [
      { cost: 600, gates: 1, name: 'Widebody stand' },
      { cost: 2000, gates: 2, name: 'Widebody stands' },
      { cost: 5000, gates: 3, name: 'Widebody pier' },
    ],
  },
  cargo: {
    id: 'cargo',
    name: 'Cargo apron',
    blurb: 'Stands and a warehouse for cargo airlines.',
    gateKind: 'cargo',
    runway: 1,
    levels: [
      { cost: 400, gates: 1, name: 'Cargo stand' },
      { cost: 1500, gates: 2, name: 'Cargo apron' },
      { cost: 4000, gates: 3, name: 'Cargo hub' },
    ],
  },
  hangar: {
    id: 'hangar',
    name: 'Maintenance hangar',
    blurb: 'Bays for any plane you like, doors open.',
    gateKind: 'any',
    levels: [
      { cost: 300, gates: 1, name: 'Hangar' },
      { cost: 1500, gates: 2, name: 'Double hangar' },
    ],
  },
  tower: {
    id: 'tower',
    name: 'Control tower',
    blurb: 'Every airport needs someone watching.',
    single: true,
    levels: [
      { cost: 60, gates: 0, name: 'Small tower' },
      { cost: 600, gates: 0, name: 'Tall tower' },
      { cost: 2500, gates: 0, name: 'Glass-cab tower' },
    ],
  },
  fire: {
    id: 'fire',
    name: 'Fire station',
    blurb: 'Red trucks on standby.',
    single: true,
    levels: [{ cost: 40, gates: 0, name: 'Fire station' }],
  },
  fuel: {
    id: 'fuel',
    name: 'Fuel farm',
    blurb: 'Round tanks to keep everyone flying.',
    single: true,
    levels: [
      { cost: 120, gates: 0, name: 'Fuel tanks' },
      { cost: 700, gates: 0, name: 'Fuel farm' },
    ],
  },
  parking: {
    id: 'parking',
    name: 'Car park',
    blurb: 'Somewhere for passengers to leave the car.',
    levels: [
      { cost: 90, gates: 0, name: 'Car park' },
      { cost: 500, gates: 0, name: 'Parking garage' },
    ],
  },
};

/** What you can put on a plot, in the order the build list shows them. */
export const PLOT_PIECES: PieceId[] = ['terminal', 'regional', 'widebody', 'cargo', 'hangar', 'tower', 'fire', 'fuel', 'parking'];

/** The runway's own plot; the rest are the eight around it (n1–n4 north of the runway, s1–s4 south). */
export const RUNWAY_PLOT = 'runway';
export const PLOTS = ['n1', 'n2', 'n3', 'n4', 's1', 's2', 's3', 's4'] as const;
export type PlotId = (typeof PLOTS)[number];

export interface AirportBuild {
  plot: string;
  piece: PieceId;
  /** 1-based: 1 is the first level. */
  level: number;
}

/** Cargo-only airlines: FedEx, UPS, Atlas, ABX, ATI, Kalitta, Polar, Southern, Western Global, and well-known foreign ones. */
export const CARGO_AIRLINES = new Set([
  'FDX', 'UPS', 'GTI', 'ABX', 'ATN', 'CKS', 'PAC', 'SOO', 'WGN', 'CLX', 'GEC', 'BOX', 'CAO', 'CKK', 'NCA', 'ABW', 'MPH', 'AJT',
]);

/** Whether a caught plane can park at a gate of this kind. */
export function gateFits(kind: GateKind, plane: { typeCode: string | null; airlineIcao: string }): boolean {
  if (kind === 'any') return true;
  if (kind === 'cargo') return CARGO_AIRLINES.has(plane.airlineIcao);
  const shape = planeShapeFor(plane.typeCode);
  if (kind === 'widebody') return shape === 'widebody' || shape === 'jumbo';
  if (kind === 'regional') return shape === 'rearEngine' || shape === 'turboprop';
  return shape === 'narrowbody';
}

/** XP spent on one build: its level and every level below it. */
export function buildCost(b: AirportBuild): number {
  return PIECES[b.piece].levels.slice(0, b.level).reduce((s, l) => s + l.cost, 0);
}

/** XP spent on the whole airport. */
export function airportSpent(builds: AirportBuild[]): number {
  return builds.reduce((s, b) => s + buildCost(b), 0);
}

/** The runway's level: 0 is the grass strip you start with. */
export function runwayLevel(builds: AirportBuild[]): number {
  return builds.find((b) => b.plot === RUNWAY_PLOT)?.level ?? 0;
}

/** The airport's spots (gates, stands, bays), as `plot:index`, each with the kind of plane it takes. */
export function airportSpots(builds: AirportBuild[]): { spot: string; plot: string; index: number; kind: GateKind }[] {
  return builds.flatMap((b) => {
    const info = PIECES[b.piece];
    const gates = info.levels[b.level - 1]?.gates ?? 0;
    return info.gateKind ? Array.from({ length: gates }, (_, i) => ({ spot: `${b.plot}:${i}`, plot: b.plot, index: i, kind: info.gateKind! })) : [];
  });
}

/** The airport's class, from how many passengers fly through it a day: it grows with its traffic. */
export const AIRPORT_CLASSES = [
  { name: 'Airstrip', from: 0 },
  { name: 'Regional airport', from: 2000 },
  { name: 'City airport', from: 15000 },
  { name: 'Hub', from: 40000 },
  { name: 'International airport', from: 80000 },
] as const;

export function airportClass(passengersPerDay: number) {
  let i = 0;
  for (let k = 0; k < AIRPORT_CLASSES.length; k++) if (passengersPerDay >= AIRPORT_CLASSES[k]!.from) i = k;
  const next = AIRPORT_CLASSES[i + 1] ?? null;
  return { name: AIRPORT_CLASSES[i]!.name, index: i, next: next ? { name: next.name, at: next.from } : null };
}

/** One plane you could park: a type and airline you've caught, with the catch that stands for it. */
export interface FleetPlane {
  catchId: number;
  hex: string;
  callsign: string;
  typeCode: string | null;
  typeName: string;
  airlineIcao: string;
  airlineName: string | null;
  tier: RarityTier;
}

export interface ParkedPlane extends FleetPlane {
  spot: string;
}

/** GET /api/pilots/:id/airport */
export interface AirportState {
  builds: AirportBuild[];
  parked: ParkedPlane[];
  /** Every type + airline you've caught (the latest catch of each), for filling gates. */
  fleet: FleetPlane[];
  xp: number;
  /** Cash collected from flights, all time. */
  cashEarned: number;
  spent: number;
  /** What you can build with: XP ($1 each) + cash collected − what's built. */
  budget: number;
  /** What the airport does right now. */
  sim: AirportSim;
  /** Earned but not collected yet, and when that was worked out (it grows from there at sim.cashPerHour). */
  pending: number;
  pendingAt: string;
  /** Uncollected cash stops growing here: `capHours` of flying (or what was already banked, if more). */
  pendingCap: number;
  capHours: number;
}

/**
 * Why a piece can't be built on a plot right now, or null if it can. `budget` is what's left to spend; `fleet` is the pilot's planes,
 * for the "needs a plane that can park here" rule (a gate you could never fill isn't worth building).
 */
export function cantBuild(builds: AirportBuild[], plot: string, piece: PieceId, budget: number, fleet: { typeCode: string | null; airlineIcao: string }[]): string | null {
  const info = PIECES[piece];
  const here = builds.find((b) => b.plot === plot);
  if (plot === RUNWAY_PLOT ? piece !== 'runway' : piece === 'runway' || !(PLOTS as readonly string[]).includes(plot)) return 'That can’t go here.';
  if (here && here.piece !== piece) return 'Something else is built here.';
  const level = (here?.level ?? 0) + 1;
  const step = info.levels[level - 1];
  if (!step) return 'Already at the top level.';
  if (!here && info.single && builds.some((b) => b.piece === piece)) return `Your airport already has one.`;
  if (info.runway && runwayLevel(builds) < info.runway) return `Needs a ${PIECES.runway.levels[info.runway - 1]!.name.toLowerCase()} first.`;
  if (info.gateKind && !fleet.some((p) => gateFits(info.gateKind!, p))) return `Needs a catch that can park here: ${GATE_NEEDS[info.gateKind]}.`;
  if (budget < step.cost) return `Needs $${step.cost.toLocaleString()} in your budget.`;
  return null;
}

/** Said when a gate kind has no plane to fill it. */
export const GATE_NEEDS: Record<GateKind, string> = {
  narrowbody: 'a single-aisle jet like a 737 or A320',
  regional: 'a regional jet or a turboprop',
  widebody: 'a widebody like a 787 or 777',
  cargo: 'a plane from a cargo airline like FedEx or UPS',
  any: 'any plane',
};

/** GET /api/airports/leaderboard: everyone's airport, busiest first (added 2026-12-13). */
export interface AirportBoardEntry {
  rank: number;
  /** An opaque key for the peek (never the pilot's id). */
  key: string;
  displayName: string;
  avatar: string | null;
  level: number;
  className: string;
  passengersPerDay: number;
  cashPerHour: number;
  gates: number;
  planes: number;
  mine: boolean;
}

/** GET /api/airports/:key: a read-only look at someone's airport. */
export interface AirportPeek {
  displayName: string;
  avatar: string | null;
  level: number;
  className: string;
  builds: AirportBuild[];
  parked: ParkedPlane[];
  sim: AirportSim;
}
