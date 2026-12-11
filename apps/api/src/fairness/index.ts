import { counters, trafficCells, type Db } from '@tw/db';
import {
  fmtMultiplier,
  haversineKm,
  MAX_ZONE_OVERLAP,
  overlapShare,
  TRAFFIC_CELL_DEG,
  trafficCell,
  ZONE_RADIUS_KM,
  type FairnessReason,
  type FairnessReport,
  type ZoneCenter,
} from '@tw/shared';
import { eq } from 'drizzle-orm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Geographic fairness for detection zones. Three kinds of evidence, never mixed up:
 *  - verified:  airport and runway positions from OurAirports (public domain).
 *               Zone centers may not sit inside an airport protection zone.
 *  - estimated: approach/departure corridors, drawn along each runway's extended centerline.
 *               Real procedures vary; these are a standard-shaped estimate, labeled as such.
 *  - measured:  traffic density counted by our own collector (traffic_cells).
 * The result is an XP multiplier for planes caught in the zone, plus reasons in plain words.
 */

interface RunwayEnd {
  ident: string;
  lat: number;
  lon: number;
  headingDeg: number | null;
}
interface Airport {
  ident: string;
  iata: string | null;
  name: string;
  type: 'large' | 'medium';
  lat: number;
  lon: number;
  runways: { lengthFt: number | null; ends: [RunwayEnd, RunwayEnd] }[];
}

const DATA = JSON.parse(readFileSync(fileURLToPath(new URL('./airports.json', import.meta.url)), 'utf8')) as {
  source: string;
  airports: Airport[];
};
export const AIRPORTS = DATA.airports;
export const AIRPORT_SOURCE = DATA.source;

/** No zone centers within this distance of a runway (verified positions). */
const PROTECT_KM = { large: 5, medium: 3 } as const;
/** Low planes (below 10,000 ft) pay this much in a zone centered that close to a runway. */
const AIRPORT_CENTER_FACTOR = 0.5;
/**
 * Estimated corridors run out along each runway's extended centerline. How far and how wide
 * depends on how busy the airport is, measured by our collector: the average number of planes
 * below 10,000 ft within 20 km of it (its arrivals and departures). Busier airports line traffic
 * up from farther out. Until there's enough data, a default by airport size is used.
 */
const CORRIDOR_MIN_KM = 18;
const CORRIDOR_MAX_KM = 50;
const CORRIDOR_DEFAULT_KM = { large: 32, medium: 20 } as const;
/** Longest corridor anywhere (for distance pre-checks). */
const CORRIDOR_KM = CORRIDOR_MAX_KM;
/** Weight fades from 1 at the runway to this at the far end (traffic there is higher and more spread out). */
const CORRIDOR_FAR_WEIGHT = 0.5;
/** Corridor half-width at the runway end, and the range at the far end (for drawing). */
const CORRIDOR_NEAR_HALF_WIDTH_KM = 1.5;
const AIRPORT_TRAFFIC_KM = 20;
const CORRIDOR_WEIGHT = { large: 1, medium: 0.5 } as const;

const DEG = Math.PI / 180;
const KM_PER_DEG_LAT = 110.574;
const kmPerDegLon = (lat: number) => 111.32 * Math.cos(lat * DEG);

/** Move a point by km east/north. */
function offset(lat: number, lon: number, eastKm: number, northKm: number) {
  return { lat: lat + northKm / KM_PER_DEG_LAT, lon: lon + eastKm / kmPerDegLon(lat) };
}

/** Distance from point P to segment AB, km (flat approximation, fine at these scales). */
function distToSegmentKm(p: { lat: number; lon: number }, a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const kx = kmPerDegLon(p.lat);
  const ax = (a.lon - p.lon) * kx;
  const ay = (a.lat - p.lat) * KM_PER_DEG_LAT;
  const bx = (b.lon - p.lon) * kx;
  const by = (b.lat - p.lat) * KM_PER_DEG_LAT;
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/** Outward direction (true bearing) beyond a runway end: the way arrivals come from and departures leave. */
function outwardBearing(end: RunwayEnd, other: RunwayEnd) {
  if (end.headingDeg != null) return (end.headingDeg + 180) % 360;
  const y = Math.sin((end.lon - other.lon) * DEG) * Math.cos(end.lat * DEG);
  const x = Math.cos(other.lat * DEG) * Math.sin(end.lat * DEG) - Math.sin(other.lat * DEG) * Math.cos(end.lat * DEG) * Math.cos((end.lon - other.lon) * DEG);
  return (Math.atan2(y, x) / DEG + 360) % 360;
}

export interface Corridor {
  airport: Airport;
  runwayEnd: string;
  from: { lat: number; lon: number };
  bearing: number;
  /** Parallel runways (e.g. 12L/12R) share one approach path: same group, counted once. */
  group: string;
}

export const CORRIDORS: Corridor[] = AIRPORTS.flatMap((a) => {
  const list = a.runways.flatMap((r) =>
    r.ends.map((end, i) => ({ airport: a, runwayEnd: end.ident, from: { lat: end.lat, lon: end.lon }, bearing: outwardBearing(end, r.ends[1 - i]!), group: '' })),
  );
  // Group ends whose outward bearings are within 10° of each other.
  const groups: number[] = [];
  for (const c of list.sort((x, y) => x.bearing - y.bearing)) {
    let g = groups.findIndex((b) => Math.abs(((c.bearing - b + 540) % 360) - 180) <= 10);
    if (g === -1) g = groups.push(c.bearing) - 1;
    c.group = `${a.ident}:${g}`;
  }
  return list;
});

/** Corridor length and far-end half-width for an airport, from measured traffic when we have it. */
function corridorShape(a: Airport): { km: number; halfWidth: number; measured: boolean; traffic: number } {
  const t = airportTraffic(a);
  if (t == null) {
    const km = CORRIDOR_DEFAULT_KM[a.type];
    return { km, halfWidth: a.type === 'large' ? 5 : 3.5, measured: false, traffic: 0 };
  }
  return {
    km: Math.min(CORRIDOR_MAX_KM, CORRIDOR_MIN_KM + 10 * Math.sqrt(t)),
    halfWidth: Math.min(8, 3 + 1.5 * Math.sqrt(t)),
    measured: true,
    traffic: t,
  };
}

/** Average planes below 10,000 ft within 20 km of the airport, or null without enough data. */
function airportTraffic(a: Airport): number | null {
  if (!cells || cells.polls < MIN_POLLS) return null;
  const hit = trafficCache.get(a.ident);
  if (hit !== undefined) return hit;
  const c0 = trafficCell(a.lat, a.lon);
  const [i0, j0] = c0.key.split(':').map(Number) as [number, number];
  const span = Math.ceil(AIRPORT_TRAFFIC_KM / (TRAFFIC_CELL_DEG * 85)) + 1;
  let total = 0;
  let any = false;
  for (let i = i0 - span; i <= i0 + span; i++) {
    for (let j = j0 - span; j <= j0 + span; j++) {
      const v = cells.low.get(`${i}:${j}`);
      if (v === undefined) continue;
      any = true;
      if (haversineKm(a.lat, a.lon, (i + 0.5) * TRAFFIC_CELL_DEG, (j + 0.5) * TRAFFIC_CELL_DEG) <= AIRPORT_TRAFFIC_KM) total += v;
    }
  }
  const out = any ? total : null;
  trafficCache.set(a.ident, out);
  return out;
}

const pointAlong = (c: Corridor, km: number) => offset(c.from.lat, c.from.lon, Math.sin(c.bearing * DEG) * km, Math.cos(c.bearing * DEG) * km);

/** Nearest airport whose protection zone contains the point, if any. */
export function protectionZoneAt(lat: number, lon: number) {
  for (const a of AIRPORTS) {
    if (haversineKm(lat, lon, a.lat, a.lon) > 15) continue;
    const limit = PROTECT_KM[a.type];
    const near = a.runways.length
      ? a.runways.some((r) => distToSegmentKm({ lat, lon }, r.ends[0], r.ends[1]) < limit)
      : haversineKm(lat, lon, a.lat, a.lon) < limit;
    if (near) return a;
  }
  return null;
}

/** Weighted km of estimated corridor centerline inside a circle, and which airports they belong to. */
function corridorExposure(z: ZoneCenter) {
  const byGroup = new Map<string, number>();
  const airports = new Map<string, Airport>();
  for (const c of CORRIDORS) {
    if (haversineKm(z.lat, z.lon, c.from.lat, c.from.lon) > z.radiusKm + CORRIDOR_KM) continue;
    const len = corridorShape(c.airport).km;
    let inside = 0;
    for (let d = 0.25; d < len; d += 0.5) {
      const p = pointAlong(c, d);
      if (haversineKm(z.lat, z.lon, p.lat, p.lon) <= z.radiusKm) inside += 0.5 * (1 - (1 - CORRIDOR_FAR_WEIGHT) * (d / len));
    }
    if (inside > 0) {
      const km = inside * CORRIDOR_WEIGHT[c.airport.type];
      byGroup.set(c.group, Math.max(byGroup.get(c.group) ?? 0, km));
      airports.set(c.airport.ident, c.airport);
    }
  }
  return { km: [...byGroup.values()].reduce((s, v) => s + v, 0), airports: [...airports.values()] };
}

/** Airports whose runways are inside the circle. */
function airportsInside(z: ZoneCenter) {
  return AIRPORTS.filter((a) =>
    a.runways.length
      ? a.runways.some((r) => distToSegmentKm(z, r.ends[0], r.ends[1]) <= z.radiusKm)
      : haversineKm(z.lat, z.lon, a.lat, a.lon) <= z.radiusKm,
  );
}

// ─── Measured density ───────────────────────────────────────────────────────

/** Need at least this many polls (~15 minutes) before density counts. */
const MIN_POLLS = 90;
const CACHE_MS = 5 * 60 * 1000;

interface DensityGrid {
  polls: number;
  /** cell key → average airborne airliners present at any moment. */
  avg: Map<string, number>;
  /** Mean of `expectedIn` over circles placed all across the coverage area. */
  baseline: number;
  at: number;
}
type Area = { lat: number; lon: number; radiusKm: number };
let cells: { polls: number; avg: Map<string, number>; low: Map<string, number>; at: number } | null = null;
const trafficCache = new Map<string, number | null>();
const baselines = new Map<string, { value: number; at: number }>();

/**
 * Measured density, cached for a few minutes: per-cell averages (shared), and the baseline for
 * one coverage area (the average circle across that area, sampled every ~22 km).
 */
export async function densityGrid(db: Db, coverage: Area): Promise<DensityGrid> {
  if (!cells || Date.now() - cells.at > CACHE_MS) {
    const [pollsRow] = await db.select().from(counters).where(eq(counters.key, 'traffic_polls'));
    const polls = pollsRow?.value ?? 0;
    const rows = polls ? await db.select().from(trafficCells) : [];
    cells = {
      polls,
      avg: new Map(rows.map((r) => [r.cell, r.aircraftPolls / polls])),
      low: new Map(rows.map((r) => [r.cell, r.lowPolls / polls])),
      at: Date.now(),
    };
    trafficCache.clear();
    baselines.clear();
  }
  const key = `${coverage.lat.toFixed(2)},${coverage.lon.toFixed(2)},${Math.round(coverage.radiusKm)}`;
  let base = baselines.get(key);
  if (!base) {
    let sum = 0;
    let n = 0;
    const reach = coverage.radiusKm - ZONE_RADIUS_KM;
    for (let dLat = -reach; dLat <= reach; dLat += 22) {
      for (let dLon = -reach; dLon <= reach; dLon += 22) {
        if (Math.hypot(dLat, dLon) > reach) continue;
        const c = offset(coverage.lat, coverage.lon, dLon, dLat);
        sum += expectedIn(cells, { lat: c.lat, lon: c.lon, radiusKm: ZONE_RADIUS_KM });
        n++;
      }
    }
    base = { value: n ? sum / n : 0, at: cells.at };
    baselines.set(key, base);
  }
  return { polls: cells.polls, avg: cells.avg, baseline: base.value, at: cells.at };
}

/** Average number of airborne airliners inside a circle at any moment (measured). */
export function expectedIn(g: Pick<DensityGrid, 'avg'>, z: ZoneCenter) {
  const span = Math.ceil(z.radiusKm / (TRAFFIC_CELL_DEG * 85)) + 1;
  const c0 = trafficCell(z.lat, z.lon);
  const [i0, j0] = c0.key.split(':').map(Number) as [number, number];
  let total = 0;
  for (let i = i0 - span; i <= i0 + span; i++) {
    for (let j = j0 - span; j <= j0 + span; j++) {
      const v = g.avg.get(`${i}:${j}`);
      if (!v) continue;
      const lat = (i + 0.5) * TRAFFIC_CELL_DEG;
      const lon = (j + 0.5) * TRAFFIC_CELL_DEG;
      if (haversineKm(z.lat, z.lon, lat, lon) <= z.radiusKm) total += v;
    }
  }
  return total;
}

// ─── The score ──────────────────────────────────────────────────────────────

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const round05 = (v: number) => Math.round(v * 20) / 20;
const names = (as: Airport[]) => as.map((a) => a.iata ?? a.ident).join(', ');

/** Fairness of a zone at `z`, given the pilot's other zones. */
export async function evaluateFairness(db: Db, z: ZoneCenter, others: ZoneCenter[], coverage: Area): Promise<FairnessReport> {
  const reasons: FairnessReason[] = [];

  // 1. Verified: a center right by an airport's runways is allowed (lots of players live near one)
  // but halves the XP of low planes there, on top of the corridor penalty.
  const protectedBy = protectionZoneAt(z.lat, z.lon);
  const airport = protectedBy ? AIRPORT_CENTER_FACTOR : 1;
  if (protectedBy) {
    reasons.push({
      source: 'verified',
      severity: 'high',
      text: `Within ${PROTECT_KM[protectedBy.type]} km of the runways at ${protectedBy.name} (${protectedBy.iata ?? protectedBy.ident}), so planes below 10,000 ft here pay half as much XP.`,
    });
  }
  const inside = airportsInside(z);
  if (inside.length) {
    reasons.push({ source: 'verified', severity: 'high', text: `Covers the runways of ${names(inside)}, where every arrival and departure passes low.` });
  }
  // (Airport and corridor penalties only touch planes below 10,000 ft: see lowMultiplier.)

  // 2. Estimated: approach and departure corridors along runway centerlines (sized by traffic).
  const g = await densityGrid(db, coverage);
  const exposure = corridorExposure(z);
  const sized = exposure.airports.map((a) => ({ a, ...corridorShape(a) }));
  const corridors = clamp(1 / (1 + exposure.km / 12), 0.35, 1);
  if (exposure.km >= 1) {
    reasons.push({
      source: 'estimated',
      severity: corridors < 0.6 ? 'high' : 'moderate',
      text: `About ${Math.round(exposure.km)} km of estimated approach and departure corridors for ${names(exposure.airports)} run through it, so planes below 10,000 ft here pay ${fmtMultiplier(corridors).replace(' XP', '')}. ${sized
        .map((x) => (x.measured ? `${x.a.iata ?? x.a.ident}'s reach ${Math.round(x.km)} km, sized by its measured traffic.` : `${x.a.iata ?? x.a.ident}'s use a default ${Math.round(x.km)} km until its traffic is measured.`))
        .join(' ')}`,
    });
  }

  // 3. Measured: how busy the area is compared with an average spot in our coverage.
  let density = 1;
  if (g.polls < MIN_POLLS || g.baseline <= 0) {
    reasons.push({
      source: 'measured',
      severity: 'info',
      text:
        g.polls < MIN_POLLS
          ? `Not enough traffic measured yet (${Math.round((g.polls * 10) / 60)} of 15 minutes), so busyness isn't scored.`
          : "No traffic measured in this area yet (it's new), so busyness isn't scored until it builds up.",
    });
  } else {
    const ratio = expectedIn(g, z) / g.baseline;
    density = clamp(ratio > 0 ? ratio ** -0.5 : 1.25, 0.45, 1.25);
    const hours = Math.round((g.polls * 10) / 3600);
    const span = g.polls * 10 >= 5400 ? `${hours} h` : `${Math.round((g.polls * 10) / 60)} min`;
    if (ratio >= 1.5) {
      reasons.push({
        source: 'measured',
        severity: ratio >= 3 ? 'high' : 'moderate',
        text: `${ratio.toFixed(1)}× the traffic of an average spot in our coverage (measured over ${span}).`,
      });
    } else if (ratio <= 0.8) {
      reasons.push({ source: 'measured', severity: 'info', text: `Quieter than average (${ratio.toFixed(1)}×, measured over ${span}): fewer planes, more XP each.` });
    } else {
      reasons.push({ source: 'measured', severity: 'info', text: `About average traffic for our coverage (measured over ${span}).` });
    }
  }

  // 4. Rule: overlapping your own zones gives diminishing returns, and heavy stacking is refused.
  const share = overlapShare(z, others);
  const overlap = clamp(1 - share, 0, 1);
  if (share > MAX_ZONE_OVERLAP) {
    reasons.push({ source: 'rule', severity: 'blocked', text: `Overlaps your other zones by ${Math.round(share * 100)}%. The limit is ${Math.round(MAX_ZONE_OVERLAP * 100)}%.` });
  } else if (share > 0.01) {
    reasons.push({ source: 'rule', severity: 'moderate', text: `Overlaps your other zones by ${Math.round(share * 100)}%, so it pays ${Math.round(share * 100)}% less.` });
  }

  const multiplier = round05(clamp(density * overlap, 0.3, 1.25));
  const lowMultiplier = round05(clamp(density * overlap * corridors * airport, 0.3, 1.25));
  const blocked = reasons.some((r) => r.severity === 'blocked');
  // Rate on a blend: in an airport area roughly half of what you can catch is low traffic.
  const effective = corridors < 1 || airport < 1 ? (multiplier + lowMultiplier) / 2 : multiplier;
  const rating = blocked ? 'blocked' : effective < 0.6 ? 'high' : effective < 0.9 ? 'moderate' : 'low';
  return {
    rating,
    multiplier,
    lowMultiplier,
    reasons,
    factors: { density: round05(density), corridors: round05(corridors), overlap: round05(overlap) },
  };
}

// ─── Map overlay ────────────────────────────────────────────────────────────

type Ring = [number, number][];

/** Rounded buffer around a runway segment (protection zone outline). */
function capsule(a: RunwayEnd, b: RunwayEnd, rKm: number): Ring {
  const ring: Ring = [];
  const bearing = Math.atan2((b.lon - a.lon) * kmPerDegLon(a.lat), (b.lat - a.lat) * KM_PER_DEG_LAT);
  for (const [end, start] of [
    [b, bearing - Math.PI / 2],
    [a, bearing + Math.PI / 2],
  ] as const) {
    for (let k = 0; k <= 12; k++) {
      const t = start + (k / 12) * Math.PI;
      const p = offset(end.lat, end.lon, Math.sin(t) * rKm, Math.cos(t) * rKm);
      ring.push([p.lon, p.lat]);
    }
  }
  ring.push(ring[0]!);
  return ring;
}

function corridorPolygon(c: Corridor): Ring {
  const side = (km: number, half: number, s: number) => {
    const p = pointAlong(c, km);
    const t = (c.bearing + 90 * s) * DEG;
    const q = offset(p.lat, p.lon, Math.sin(t) * half, Math.cos(t) * half);
    return [q.lon, q.lat] as [number, number];
  };
  const { km, halfWidth } = corridorShape(c.airport);
  const w0 = CORRIDOR_NEAR_HALF_WIDTH_KM;
  const ring: Ring = [side(0, w0, 1), side(km, halfWidth, 1), side(km, halfWidth, -1), side(0, w0, -1)];
  ring.push(ring[0]!);
  return ring;
}

/** GeoJSON for the map: verified protection zones and estimated corridors within an area. */
export async function fairnessGeoJson(db: Db, area: Area) {
  await densityGrid(db, area); // corridor sizes come from measured traffic
  const near = (lat: number, lon: number) => haversineKm(area.lat, area.lon, lat, lon) <= area.radiusKm + CORRIDOR_KM + 20;
  const features = [
    ...AIRPORTS.filter((a) => near(a.lat, a.lon)).flatMap((a) =>
      a.runways.map((r) => ({
        type: 'Feature' as const,
        properties: { kind: 'protected', airport: a.iata ?? a.ident, name: a.name },
        geometry: { type: 'Polygon' as const, coordinates: [capsule(r.ends[0], r.ends[1], PROTECT_KM[a.type])] },
      })),
    ),
    ...CORRIDORS.filter((c) => near(c.from.lat, c.from.lon)).map((c) => ({
      type: 'Feature' as const,
      properties: { kind: 'corridor', airport: c.airport.iata ?? c.airport.ident, runway: c.runwayEnd, weight: CORRIDOR_WEIGHT[c.airport.type], km: Math.round(corridorShape(c.airport).km) },
      geometry: { type: 'Polygon' as const, coordinates: [corridorPolygon(c)] },
    })),
  ];
  return { type: 'FeatureCollection' as const, features };
}

/** Density cells as weighted points (for a heatmap), measured. */
export async function densityGeoJson(db: Db, coverage: Area) {
  const g = await densityGrid(db, coverage);
  const features = [...g.avg.entries()]
    .filter(([, v]) => v > 0)
    .map(([key, v]) => {
      const [i, j] = key.split(':').map(Number) as [number, number];
      return { i, j, v };
    })
    .filter(({ i, j }) => haversineKm(coverage.lat, coverage.lon, (i + 0.5) * TRAFFIC_CELL_DEG, (j + 0.5) * TRAFFIC_CELL_DEG) <= coverage.radiusKm)
    .map(({ i, j, v }) => {
      return {
        type: 'Feature' as const,
        properties: { v: Math.round(v * 1000) / 1000 },
        geometry: { type: 'Point' as const, coordinates: [(j + 0.5) * TRAFFIC_CELL_DEG, (i + 0.5) * TRAFFIC_CELL_DEG] },
      };
    });
  return { type: 'FeatureCollection' as const, polls: g.polls, features };
}
