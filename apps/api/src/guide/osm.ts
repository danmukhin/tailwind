/**
 * Build one airport's map for Connection Guide from OpenStreetMap, through the Overpass API.
 * Called once per airport; the result is cached in `guide_airports` (see routes/guide.ts).
 */
import type { GuideFeatureKind, GuideFeatureProps } from '@tw/shared';

/** Public Overpass servers, tried in order; the main one is often busy. */
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const USER_AGENT = 'connection-guide (CSE2004 student project; airport gate maps)';
/** Terminals without a height tag: a typical two-storey concourse. */
const DEFAULT_TERMINAL_M = 14;
const DEFAULT_BRIDGE_M = 9;

type LatLon = { lat: number; lon: number };
export type OsmElement = {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: LatLon;
  tags?: Record<string, string>;
  geometry?: LatLon[];
  members?: { type: string; role: string; geometry?: LatLon[] }[];
};
type Position = [number, number];
type Feature = { type: 'Feature'; geometry: { type: string; coordinates: unknown }; properties: GuideFeatureProps };

function query(iata: string) {
  // The airport itself first (with its center), then everything inside its boundary.
  return `[out:json][timeout:90];
nwr["aeroway"="aerodrome"]["iata"="${iata}"];
out tags center;
area["iata"="${iata}"]["aeroway"="aerodrome"]->.a;
(
  node(area.a)["aeroway"="gate"];
  way(area.a)["aeroway"="terminal"];
  relation(area.a)["aeroway"="terminal"];
  way(area.a)["aeroway"~"^(runway|taxiway|apron)$"];
  way(area.a)["railway"~"^(monorail|light_rail|subway)$"];
  node(area.a)["railway"~"^(station|halt)$"];
);
out geom;`;
}

const toPos = (p: LatLon): Position => [Math.round(p.lon * 1e6) / 1e6, Math.round(p.lat * 1e6) / 1e6];
const same = (a: Position, b: Position) => Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7;

/** Join way pieces end to end into closed rings (how OSM multipolygon relations store outlines). */
export function stitchRings(pieces: Position[][]): Position[][] {
  const rings: Position[][] = [];
  const todo = pieces.filter((p) => p.length >= 2).map((p) => [...p]);
  while (todo.length) {
    let ring = todo.shift()!;
    let grew = true;
    while (!same(ring[0]!, ring[ring.length - 1]!) && grew) {
      grew = false;
      for (let i = 0; i < todo.length; i++) {
        const p = todo[i]!;
        const end = ring[ring.length - 1]!;
        if (same(end, p[0]!)) ring = ring.concat(p.slice(1));
        else if (same(end, p[p.length - 1]!)) ring = ring.concat([...p].reverse().slice(1));
        else continue;
        todo.splice(i, 1);
        grew = true;
        break;
      }
    }
    if (same(ring[0]!, ring[ring.length - 1]!) && ring.length >= 4) rings.push(ring);
  }
  return rings;
}

/** Ray-casting point-in-polygon on [lon, lat]. */
export function inRing(pt: Position, ring: Position[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Rough distance in metres from a point to a ring's nearest vertex (good enough to pick a terminal). */
function nearM(pt: Position, ring: Position[]) {
  const k = Math.cos((pt[1] * Math.PI) / 180);
  return Math.min(...ring.map(([x, y]) => Math.hypot((x - pt[0]) * k, y - pt[1]) * 111_320));
}

const heightOf = (tags: Record<string, string>, fallback: number) => {
  const h = parseFloat(tags.height ?? '');
  if (Number.isFinite(h) && h > 0) return h;
  const levels = parseFloat(tags['building:levels'] ?? '');
  return Number.isFinite(levels) && levels > 0 ? levels * 4.5 : fallback;
};

export interface BuiltAirport {
  name: string;
  center: LatLon;
  terminals: { ref: string; name: string; gates: number }[];
  features: Feature[];
}

/** Fetch an airport from Overpass and turn it into map features. */
export async function buildAirport(iata: string): Promise<BuiltAirport | null> {
  const { elements } = await overpass(query(iata));
  return buildFromElements(elements);
}

/**
 * Turn Overpass elements (`out geom` JSON) into map features. Separate from the download so an
 * airport can also be built from a saved file when the public Overpass servers are down
 * (see seed.ts).
 */
export function buildFromElements(elements: OsmElement[]): BuiltAirport | null {

  const aerodrome = elements.find((e) => e.tags?.aeroway === 'aerodrome');
  if (!aerodrome) return null;
  const features: Feature[] = [];
  const props = (e: OsmElement, kind: GuideFeatureKind, extra: Partial<GuideFeatureProps> = {}): GuideFeatureProps => ({
    kind,
    id: `${e.type}/${e.id}`,
    name: e.tags?.name ?? null,
    ref: e.tags?.ref ?? null,
    ...extra,
  });

  // Terminals and the bridges between them, as polygons.
  const terminalPolys: { ref: string | null; name: string; rings: Position[][] }[] = [];
  for (const e of elements) {
    if (e.tags?.aeroway !== 'terminal') continue;
    let rings: Position[][] = [];
    let holes: Position[][] = [];
    if (e.type === 'way' && e.geometry) rings = stitchRings([e.geometry.map(toPos)]);
    if (e.type === 'relation' && e.members) {
      rings = stitchRings(e.members.filter((m) => m.role !== 'inner' && m.geometry).map((m) => m.geometry!.map(toPos)));
      holes = stitchRings(e.members.filter((m) => m.role === 'inner' && m.geometry).map((m) => m.geometry!.map(toPos)));
    }
    if (!rings.length) continue;
    const name = e.tags.name ?? '';
    const isBridge = /bridge|connector/i.test(name);
    const underConstruction = e.tags.building === 'construction';
    const kind: GuideFeatureKind = isBridge ? 'bridge' : 'terminal';
    const heightM = underConstruction ? 4 : heightOf(e.tags, isBridge ? DEFAULT_BRIDGE_M : DEFAULT_TERMINAL_M);
    const polys = rings.map((r) => [r, ...holes.filter((h) => inRing(h[0]!, r))]);
    features.push({ type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: polys }, properties: props(e, kind, { heightM }) });
    if (!isBridge && !underConstruction) terminalPolys.push({ ref: e.tags.ref ?? null, name: name || 'Terminal', rings });
  }

  // Gates: points, each assigned to the terminal it sits in (or the nearest one).
  const gateCount = new Map<string, number>();
  for (const e of elements) {
    if (e.type !== 'node' || e.tags?.aeroway !== 'gate' || e.lat == null || e.lon == null) continue;
    const pt = toPos({ lat: e.lat, lon: e.lon });
    // Gate numbers usually start with their terminal's letter ("E24A"): trust that first, then the
    // building the gate sits in, then the nearest terminal (satellites often have no letter in OSM).
    const letter = /^([A-Za-z]+)\d/.exec(e.tags.ref ?? '')?.[1]?.toUpperCase();
    let terminal =
      (letter && terminalPolys.some((t) => t.ref === letter) ? letter : null) ??
      terminalPolys.find((t) => t.rings.some((r) => inRing(pt, r)))?.ref ??
      null;
    if (!terminal && terminalPolys.length) {
      const nearest = terminalPolys.map((t) => ({ t, d: Math.min(...t.rings.map((r) => nearM(pt, r))) })).sort((a, b) => a.d - b.d)[0]!;
      if (nearest.d < 250) terminal = nearest.t.ref;
    }
    if (terminal) gateCount.set(terminal, (gateCount.get(terminal) ?? 0) + 1);
    features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: pt }, properties: props(e, 'gate', { terminal }) });
  }

  // Context: runways, taxiways and aprons; airport trains and their stations.
  for (const e of elements) {
    if (e.type !== 'way' || !e.geometry) continue;
    const coords = e.geometry.map(toPos);
    const a = e.tags?.aeroway;
    const r = e.tags?.railway;
    if (a === 'apron') {
      const rings = stitchRings([coords]);
      if (rings.length) features.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: rings }, properties: props(e, 'apron') });
    } else if (a === 'runway' || a === 'taxiway') {
      features.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: props(e, a) });
    } else if (r === 'monorail' || r === 'subway' || (r === 'light_rail' && /sky|train|link|people/i.test(e.tags?.name ?? ''))) {
      // Airside people movers (DFW Skylink, ATL Plane Train); city light rail is left out.
      features.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: props(e, 'train') });
    }
  }

  // Airport train stations: only those on a train line we kept (city light rail and bus stops are out).
  const trainVertices = features.filter((f) => f.properties.kind === 'train').flatMap((f) => f.geometry.coordinates as Position[]);
  for (const e of elements) {
    if (e.type !== 'node' || e.lat == null || e.lon == null || !/^(station|halt)$/.test(e.tags?.railway ?? '')) continue;
    const pt = toPos({ lat: e.lat, lon: e.lon });
    if (!trainVertices.length || Math.min(...trainVertices.map((v) => nearM(pt, [v]))) > 120) continue;
    features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: pt }, properties: props(e, 'station') });
  }

  const center =
    aerodrome.center ?? (aerodrome.lat != null && aerodrome.lon != null ? { lat: aerodrome.lat, lon: aerodrome.lon } : centerOf(features));
  const terminals = terminalPolys
    .filter((t) => t.ref)
    .map((t) => ({ ref: t.ref!, name: t.name, gates: gateCount.get(t.ref!) ?? 0 }))
    .sort((a, b) => a.ref.localeCompare(b.ref));
  return { name: aerodrome.tags?.name ?? aerodrome.tags?.iata ?? 'Airport', center, terminals, features };
}

/** POST a query, trying each server in turn (one pass, a short pause between): be gentle with a free service. */
async function overpass(q: string): Promise<{ elements: OsmElement[] }> {
  let last: unknown;
  for (const [i, url] of OVERPASS.entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, 2000));
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'user-agent': USER_AGENT, 'content-type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(q)}`,
        signal: AbortSignal.timeout(120_000),
      });
      if (res.ok) return (await res.json()) as { elements: OsmElement[] };
      last = new Error(`Overpass ${res.status} from ${new URL(url).host}`);
    } catch (err) {
      last = err;
    }
  }
  throw last;
}

/** Average of terminal vertices, for airports whose aerodrome is a way without a center point. */
function centerOf(features: Feature[]): LatLon {
  const pts = features
    .filter((f) => f.properties.kind === 'gate')
    .map((f) => f.geometry.coordinates as Position);
  if (!pts.length) return { lat: 0, lon: 0 };
  return { lon: pts.reduce((s, p) => s + p[0], 0) / pts.length, lat: pts.reduce((s, p) => s + p[1], 0) / pts.length };
}
