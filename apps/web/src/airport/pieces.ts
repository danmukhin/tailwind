import { PIECES, type PieceId } from '@tw/shared';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * My Airport's buildings as low-poly models, one per piece and level, in the app's palette.
 * No model files: boxes, cylinders, extruded arcs and glass. Everything is in plot-local meters-ish
 * units: the plot is PLOT_W × PLOT_D centred on the origin, and local +z faces the runway.
 * Each level is visibly grander than the one before. A finished building is merged into one mesh
 * per material, so a busy airport stays a handful of draw calls.
 */

export const PLOT_W = 160;
export const PLOT_D = 150;
/** Planes are shrunk a little so a row of gates fits a plot, like a model railway. */
export const PLANE_SCALE = 0.7;

/** Plot centres in the world (x along the runway; north plots at -z). */
export const PLOT_POS: Record<string, { x: number; z: number; rot: number }> = Object.fromEntries(
  (['n', 's'] as const).flatMap((side) =>
    [-255, -85, 85, 255].map((x, i) => [`${side}${i + 1}`, { x, z: side === 'n' ? -175 : 175, rot: side === 'n' ? 0 : Math.PI }]),
  ),
);

export const C = {
  grass: '#C4DDCB',
  grassDark: '#A6CBB3',
  board: '#1E2A4A',
  tarmac: '#4A5470',
  taxiway: '#6B7590',
  apron: '#BAC3D7',
  wall: '#F7F9FD',
  wallShade: '#E8EDFA',
  roof: '#AEB9D6',
  roofDark: '#56617F',
  glass: '#3F6E86',
  jade: '#0F7A68',
  jadeSoft: '#DDECEA',
  ink: '#1E2A4A',
  white: '#FFFFFF',
  red: '#D2553F',
  bridge: '#DCE3F5',
  steel: '#8E99B5',
  lamp: '#FFF6D8',
  tree: '#5E9F86',
  treeLight: '#7DB59B',
  trunk: '#8A7560',
  water: '#8DB3C4',
};

/** Shared materials by colour (kept for the scene's life, disposed with it). */
const mats = new Map<string, THREE.MeshStandardMaterial>();
export function mat(color: string, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const k = `${color}|${JSON.stringify(opts)}`;
  let m = mats.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...opts });
    mats.set(k, m);
  }
  return m;
}
export function disposeMaterials() {
  mats.forEach((m) => m.dispose());
  mats.clear();
}

type Paint = string | THREE.Material;
const paint = (c: Paint) => (typeof c === 'string' ? mat(c) : c);

/** A box sitting on y = `y` (its bottom), centred at x, z. */
export function box(w: number, h: number, d: number, color: Paint, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), paint(color));
  m.position.set(x, y + h / 2, z);
  m.castShadow = h > 1;
  m.receiveShadow = true;
  return m;
}

/** A cylinder (or a tapered one with `rTop`) standing on y. */
function cyl(r: number, h: number, color: Paint, x = 0, y = 0, z = 0, seg = 20, rTop = r) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, r, h, seg), paint(color));
  m.position.set(x, y + h / 2, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function mesh(geo: THREE.BufferGeometry, color: Paint, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, paint(color));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** A flat box (markings, pads): no shadow. */
function flat(w: number, h: number, d: number, color: Paint, x = 0, y = 0, z = 0) {
  const m = box(w, h, d, color, x, y, z);
  m.castShadow = false;
  return m;
}

/** A box laid along the ground plan from (x0, z0) to (x1, z1), w wide and h tall, bottom at y. */
function beam(x0: number, z0: number, x1: number, z1: number, w: number, h: number, color: Paint, y = 0) {
  const m = box(w, h, Math.hypot(x1 - x0, z1 - z0), color, (x0 + x1) / 2, y, (z0 + z1) / 2);
  m.rotation.y = Math.atan2(x1 - x0, z1 - z0);
  return m;
}

const glass = () => mat(C.glass, { roughness: 0.15, metalness: 0.35 });
const lamp = () => mat(C.lamp, { emissive: C.lamp, emissiveIntensity: 0.8 });
const leafy = (c: string) => mat(c, { flatShading: true });

// ── Shapes ──

/**
 * A curved roof: a circular arc `span` across (along z) rising `rise` in the middle, `t` thick,
 * running `length` along x and centred on x = 0. Its low edges sit at y = 0. `solid` fills the arc
 * down to its chord (for glazed gable ends under a roof).
 */
function archGeo(span: number, rise: number, t: number, length: number, solid = false, seg = 16) {
  const R = (span * span) / 4 / (2 * rise) + rise / 2;
  const cy = rise - R;
  const a = Math.asin(span / 2 / R);
  const at = (i: number, drop: number) => {
    const th = -a + (2 * a * i) / seg;
    return new THREE.Vector2(R * Math.sin(th), cy + R * Math.cos(th) - drop);
  };
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= seg; i++) pts.push(at(i, 0));
  if (!solid) for (let i = seg; i >= 0; i--) pts.push(at(i, t));
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: length, bevelEnabled: false });
  geo.rotateY(Math.PI / 2);
  geo.translate(-length / 2, solid ? 0 : t, 0);
  return geo;
}

/** How far an arc `span` across and `rise` high stands above its ends at `u` from its middle. */
function arcHeight(span: number, rise: number, u: number) {
  const R = (span * span) / 4 / (2 * rise) + rise / 2;
  return Math.sqrt(R * R - u * u) - Math.sqrt(R * R - (span * span) / 4);
}

/**
 * A barrel roof on a block `d` deep whose top is at y: it overhangs `over` front and back, its eaves
 * meeting the block's top at the walls, and the space under the curve is filled with `fill`
 * (glass gables) `length - 1.5` long.
 */
function barrelRoof(g: THREE.Group, d: number, over: number, rise: number, length: number, y: number, z: number, color: Paint, fill: Paint | null) {
  const S = d + 2 * over;
  const dy = arcHeight(S, rise, d / 2);
  g.add(mesh(archGeo(S, rise, 1.1, length), color, 0, y - dy, z));
  if (fill) g.add(mesh(archGeo(d - 0.2, rise - dy, 0, length - 1.5, true), fill, 0, y, z));
}

/** A prism from a cross-section in (z, y), running `length` along x and centred on x = 0. */
function prismGeo(pts: [number, number][], length: number) {
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(u, v))), { depth: length, bevelEnabled: false });
  geo.rotateY(Math.PI / 2);
  geo.translate(-length / 2, 0, 0);
  return geo;
}

/** The outline of a hangar: straight walls `wallH` high, then a shallow arch rising `rise` more. */
function hangarOutline(W: number, wallH: number, rise: number, seg = 18) {
  const R = (W * W) / 4 / (2 * rise) + rise / 2;
  const cy = wallH + rise - R;
  const arc = (r: number, half: number, reverse: boolean) => {
    const a = Math.asin(half / r);
    const out: THREE.Vector2[] = [];
    for (let i = 0; i <= seg; i++) {
      const k = reverse ? seg - i : i;
      const th = -a + (2 * a * k) / seg;
      out.push(new THREE.Vector2(r * Math.sin(th), cy + r * Math.cos(th)));
    }
    return out;
  };
  return { R, arc };
}

/** A hangar's barrel shell (open both ends), `t` thick, from z = 0 to z = length. */
function shellGeo(W: number, wallH: number, rise: number, t: number, length: number) {
  const { R, arc } = hangarOutline(W, wallH, rise);
  const pts = [new THREE.Vector2(-W / 2, 0), ...arc(R, W / 2, false), new THREE.Vector2(W / 2, 0), new THREE.Vector2(W / 2 - t, 0)];
  const inner = arc(R - t, W / 2 - t, true);
  pts.push(...inner, new THREE.Vector2(-W / 2 + t, 0));
  return new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: length, bevelEnabled: false });
}

/** The hangar's solid end wall, `t` thick, from z = 0. */
function endWallGeo(W: number, wallH: number, rise: number, t: number) {
  const { R, arc } = hangarOutline(W, wallH, rise);
  const pts = [new THREE.Vector2(-W / 2, 0), ...arc(R, W / 2, false), new THREE.Vector2(W / 2, 0)];
  return new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: t, bevelEnabled: false });
}

// ── Details ──

/** A glass curtain wall facing +z with white mullions every `pitch` and `rows` transoms. */
function curtain(g: THREE.Group, w: number, h: number, x: number, y: number, z: number, pitch = 4.5, rows = 1) {
  g.add(box(w, h, 0.4, glass(), x, y, z));
  const n = Math.max(1, Math.round(w / pitch));
  for (let i = 0; i <= n; i++) g.add(box(0.4, h, 0.7, C.wall, x - w / 2 + (i * w) / n, y, z));
  for (let r = 1; r <= rows; r++) g.add(flat(w, 0.35, 0.7, C.wall, x, y + (h * r) / (rows + 1), z));
}

/** An apron floodlight mast. */
function mast(g: THREE.Group, x: number, z: number, h = 16) {
  g.add(cyl(0.35, h, C.steel, x, 0, z, 6));
  g.add(box(3.2, 0.9, 1.4, C.ink, x, h, z));
  g.add(flat(2.8, 0.2, 1.1, lamp(), x, h - 0.15, z));
}

/** A jade name board with a white stripe, facing +z. */
function sign(g: THREE.Group, w: number, x: number, y: number, z: number) {
  g.add(box(w, 2.2, 0.5, C.jade, x, y, z));
  g.add(flat(w * 0.66, 0.45, 0.56, C.white, x, y + 0.9, z));
}

/** A small round tree. */
function bushTree(g: THREE.Group, x: number, z: number, s = 1) {
  g.add(cyl(0.5 * s, 2.4 * s, C.trunk, x, 0, z, 5));
  const crown = mesh(new THREE.IcosahedronGeometry(3.2 * s, 0), leafy(C.treeLight), x, 4.4 * s, z);
  crown.scale.y = 0.75;
  g.add(crown);
}

/** A wheel lying across x, touching the ground. */
function wheel(x: number, z: number, r = 0.9, w = 0.7) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 10), mat(C.ink));
  m.rotation.z = Math.PI / 2;
  m.position.set(x, r, z);
  m.castShadow = true;
  return m;
}

/** A parked car facing +z (rotate the result to turn it). */
function car(color: string) {
  const c = new THREE.Group();
  c.add(box(2.3, 1.0, 4.6, color, 0, 0.3, 0));
  c.add(box(2.0, 0.8, 2.4, glass(), 0, 1.3, -0.3));
  c.add(box(2.02, 0.12, 2.2, color, 0, 2.05, -0.3));
  return c;
}

const CAR_COLORS = [C.wall, C.ink, C.jade, C.roof, C.roofDark, C.wallShade, C.red, C.steel];

/** A rescue truck facing +z. */
function fireTruck(x: number, z: number, ladder: boolean) {
  const t = new THREE.Group();
  t.add(box(4.2, 0.8, 11.4, C.ink, 0, 0.7, 0));
  for (const wz of [-3.8, -1.6, 3.6]) for (const wx of [-1.9, 1.9]) t.add(wheel(wx, wz, 0.95));
  t.add(box(4.6, 3.3, 7.8, C.red, 0, 1.4, -1.6));
  t.add(box(4.6, 2.7, 3.2, C.red, 0, 1.4, 4.0));
  t.add(flat(4.2, 1.1, 0.3, glass(), 0, 2.6, 5.62));
  t.add(flat(4.66, 0.45, 7.8, C.white, 0, 2.7, -1.6));
  t.add(flat(2.6, 0.35, 0.7, lamp(), 0, 4.1, 4.4));
  if (ladder) {
    t.add(box(1.4, 0.5, 9.6, C.steel, 0, 4.7, -0.6));
    t.add(box(1.8, 0.8, 1.6, C.steel, 0, 4.7, -4.6));
  } else {
    t.add(cyl(0.7, 0.8, C.ink, 0, 4.7, 0.8, 8));
    t.add(beam(0, 0.8, 0, 3.4, 0.45, 0.45, C.ink, 5.2));
  }
  t.position.set(x, 0.3, z);
  return t;
}

/** Gate spacing and where a parked plane's centre sits, per piece (plot-local). */
const GATES: Partial<Record<PieceId, { pitch: number; z: number }>> = {
  terminal: { pitch: 26, z: -18 },
  regional: { pitch: 24, z: -26 },
  widebody: { pitch: 50, z: -8 },
  cargo: { pitch: 50, z: -6 },
  hangar: { pitch: 70, z: -24 },
};
/** How far a parked plane's nose reaches ahead of its centre (for the stop bar). */
const NOSE: Partial<Record<PieceId, number>> = { terminal: 15, regional: 12, widebody: 22, cargo: 22 };

/** Where gate `i` of a piece's `n` gates is, in plot-local x, z. Planes park nose -z. */
export function spotLocal(piece: PieceId, i: number, n: number) {
  const g = GATES[piece] ?? { pitch: 30, z: 0 };
  return { x: (i - (n - 1) / 2) * g.pitch, z: g.z };
}

/** A building's width for its gates. */
const span = (piece: PieceId, n: number, min: number) => Math.max(min, n * (GATES[piece]?.pitch ?? 30) + 10);

/** The concrete apron in front of a building with gates, just wide enough, and a lane out to the taxiway. */
function apron(g: THREE.Group, from: number, w: number) {
  const to = 40;
  const aw = Math.min(PLOT_W - 4, w + 16);
  g.add(flat(aw, 0.3, to - from, C.apron, 0, 0, (from + to) / 2));
  g.add(flat(12, 0.25, PLOT_D / 2 - to + 2, C.taxiway, 0, 0, (to + PLOT_D / 2) / 2));
  // The apron's edge line and a service road along the building.
  g.add(flat(aw - 4, 0.06, 0.6, C.white, 0, 0.3, to - 1.5));
  for (const dz of [6, 9.5]) g.add(flat(aw - 4, 0.06, 0.4, C.white, 0, 0.3, from + dz));
}

/** A white lead-in line and stop bar for each gate (when it's built). */
function standMarks(g: THREE.Group, piece: PieceId, n: number) {
  const nose = NOSE[piece] ?? 15;
  for (let i = 0; i < n; i++) {
    const { x, z } = spotLocal(piece, i, n);
    const from = z - nose;
    g.add(flat(0.6, 0.06, 39 - from, C.white, x, 0.3, (from + 39) / 2));
    g.add(flat(7, 0.06, 0.9, C.white, x, 0.3, from - 0.5));
  }
}

/** A jet bridge from the building face at (x0, z0) to a plane's door at (x1, z1), floor at y. */
function jetBridge(g: THREE.Group, x0: number, z0: number, x1: number, z1: number, y: number) {
  const rz = z0 + 3.5;
  g.add(box(2.4, 2.6, 3.6, C.bridge, x0, y, z0 + 1.6));
  g.add(cyl(2.1, 3.2, C.bridge, x0, y - 0.3, rz, 10));
  g.add(cyl(0.55, y - 0.3, C.steel, x0, 0, rz, 6));
  const ex = x1;
  const ez = z1 - 1.6;
  g.add(beam(x0, rz, ex, ez, 2.4, 2.6, C.bridge, y));
  g.add(beam(x0, rz, ex, ez, 2.5, 0.6, glass(), y + 1.3));
  g.add(box(3.4, 3.1, 3.2, C.bridge, x1, y - 0.25, z1));
  g.add(flat(3.0, 0.3, 0.4, C.ink, x1, y - 0.25, z1 + 1.7));
  const lx = x0 + (ex - x0) * 0.74;
  const lz = rz + (ez - rz) * 0.74;
  g.add(box(0.45, y, 0.45, C.steel, lx - 0.9, 0, lz), box(0.45, y, 0.45, C.steel, lx + 0.9, 0, lz), box(3, 0.9, 1.4, C.ink, lx, 0, lz));
}

/** A baggage tug pulling carts, facing +x. */
function bagTrain(g: THREE.Group, x: number, z: number, carts: number) {
  g.add(box(3, 1.4, 2, C.white, x, 0.3, z));
  g.add(box(1.2, 0.9, 1.8, glass(), x + 0.4, 1.7, z));
  for (let k = 0; k < carts; k++) g.add(box(2.6, 1.3, 1.9, C.roof, x - 3.6 - k * 3.2, 0.4, z));
}

// ── Buildings ──

/** One plot's model for a piece at a level (1-based). */
export function buildPiece(piece: PieceId, level: number): THREE.Group {
  const g = new THREE.Group();
  const gates = PIECES[piece].levels[level - 1]?.gates ?? 0;

  switch (piece) {
    case 'terminal': {
      const w = Math.min(span(piece, gates, 70), PLOT_W - 4);
      const front = -47;
      apron(g, front + 1, w);
      const h = [9, 11, 12.5][level - 1] ?? 9;
      const d = 24;
      const zc = front - d / 2;
      g.add(box(w + 2, 0.8, d + 2, C.wallShade, 0, 0, zc));
      g.add(box(w, h, d, C.wall, 0, 0, zc));
      curtain(g, w - 4, h - 2.6, 0, 1.4, front + 0.2, 4.5, level >= 2 ? 2 : 1);
      // A barrel roof overhanging the glass, glazed at its gable ends.
      const rise = 2.5 + level;
      barrelRoof(g, d, 4, rise, w + 5, h, zc, C.roof, glass());
      if (level >= 2) g.add(flat(w + 5.2, 1.2, 0.5, C.jade, 0, h - arcHeight(d + 8, rise, d / 2) - 0.05, front + 3.9));
      if (level >= 3) {
        // A tall central hall with its own higher arch.
        const hw = w * 0.34;
        g.add(box(hw, h + 5, d + 3, C.wall, 0, 0, zc - 0.5));
        curtain(g, hw - 3, h + 2, 0, 1.4, front + 1.3, 3.6, 2);
        barrelRoof(g, d + 3, 4, rise + 2.5, hw + 4, h + 5, zc - 0.5, C.roof, glass());
        sign(g, hw * 0.5, 0, h + 1.5, front + 2.4);
      } else if (level >= 2) sign(g, 22, 0, h - 2.6, front + 0.9);
      // Jet bridges reach out to each plane's door.
      for (let i = 0; i < gates; i++) {
        const { x } = spotLocal(piece, i, gates);
        jetBridge(g, x - 5, front, x - 4.6, -30.5, 2.6);
        if (i < gates - 1 && i % 2 === 0) bagTrain(g, x + 14, front + 5, 2 + (i % 3));
      }
      for (const s of [-1, 1]) mast(g, s * Math.min(w / 2 + 2, PLOT_W / 2 - 4), front + 6, 14 + level * 2);
      standMarks(g, piece, gates);
      break;
    }
    case 'regional': {
      const w = Math.min(span(piece, gates, 46), PLOT_W - 4);
      const front = -54;
      apron(g, front + 1, w);
      const h = 6;
      g.add(box(w + 2, 0.6, 20, C.wallShade, 0, 0, front - 8.5));
      g.add(box(w, h, 17, C.wall, 0, 0, front - 8.5));
      curtain(g, w - 4, h - 1.8, 0, 0.9, front + 0.2, 4);
      // A flat roof that runs out over the walkway as a canopy on slim columns.
      g.add(box(w + 2, 0.8, 23.5, C.roof, 0, h, front - 5.6));
      g.add(flat(w + 2.1, 0.5, 0.6, C.jade, 0, h + 0.15, front + 6));
      const cols = Math.round(w / 9);
      for (let k = 0; k <= cols; k++) g.add(cyl(0.35, h, C.wall, -w / 2 + 1 + (k * (w - 2)) / cols, 0, front + 5, 6));
      for (let k = 0; k < Math.max(1, Math.round(w / 30)); k++) g.add(box(5, 1.6, 4, C.wallShade, -w / 2 + 10 + k * 26, h + 0.8, front - 12));
      if (level >= 2) {
        // An upstairs lounge with a curved roof.
        const lw = w * 0.5;
        g.add(box(lw, 4.5, 11, C.wall, 0, h + 0.8, front - 9));
        curtain(g, lw - 2, 3.2, 0, h + 1.4, front - 3.3, 3.5);
        barrelRoof(g, 11, 1.5, 2.2, lw + 3, h + 5.3, front - 9, C.roof, C.wallShade);
        sign(g, 14, 0, h + 0.8, front + 6.4);
      }
      // A zebra walkway out to each stand.
      for (let i = 0; i < gates; i++) {
        const { x } = spotLocal(piece, i, gates);
        for (let k = 0; k < 5; k++) g.add(flat(3, 0.06, 0.9, C.white, x - 6, 0.3, front + 7 + k * 1.8));
      }
      for (const s of [-1, 1]) mast(g, s * Math.min(w / 2 + 4, PLOT_W / 2 - 4), front + 8, 13);
      standMarks(g, piece, gates);
      break;
    }
    case 'widebody': {
      const w = Math.min(span(piece, gates, 60), PLOT_W - 4);
      const front = -52.5;
      apron(g, front + 0.5, w);
      const h = 12;
      g.add(box(w + 2, 0.8, 21, C.wallShade, 0, 0, front - 9.5));
      g.add(box(w, h, 19, C.wall, 0, 0, front - 9.5));
      curtain(g, w - 4, h - 2.6, 0, 1.4, front + 0.2, 5, 2);
      barrelRoof(g, 19, 4, 4.5 + level * 0.5, w + 5, h, front - 9.5, C.roofDark, glass());
      g.add(flat(w + 5.2, 1.2, 0.5, C.jade, 0, h - arcHeight(27, 4.5 + level * 0.5, 9.5) - 0.05, front + 3.9));
      if (level >= 3) {
        // A glass lantern along the pier's spine.
        g.add(box(w * 0.42, 5, 9, glass(), 0, h + 4, front - 11));
        barrelRoof(g, 9, 1.5, 2, w * 0.42 + 2, h + 9, front - 11, C.jade, glass());
      }
      if (level >= 2) sign(g, 20, 0, h - 2.4, front + 1);
      for (let i = 0; i < gates; i++) {
        const { x } = spotLocal(piece, i, gates);
        jetBridge(g, x - 7, front, x - 4.9, -26.5, 4.2);
        jetBridge(g, x + 6, front, x + 5, -21, 4.2);
      }
      for (const s of [-1, 1]) mast(g, s * Math.min(w / 2 + 3, PLOT_W / 2 - 4), front + 6, 18);
      standMarks(g, piece, gates);
      break;
    }
    case 'cargo': {
      const w = Math.min(span(piece, gates, 50), PLOT_W - 4);
      const front = -50;
      apron(g, front, w);
      const h = 9;
      const d = 24;
      const zc = front - d / 2;
      g.add(box(w, h, d, C.wallShade, 0, 0, zc));
      g.add(flat(w + 0.2, 0.8, d + 0.2, C.roof, 0, h - 2.2, zc));
      // A sawtooth roof, its glazed faces looking toward the runway.
      const teeth = 4;
      const tw = d / teeth;
      for (let k = 0; k < teeth; k++) {
        const z = zc - d / 2 + (k + 1) * tw;
        g.add(mesh(prismGeo([[0, 0], [tw, 0], [0, 3.6]], w), C.roof, 0, h, z));
        g.add(flat(w - 0.4, 3.0, 0.3, glass(), 0, h + 0.2, z + 0.2));
      }
      // Loading doors with little canopies.
      const doors = Math.max(2, Math.round((w - 20) / 12));
      for (let k = 0; k < doors; k++) {
        const x = -w / 2 + 6 + k * ((w - 26) / Math.max(1, doors - 1));
        g.add(flat(7, 6, 0.4, C.roofDark, x, 0, front + 0.1));
        g.add(flat(9, 0.4, 2.6, C.roof, x, 6.6, front + 1.2));
      }
      // An office block at one end.
      const ow = 14;
      const oh = h + 2 + level * 2;
      g.add(box(ow, oh, 14, C.wall, w / 2 - ow / 2, 0, front - 6));
      for (let f = 0; f < 1 + level; f++) g.add(flat(ow - 1.5, 1.8, 0.4, glass(), w / 2 - ow / 2, 2 + f * 3.6, front + 1.1));
      g.add(box(ow + 0.8, 0.7, 14.8, C.roofDark, w / 2 - ow / 2, oh, front - 6));
      if (level >= 2) sign(g, 10, w / 2 - ow / 2, oh - 2.8, front + 1.4);
      // Rows of air-freight containers on dollies, more as it grows.
      const uld = [C.roof, C.wallShade, C.steel, C.jadeSoft, C.roofDark];
      const n = 5 + level * 4;
      const perRow = Math.ceil(n / 2);
      for (let k = 0; k < n; k++) {
        const row = k % 2;
        const col = Math.floor(k / 2);
        const x = -((perRow - 1) * 4.4) / 2 + col * 4.4 - (row ? 2.2 : 0);
        g.add(flat(3.4, 0.5, 3.2, C.ink, x, 0.3, front + 5 + row * 5));
        g.add(box(3.2, 2.6, 3, uld[k % uld.length]!, x, 0.8, front + 5 + row * 5));
      }
      if (level >= 2) bagTrain(g, -w / 2 + 14, front + 14, 3);
      for (const s of [-1, 1]) mast(g, s * Math.min(w / 2 + 3, PLOT_W / 2 - 4), front + 8, 16);
      standMarks(g, piece, gates);
      break;
    }
    case 'hangar': {
      const aw = span(piece, gates, 60);
      apron(g, -56, aw);
      const W = 54;
      const wallH = 10;
      const rise = 11;
      const L = 48;
      const z0 = -54;
      for (let i = 0; i < gates; i++) {
        const { x } = spotLocal(piece, i, gates);
        g.add(mesh(shellGeo(W, wallH, rise, 1.2, L), C.wallShade, x, 0, z0));
        g.add(mesh(endWallGeo(W - 0.4, wallH, rise - 0.2, 0.8), C.wall, x, 0, z0));
        // Ribs over the barrel, and a darker portal round the open doors.
        for (let r = 0; r < 5; r++) g.add(mesh(shellGeo(W + 0.8, wallH, rise + 0.4, 1.2, 0.9), C.roof, x, 0, z0 + 2 + r * ((L - 6) / 4)));
        g.add(mesh(shellGeo(W + 1.4, wallH + 0.2, rise + 0.7, 2.4, 1.8), C.roofDark, x, 0, z0 + L - 1.6));
        g.add(flat(3.2, 0.4, L - 8, glass(), x, wallH + rise - 0.1, z0 + L / 2));
        // The doors, slid open to each side.
        for (const s of [-1, 1]) {
          g.add(box(6.6, wallH + 4, 0.8, C.wall, x + s * (W / 2 + 3.5), 0, z0 + L - 0.4));
          g.add(box(6.6, wallH + 4, 0.8, C.wallShade, x + s * (W / 2 + 2.9), 0, z0 + L - 1.4));
          g.add(flat(0.3, wallH + 3, 0.3, C.roof, x + s * (W / 2 + 3.5), 0.5, z0 + L + 0.05));
        }
        sign(g, 16, x, wallH + rise - 4.5, z0 + L + 0.3);
        // A workshop lean-to on any side with room.
        for (const s of [-1, 1]) {
          const wx = x + s * (W / 2 + 6);
          if (Math.abs(wx) + 5 > PLOT_W / 2 - 2 || (gates > 1 && Math.sign(x) !== s)) continue;
          g.add(box(10, 7, 26, C.wall, wx, 0, z0 + 15));
          g.add(box(10.6, 0.6, 26.6, C.roofDark, wx, 7, z0 + 15));
          g.add(flat(0.3, 1.8, 20, glass(), wx + s * 5.05, 3.6, z0 + 15));
        }
        // A tug ready to push back.
        g.add(box(3.4, 1.5, 6, C.white, x + 12, 0.3, 4));
        g.add(box(2.6, 1, 2, glass(), x + 12, 1.8, 5.2));
      }
      for (const s of [-1, 1]) mast(g, s * Math.min(aw / 2 + 4, PLOT_W / 2 - 4), 28, 16);
      break;
    }
    case 'tower': {
      g.add(flat(64, 0.3, 50, C.apron, 0, 0, -18));
      g.add(flat(10, 0.25, 50, C.taxiway, 0, 0, 32));
      // A little planted garden round the pad.
      for (const [x, z] of [[-40, -38], [-40, -18], [-40, 2], [40, -38], [40, -18], [40, 2], [-22, 18], [22, 18]] as const) bushTree(g, x, z, 1.1);
      const h = [22, 40, 58][level - 1] ?? 22;
      const sz = -6;
      // The base building.
      const bw = 22 + level * 5;
      g.add(box(bw, 7, 15, C.wall, 0, 0, -32));
      curtain(g, bw - 3, 2.6, 0, 2.6, -24.3, 3.5);
      g.add(box(bw + 1.2, 0.7, 16.2, C.roof, 0, 7, -32));
      g.add(box(6, 1.6, 4, C.wallShade, -bw / 2 + 5, 7.7, -34));
      // The shaft.
      const r0 = 3.8;
      const r1 = level >= 3 ? 2.6 : 3;
      g.add(cyl(r0, h, C.wall, 0, 0, sz, 16, r1));
      if (level >= 2) for (const f of [0.34, 0.67]) g.add(cyl(r0 - (r0 - r1) * f + 0.15, 0.8, C.jade, 0, h * f, sz, 16));
      const cabR = level >= 3 ? 7.5 : level >= 2 ? 6.2 : 5;
      if (level >= 2) {
        // A service floor just under the cab.
        g.add(cyl(cabR - 1.4, 3.4, C.wall, 0, h - 3.6, sz, 8));
        g.add(cyl(cabR - 1.3, 1, glass(), 0, h - 2.6, sz, 8));
      }
      // The glass cab: walkway, railing, raked windows, roof, mast and beacon.
      g.add(cyl(cabR + 1.1, 0.7, C.wallShade, 0, h, sz, 16));
      const rail = mesh(new THREE.TorusGeometry(cabR + 1, 0.1, 4, 32), C.ink, 0, h + 1.5, sz);
      rail.rotation.x = Math.PI / 2;
      g.add(rail);
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        g.add(flat(0.15, 0.8, 0.15, C.ink, Math.cos(a) * (cabR + 1), h + 0.7, sz + Math.sin(a) * (cabR + 1)));
      }
      g.add(cyl(cabR * 0.82, 4.6, glass(), 0, h + 0.7, sz, 8, cabR));
      g.add(cyl(cabR + 0.6, 0.8, C.ink, 0, h + 5.3, sz, 8));
      g.add(cyl(cabR * 0.45, 1.2, C.wall, 0, h + 6.1, sz, 8));
      g.add(cyl(0.22, 6, C.wall, 0, h + 7.3, sz, 6));
      const beacon = mesh(new THREE.SphereGeometry(0.6, 8, 6), mat(C.red, { emissive: C.red, emissiveIntensity: 0.6 }), 0, h + 13.6, sz);
      beacon.scale.y = 1 / 1.5;
      g.add(beacon);
      if (level >= 2) {
        // A radar on the base roof.
        g.add(cyl(0.3, 3, C.steel, bw / 2 - 4, 7.7, -34, 6));
        g.add(box(5, 1.4, 0.4, C.wall, bw / 2 - 4, 10.7, -34));
      }
      if (level >= 3) {
        const dome = mesh(new THREE.SphereGeometry(3.4, 14, 10), C.wall, -bw / 2 + 5, 11.5, -29);
        dome.scale.y = 1 / 1.5;
        g.add(dome, cyl(1.2, 3.4, C.wallShade, -bw / 2 + 5, 7.7, -29, 8));
      }
      const lot = [[-25, -2], [-19, -2], [19, -2], [25, -2]] as const;
      for (const x of [-28, -22, -16, 16, 22, 28]) g.add(flat(0.4, 0.06, 6, C.white, x, 0.3, -2));
      lot.forEach(([x, z], k) => {
        const c = car(CAR_COLORS[(k * 3) % CAR_COLORS.length]!);
        c.position.set(x, 0.3, z);
        g.add(c);
      });
      break;
    }
    case 'fire': {
      g.add(flat(124, 0.3, 74, C.apron, 0, 0, -10));
      g.add(flat(12, 0.25, 40, C.taxiway, 0, 0, 46));
      // The station: three bays, an office wing and a hose tower.
      g.add(box(48, 10, 22, C.wall, -4, 0, -32));
      g.add(box(49, 1, 23, C.red, -4, 10, -32));
      for (let k = 0; k < 3; k++) {
        const x = -19 + k * 15;
        g.add(flat(11, 8, 0.4, C.roofDark, x, 0, -20.9));
        for (let s = 1; s < 5; s++) g.add(flat(10.6, 0.15, 0.45, C.steel, x, s * 1.6, -20.8));
      }
      g.add(box(18, 7, 18, C.wall, 29, 0, -34));
      g.add(box(18.8, 0.6, 18.8, C.roof, 29, 7, -34));
      curtain(g, 15, 3, 29, 2.4, -24.9, 3.6);
      g.add(box(7, 22, 7, C.wall, -32, 0, -38));
      for (let f = 0; f < 4; f++) g.add(flat(4, 1.6, 0.3, glass(), -32, 4 + f * 4.6, -34.4));
      g.add(box(7.8, 1, 7.8, C.red, -32, 22, -38));
      g.add(cyl(0.2, 16, C.steel, 18, 0, -16, 6));
      g.add(flat(3, 2, 0.15, C.jade, 19.6, 13.8, -16));
      // Trucks out on the apron, ready to roll.
      g.add(fireTruck(-19, -4, false), fireTruck(-4, -2, true), fireTruck(11, -4, false));
      for (const x of [-26, 18]) g.add(flat(0.5, 0.06, 26, C.white, x, 0.3, -7));
      for (const s of [-1, 1]) mast(g, s * 58, 20, 14);
      break;
    }
    case 'fuel': {
      g.add(flat(134, 0.3, 104, C.apron, 0, 0, -10));
      const spots: [number, number][] = level >= 2 ? [[-40, -38], [0, -38], [40, -38], [-20, 2], [20, 2]] : [[-18, -22], [18, -22]];
      const r = level >= 2 ? 13 : 12;
      const th = level >= 2 ? 12 : 10;
      // A low earth berm round the tanks.
      const bx = level >= 2 ? 60 : 36;
      const bz0 = level >= 2 ? -56 : -39;
      const bz1 = level >= 2 ? 19 : -4;
      const bermGeo = (len: number) => prismGeo([[-3.5, 0], [3.5, 0], [1.4, 2.4], [-1.4, 2.4]], len);
      for (const z of [bz0, bz1]) g.add(mesh(bermGeo(bx * 2 + 7), C.grassDark, 0, 0, z));
      for (const x of [-bx, bx]) {
        const side = mesh(bermGeo(bz1 - bz0 - 7), C.grassDark, x, 0, (bz0 + bz1) / 2);
        side.rotation.y = Math.PI / 2;
        g.add(side);
      }
      for (const [x, z] of spots) {
        g.add(cyl(r, th, C.wall, x, 0, z, 28));
        g.add(cyl(r + 0.15, 0.6, C.roof, x, th * 0.55, z, 28));
        g.add(mesh(new THREE.ConeGeometry(r + 0.3, 2.4, 28), C.wallShade, x, th + 1.2, z));
        const rail = mesh(new THREE.TorusGeometry(r - 0.2, 0.12, 4, 28), C.steel, x, th + 1.1, z);
        rail.rotation.x = Math.PI / 2;
        g.add(rail);
        // A caged ladder up the front.
        const lz = z + r + 0.4;
        for (const s of [-0.65, 0.65]) g.add(box(0.2, th + 1, 0.2, C.roofDark, x + 3 + s, 0, lz));
        for (let k = 1; k < th; k += 1.4) g.add(flat(1.3, 0.12, 0.2, C.roofDark, x + 3, k, lz));
        g.add(flat(1.8, th - 3, 0.12, mat(C.roofDark, { transparent: true, opacity: 0.35 }), x + 3, 3, lz + 0.8));
        // Its pipe down to the manifold.
        const pipe = mesh(new THREE.CylinderGeometry(0.45, 0.45, 9, 8), C.steel, x - 3, 0.9, z + r + 4.5);
        pipe.rotation.x = Math.PI / 2;
        g.add(pipe);
      }
      for (const z of level >= 2 ? [-15, 25] : [-1]) {
        const pipe = mesh(new THREE.CylinderGeometry(0.55, 0.55, bx * 1.6, 8), C.steel, 0, 1, z);
        pipe.rotation.z = Math.PI / 2;
        g.add(pipe);
      }
      // A pump house and a fuel truck.
      const pz = level >= 2 ? 30 : 10;
      g.add(box(12, 5, 8, C.wall, -bx + 8, 0, pz), box(12.8, 0.6, 8.8, C.roofDark, -bx + 8, 5, pz));
      const truck = new THREE.Group();
      truck.add(box(4, 0.8, 12, C.ink, 0, 0.7, 0));
      for (const wz of [-4, -1.8, 4]) for (const wx of [-1.8, 1.8]) truck.add(wheel(wx, wz, 0.9));
      truck.add(box(4.2, 2.8, 3, C.wall, 0, 1.4, 4.4), flat(3.8, 1, 0.3, glass(), 0, 2.6, 5.95));
      const tank = mesh(new THREE.CylinderGeometry(2.1, 2.1, 8, 14), C.wall, 0, 3.6, -1.6);
      tank.rotation.x = Math.PI / 2;
      truck.add(tank, flat(4.3, 0.5, 8, C.jade, 0, 3.2, -1.6));
      truck.position.set(bx - 4, 0.3, pz + 2);
      g.add(truck);
      for (const s of [-1, 1]) mast(g, s * 62, pz + 6, 13);
      break;
    }
    case 'parking': {
      const rnd = seeded(7 + level);
      if (level >= 2) {
        // A parking garage: two decks and a roof, a ramp up the side, stair towers.
        g.add(flat(134, 0.3, 112, C.apron, 0, 0, -5));
        const W = 108;
        const D = 78;
        const zc = -10;
        const deck = 6;
        for (let f = 1; f <= 2; f++) {
          const y = f * deck;
          g.add(box(W, 1, D, f === 2 ? C.taxiway : C.wallShade, 0, y - 1, zc));
          for (const z of [zc - D / 2, zc + D / 2]) g.add(box(W, 1.4, 0.5, C.wall, 0, y, z));
          for (const x of [-W / 2, W / 2]) g.add(box(0.5, 1.4, D, C.wall, x, y, zc));
          for (const x of [-W / 2 + 1, -W / 4, 0, W / 4, W / 2 - 1]) for (const z of [zc - D / 2 + 1, zc, zc + D / 2 - 1]) g.add(box(1.2, deck - 1, 1.2, C.wall, x, y - deck, z));
        }
        // Roof-deck bay lines and cars on every level.
        for (const z of [zc - 22, zc - 4, zc + 14, zc + 30]) for (let k = 0; k < 11; k++) g.add(flat(0.4, 0.06, 7, C.white, -W / 2 + 6 + k * 9.6, 2 * deck, z));
        for (let f = 0; f <= 2; f++) {
          for (const z of [zc - 22, zc - 4, zc + 14, zc + 30]) {
            for (let k = 0; k < 10; k++) {
              if (rnd() > (f === 2 ? 0.45 : 0.6)) continue;
              const c = car(CAR_COLORS[Math.floor(rnd() * CAR_COLORS.length)]!);
              c.position.set(-W / 2 + 10.8 + k * 9.6, f * deck + (f ? 0 : 0.3), z);
              if (rnd() > 0.5) c.rotation.y = Math.PI;
              g.add(c);
            }
          }
        }
        const ramp = (zMid: number, y: number) => {
          const len = 34;
          const slope = Math.atan2(deck, len);
          const r = box(9, 0.8, len / Math.cos(slope), C.taxiway, W / 2 + 5.5, y, zMid);
          r.rotation.x = slope;
          const lip = box(0.4, 1.2, len / Math.cos(slope), C.wall, W / 2 + 10, y + 0.6, zMid);
          lip.rotation.x = slope;
          g.add(r, lip);
        };
        ramp(zc + 18, deck / 2 - 0.6);
        ramp(zc - 18, deck * 1.5 - 0.6);
        for (const [x, z] of [[-W / 2 + 4, zc - D / 2 + 4], [-W / 2 + 4, zc + D / 2 - 4]] as const) {
          g.add(box(7, 2 * deck + 4, 7, C.wall, x, 0, z));
          g.add(flat(0.4, 2 * deck + 1, 3, glass(), x - 3.6, 1.5, z));
          g.add(box(7.6, 0.8, 7.6, C.jade, x, 2 * deck + 4, z));
        }
        sign(g, 18, 0, 2 * deck + 0.4, zc + D / 2 + 0.4);
        for (const s of [-1, 1]) mast(g, s * 40, zc, 2 * deck + 6);
      } else {
        // A surface lot: bays, cars, planted islands, lights and a pay booth.
        g.add(flat(134, 0.3, 112, C.taxiway, 0, 0, -5));
        const rows = [-44, -26, 0, 18, 44];
        for (const z of rows) {
          for (let k = 0; k <= 12; k++) g.add(flat(0.4, 0.06, 8, C.white, -60 + k * 10, 0.3, z));
          for (let k = 0; k < 12; k++) {
            if (rnd() > 0.62) continue;
            const c = car(CAR_COLORS[Math.floor(rnd() * CAR_COLORS.length)]!);
            c.position.set(-55 + k * 10, 0.3, z);
            if (z === -26 || z === 18 || rnd() > 0.85) c.rotation.y = Math.PI;
            g.add(c);
          }
        }
        for (const z of [-35, 9]) {
          g.add(box(116, 0.6, 3, C.grassDark, 0, 0.3, z));
          for (let k = 0; k < 6; k++) bushTree(g, -50 + k * 20, z, 0.8);
        }
        for (const s of [-1, 1]) for (const z of [-13, 31]) mast(g, s * 36, z, 11);
        g.add(box(4, 3.4, 3.4, C.wall, 67, 0.3, 46), box(4.6, 0.5, 4, C.jade, 67, 3.7, 46));
        g.add(flat(7, 0.35, 0.35, C.red, 61, 1.8, 43.5));
      }
      break;
    }
    case 'runway':
      break;
  }
  const out = mergeByMaterial(g);
  // Buildings stand a bit taller than life, like a model, so they read from above.
  out.scale.y = 1.5;
  return out;
}

/** A small repeatable random generator (the same airport every time). */
function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
}

/**
 * Bake a group of many small meshes into one mesh per material (and shadow casting), so a building
 * costs a few draw calls however detailed it is.
 */
export function mergeByMaterial(g: THREE.Group): THREE.Group {
  g.updateMatrixWorld(true);
  const buckets = new Map<string, { mat: THREE.Material; cast: boolean; geos: THREE.BufferGeometry[] }>();
  g.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) return;
    const src = o.geometry as THREE.BufferGeometry;
    const geo = src.index ? src.toNonIndexed() : src.clone();
    for (const name of Object.keys(geo.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') geo.deleteAttribute(name);
    geo.clearGroups();
    geo.applyMatrix4(o.matrixWorld);
    const key = `${o.material.uuid}|${o.castShadow}`;
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { mat: o.material, cast: o.castShadow, geos: [] }));
    b.geos.push(geo);
  });
  disposeGroup(g);
  const out = new THREE.Group();
  for (const b of buckets.values()) {
    const merged = mergeGeometries(b.geos, false);
    b.geos.forEach((x) => x.dispose());
    if (!merged) continue;
    const m = new THREE.Mesh(merged, b.mat);
    m.castShadow = b.cast;
    m.receiveShadow = true;
    out.add(m);
  }
  return out;
}

/** An empty plot: a lighter pad with a dashed edge and a jade plus. */
export function emptyPlot(): THREE.Group {
  const g = new THREE.Group();
  const pad = box(PLOT_W - 8, 0.3, PLOT_D - 8, '#D4E7DA', 0, 0, 0);
  pad.castShadow = false;
  g.add(pad);
  const edge = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.PlaneGeometry(PLOT_W - 8, PLOT_D - 8)),
    new THREE.LineDashedMaterial({ color: C.jade, dashSize: 4, gapSize: 3, transparent: true, opacity: 0.6 }),
  );
  edge.rotation.x = -Math.PI / 2;
  edge.position.y = 0.4;
  edge.computeLineDistances();
  g.add(edge);
  const plus = mat(C.jade, { transparent: true, opacity: 0.75 });
  g.add(box(16, 0.4, 3, plus, 0, 0.3, 0), box(3, 0.4, 16, plus, 0, 0.3, 0));
  return g;
}

/** Free a group's geometries (materials are shared). */
export function disposeGroup(g: THREE.Object3D) {
  g.traverse((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
      o.geometry.dispose();
      if (o.material instanceof THREE.LineDashedMaterial) o.material.dispose();
    }
  });
}
