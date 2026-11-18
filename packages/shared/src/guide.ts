/**
 * Connection Guide: walking routes between two gates at an airport, built from the airport map
 * (GuideAirport). Pure functions, so the browser can route instantly and the API can reuse them
 * for connection odds.
 *
 * Model (see CONNECTION_GUIDE_PLAN.md):
 * - Inside a terminal you walk along the concourse: a chain linking neighbouring gates (a minimum
 *   spanning tree of that terminal's gates follows the concourse's shape, straight or curved).
 * - Between terminals you take the airport train: walk to a station, wait, ride along the real
 *   track, walk to the gate. Train timing is calibrated per airport (AIRPORT_RULES).
 * - Terminal-to-terminal walkways are only used where an airport's rules list them as being
 *   inside security; otherwise the train is the way between terminals.
 */
import type { GuideAirport, GuideFeatureProps } from './api.ts';

/** Normal walking pace with a carry-on, metres per second (about 75 m a minute). */
export const WALK_MPS = 1.25;
/** Concourses aren't straight lines between gates: add this much to walking distances. */
const WALK_DETOUR = 1.15;
/** Getting from a gate area to the platform (escalators, signs). */
const STATION_ACCESS_S = 60;

export interface AirportRules {
  train?: {
    name: string;
    /** Minutes between trains: the average wait is half of this. */
    headwayMin: number;
    /** The longest ride between two stations, from the airport's own figures (sets train speed). */
    longestRideMin: number;
  };
}

/** Per-airport facts from the airports' own websites (a hand-made table; grows in build step 6). */
export const AIRPORT_RULES: Record<string, AirportRules> = {
  // dfwairport.com/skylinkfaqs: trains every 2 minutes; longest ride about 9 minutes.
  DFW: { train: { name: 'Skylink', headwayMin: 2, longestRideMin: 9 } },
};

type Pos = [number, number];
type Node = { id: string; pos: Pos; xy: [number, number]; label: string; terminal: string | null };
type Edge = { to: string; seconds: number; meters: number; mode: 'walk' | 'train'; coords?: Pos[] };

export interface GuideLeg {
  mode: 'walk' | 'train';
  seconds: number;
  meters: number;
  /** Where the leg starts and ends, in words ("Gate C2", "Skylink C2-C19"). */
  from: string;
  to: string;
  /** The path to draw, [lon, lat]. */
  coords: Pos[];
  trainName?: string;
}

export interface GuideRoute {
  fromGate: string;
  toGate: string;
  seconds: number;
  /** Walking only (not the train ride). */
  walkMeters: number;
  legs: GuideLeg[];
}

export interface WalkGraph {
  nodes: Map<string, Node>;
  edges: Map<string, Edge[]>;
  /** Gate number → node id, e.g. "C2" → "g:node/123". */
  gates: Map<string, string>;
}

/** Local flat projection in metres around a reference latitude (fine at airport scale). */
function projector(lat0: number) {
  const kx = Math.cos((lat0 * Math.PI) / 180) * 111_320;
  return (p: Pos): [number, number] => [p[0] * kx, p[1] * 110_540];
}
const dist = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Build the walking graph for one airport. */
export function buildWalkGraph(airport: GuideAirport, rules: AirportRules = AIRPORT_RULES[airport.iata] ?? {}): WalkGraph {
  const xy = projector(airport.center.lat);
  const nodes = new Map<string, Node>();
  const edges = new Map<string, Edge[]>();
  const gates = new Map<string, string>();
  const link = (a: string, b: string, e: Omit<Edge, 'to'>, back = true) => {
    (edges.get(a) ?? edges.set(a, []).get(a)!).push({ ...e, to: b });
    if (back) (edges.get(b) ?? edges.set(b, []).get(b)!).push({ ...e, to: a, coords: e.coords && [...e.coords].reverse() });
  };
  const walk = (a: Node, b: Node, extraS = 0, factor = WALK_DETOUR) => {
    const m = dist(a.xy, b.xy) * factor;
    link(a.id, b.id, { mode: 'walk', meters: m, seconds: m / WALK_MPS + extraS, coords: [a.pos, b.pos] });
  };
  const feats = airport.geojson.features;
  const point = (f: (typeof feats)[number]) => (f.geometry as { coordinates: Pos }).coordinates;

  // Gates, and a concourse chain per terminal (Prim's minimum spanning tree).
  const byTerminal = new Map<string, Node[]>();
  const aliases: [string, string][] = [];
  for (const f of feats) {
    const p = f.properties as GuideFeatureProps;
    if (p.kind !== 'gate' || !p.ref) continue;
    const n: Node = { id: `g:${p.id}`, pos: point(f), xy: xy(point(f)), label: `Gate ${p.ref}`, terminal: p.terminal ?? null };
    nodes.set(n.id, n);
    if (!gates.has(p.ref.toUpperCase())) gates.set(p.ref.toUpperCase(), n.id);
    aliases.push([p.ref, n.id]);
    (byTerminal.get(n.terminal ?? '?') ?? byTerminal.set(n.terminal ?? '?', []).get(n.terminal ?? '?')!).push(n);
  }
  // Map data combines some gates ("C19 / C20", "E29 A/B") or only has lettered ones ("E38A"):
  // also accept each gate inside a combined label, and a bare number. Exact labels always win.
  for (const [ref, id] of aliases) for (const alt of gateAliases(ref)) if (!gates.has(alt)) gates.set(alt, id);

  for (const list of byTerminal.values()) {
    const inTree = new Set([0]);
    while (inTree.size < list.length) {
      let best: [number, number, number] | null = null;
      for (const i of inTree)
        for (let j = 0; j < list.length; j++) {
          if (inTree.has(j)) continue;
          const d = dist(list[i]!.xy, list[j]!.xy);
          if (!best || d < best[2]) best = [i, j, d];
        }
      inTree.add(best![1]);
      walk(list[best![0]]!, list[best![1]]!);
    }
  }

  // The airport train: stations linked to nearby gates, rides along the track.
  const train = rules.train;
  const stationFeats = feats.filter((f) => f.properties.kind === 'station');
  if (train && stationFeats.length >= 2) {
    const stations: Node[] = stationFeats.map((f) => {
      const p = f.properties;
      const pos = point(f);
      const letter = /^([A-Z]+)\d/.exec(p.name ?? '')?.[1] ?? null;
      const nearestGate = [...nodes.values()].filter((n) => n.id.startsWith('g:')).sort((a, b) => dist(a.xy, xy(pos)) - dist(b.xy, xy(pos)))[0];
      const terminal = letter && byTerminal.has(letter) ? letter : (nearestGate?.terminal ?? null);
      return { id: `s:${p.id}`, pos, xy: xy(pos), label: `${train.name} ${p.name ?? ''}`.trim(), terminal };
    });
    for (const s of stations) {
      nodes.set(s.id, s);
      const near = (byTerminal.get(s.terminal ?? '?') ?? []).slice().sort((a, b) => dist(a.xy, s.xy) - dist(b.xy, s.xy)).slice(0, 3);
      for (const g of near) walk(g, s, STATION_ACCESS_S, 1.2);
    }

    // Ride paths along the real track; speed set so the longest ride takes longestRideMin.
    const track = trackGraph(feats.filter((f) => f.properties.kind === 'train').map((f) => (f.geometry as { coordinates: Pos[] }).coordinates), xy);
    const rides: { a: Node; b: Node; meters: number; coords: Pos[] }[] = [];
    for (let i = 0; i < stations.length; i++)
      for (let j = i + 1; j < stations.length; j++) {
        const a = stations[i]!;
        const b = stations[j]!;
        const path = track.route(a.xy, b.xy);
        rides.push({ a, b, meters: path?.meters ?? dist(a.xy, b.xy) * 1.25, coords: path ? [a.pos, ...path.coords, b.pos] : [a.pos, b.pos] });
      }
    const longest = Math.max(...rides.map((r) => r.meters));
    const mps = longest / (train.longestRideMin * 60);
    for (const r of rides) {
      link(r.a.id, r.b.id, { mode: 'train', meters: r.meters, seconds: (train.headwayMin * 60) / 2 + r.meters / mps, coords: r.coords });
    }
  }
  return { nodes, edges, gates };
}

/** Other names a gate label stands for: "C19 / C20" → C19, C20; "E29 A/B" → E29A, E29B, E29; "E38A" → E38. */
export function gateAliases(ref: string): string[] {
  const parts = ref.toUpperCase().replace(/\s+/g, '').split('/').filter(Boolean);
  const base = /^([A-Z]*\d+)/.exec(parts[0] ?? '')?.[1];
  const out = new Set<string>();
  for (const part of parts) {
    const full = /\d/.test(part) ? part : base ? base + part : null;
    if (!full) continue;
    out.add(full);
    const num = /^([A-Z]*\d+)[A-Z]$/.exec(full)?.[1];
    if (num) out.add(num);
  }
  return [...out];
}

/** The train track as a graph of its vertices, for drawing rides along the real line. */
function trackGraph(lines: Pos[][], xy: (p: Pos) => [number, number]) {
  const key = (p: Pos) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;
  const pts = new Map<string, { pos: Pos; xy: [number, number]; next: Map<string, number> }>();
  const vertex = (p: Pos) => pts.get(key(p)) ?? pts.set(key(p), { pos: p, xy: xy(p), next: new Map() }).get(key(p))!;
  for (const line of lines)
    for (let i = 1; i < line.length; i++) {
      const a = vertex(line[i - 1]!);
      const b = vertex(line[i]!);
      const d = dist(a.xy, b.xy);
      a.next.set(key(b.pos), d);
      b.next.set(key(a.pos), d);
    }
  // Ways that almost touch (a few metres apart in the data) are joined so the track is continuous.
  const all = [...pts.entries()];
  for (const [ka, a] of all)
    for (const [kb, b] of all) {
      if (ka >= kb || a.next.has(kb)) continue;
      const d = dist(a.xy, b.xy);
      if (d < 8) {
        a.next.set(kb, d);
        b.next.set(ka, d);
      }
    }
  const nearest = (p: [number, number]) => all.reduce((best, cur) => (dist(cur[1].xy, p) < dist(best[1].xy, p) ? cur : best))[0];
  return {
    route(from: [number, number], to: [number, number]) {
      if (!all.length) return null;
      const res = shortest(nearest(from), nearest(to), (k) => [...pts.get(k)!.next].map(([to, w]) => ({ to, w })));
      if (!res) return null;
      return { meters: res.cost, coords: res.path.map((k) => pts.get(k)!.pos) };
    },
  };
}

/** Dijkstra over string-keyed nodes (graphs here are a few hundred nodes). */
function shortest(start: string, goal: string, next: (k: string) => { to: string; w: number }[]) {
  const best = new Map([[start, 0]]);
  const prev = new Map<string, string>();
  const open = new Set([start]);
  while (open.size) {
    let cur = '';
    let curD = Infinity;
    for (const k of open) if (best.get(k)! < curD) [cur, curD] = [k, best.get(k)!];
    open.delete(cur);
    if (cur === goal) break;
    for (const { to, w } of next(cur)) {
      const d = curD + w;
      if (d < (best.get(to) ?? Infinity)) {
        best.set(to, d);
        prev.set(to, cur);
        open.add(to);
      }
    }
  }
  if (!best.has(goal)) return null;
  const path = [goal];
  while (path[0] !== start) path.unshift(prev.get(path[0]!)!);
  return { cost: best.get(goal)!, path };
}

/** Fastest route between two gates by gate number ("C2", "D25"), or null if either is unknown. */
export function findRoute(graph: WalkGraph, fromRef: string, toRef: string): GuideRoute | null {
  const a = graph.gates.get(fromRef.toUpperCase());
  const b = graph.gates.get(toRef.toUpperCase());
  if (!a || !b) return null;
  if (a === b) return { fromGate: fromRef, toGate: toRef, seconds: 0, walkMeters: 0, legs: [] };
  const res = shortest(a, b, (k) => (graph.edges.get(k) ?? []).map((e) => ({ to: e.to, w: e.seconds })));
  if (!res) return null;

  // Turn the node path into legs: consecutive walking steps merge into one walk.
  const legs: GuideLeg[] = [];
  for (let i = 1; i < res.path.length; i++) {
    const from = graph.nodes.get(res.path[i - 1]!)!;
    const to = graph.nodes.get(res.path[i]!)!;
    const e = (graph.edges.get(from.id) ?? []).filter((x) => x.to === to.id).sort((x, y) => x.seconds - y.seconds)[0]!;
    const last = legs[legs.length - 1];
    const coords = e.coords ?? [from.pos, to.pos];
    if (last && last.mode === 'walk' && e.mode === 'walk') {
      last.seconds += e.seconds;
      last.meters += e.meters;
      last.to = to.label;
      last.coords.push(...coords.slice(1));
    } else {
      legs.push({ mode: e.mode, seconds: e.seconds, meters: e.meters, from: from.label, to: to.label, coords: [...coords], trainName: e.mode === 'train' ? to.label.split(' ')[0] : undefined });
    }
  }
  return {
    fromGate: fromRef.toUpperCase(),
    toGate: toRef.toUpperCase(),
    seconds: legs.reduce((s, l) => s + l.seconds, 0),
    walkMeters: legs.filter((l) => l.mode === 'walk').reduce((s, l) => s + l.meters, 0),
    legs,
  };
}
