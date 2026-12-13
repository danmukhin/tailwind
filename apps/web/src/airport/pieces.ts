import { PIECES, type PieceId } from '@tw/shared';
import * as THREE from 'three';

/**
 * My Airport's buildings as simple low-poly models, one per piece and level, in the app's palette.
 * No model files: boxes, cylinders and glass. Everything is in plot-local meters-ish units: the plot
 * is PLOT_W × PLOT_D centred on the origin, and local +z faces the runway.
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
  grassDark: '#BCD8C6',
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

/** A box sitting on y = `y` (its bottom), centred at x, z. */
export function box(w: number, h: number, d: number, color: string | THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof color === 'string' ? mat(color) : color);
  m.position.set(x, y + h / 2, z);
  m.castShadow = h > 1;
  m.receiveShadow = true;
  return m;
}

function cyl(r: number, h: number, color: string | THREE.Material, x = 0, y = 0, z = 0, seg = 20) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), typeof color === 'string' ? mat(color) : color);
  m.position.set(x, y + h / 2, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

const glass = () => mat(C.glass, { roughness: 0.2, metalness: 0.3 });

/** Gate spacing and where a parked plane's centre sits, per piece (plot-local). */
const GATES: Partial<Record<PieceId, { pitch: number; z: number }>> = {
  terminal: { pitch: 26, z: -18 },
  regional: { pitch: 24, z: -26 },
  widebody: { pitch: 50, z: -8 },
  cargo: { pitch: 50, z: -6 },
  hangar: { pitch: 70, z: -24 },
};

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
  const a = box(Math.min(PLOT_W - 4, w + 16), 0.5, to - from, C.apron, 0, 0, (from + to) / 2);
  a.castShadow = false;
  const lane = box(12, 0.4, PLOT_D / 2 - to + 2, C.taxiway, 0, 0, (to + PLOT_D / 2) / 2);
  lane.castShadow = false;
  g.add(a, lane);
}

/** A white lead-in line and stop bar for each gate (when it's built). */
function standMarks(g: THREE.Group, piece: PieceId, n: number) {
  for (let i = 0; i < n; i++) {
    const { x, z } = spotLocal(piece, i, n);
    const line = box(0.7, 0.1, 30, C.white, x, 0.5, z + 12);
    line.castShadow = false;
    g.add(line);
  }
}

/** One plot's model for a piece at a level (1-based). */
export function buildPiece(piece: PieceId, level: number): THREE.Group {
  const g = new THREE.Group();
  const gates = PIECES[piece].levels[level - 1]?.gates ?? 0;

  switch (piece) {
    case 'terminal': {
      const w = span(piece, gates, 70);
      apron(g, -46, w);
      const h = [12, 15, 18][level - 1] ?? 12;
      g.add(box(w, h, 26, C.wall, 0, 0, -59));
      g.add(box(w - 2, h * 0.45, 0.6, glass(), 0, h * 0.3, -45.8));
      g.add(box(w + 3, 1.6, 29, C.roof, 0, h, -59));
      if (level >= 3) g.add(box(w * 0.5, 4, 16, C.roofDark, 0, h + 1.6, -62));
      // Jet bridges reach out to each plane's door.
      for (let i = 0; i < gates; i++) {
        const { x } = spotLocal(piece, i, gates);
        g.add(box(2.6, 3, 13, C.bridge, x - 5, 3.5, -39));
      }
      standMarks(g, piece, gates);
      break;
    }
    case 'regional': {
      const w = span(piece, gates, 46);
      apron(g, -53, w);
      g.add(box(w, 7, 18, C.wall, 0, 0, -62));
      g.add(box(w - 2, 3, 0.6, glass(), 0, 2, -52.8));
      g.add(box(w + 2, 1.2, 20, C.roof, 0, 7, -62));
      standMarks(g, piece, gates);
      break;
    }
    case 'widebody': {
      const w = span(piece, gates, 60);
      apron(g, -52, w);
      g.add(box(w, 14, 20, C.wall, 0, 0, -62));
      g.add(box(w - 2, 6, 0.6, glass(), 0, 5, -51.8));
      g.add(box(w + 3, 1.8, 23, C.jade, 0, 14, -62));
      for (let i = 0; i < gates; i++) {
        const { x } = spotLocal(piece, i, gates);
        g.add(box(2.8, 3.2, 22, C.bridge, x - 7, 5, -40));
        g.add(box(2.8, 3.2, 26, C.bridge, x + 6, 5, -38));
      }
      standMarks(g, piece, gates);
      break;
    }
    case 'cargo': {
      const w = span(piece, gates, 50);
      apron(g, -50, w);
      g.add(box(w, 12, 24, C.wallShade, 0, 0, -62));
      g.add(box(w + 2, 1.5, 26, C.roofDark, 0, 12, -62));
      // Loading doors and stacks of containers.
      for (let k = 0; k < Math.round(w / 14); k++) g.add(box(7, 7, 0.5, C.roofDark, -w / 2 + 8 + k * 14, 0, -49.9));
      const colors = [C.jade, C.ink, '#55A69C', '#D9A21B', C.roof];
      for (let k = 0; k < 4 + level * 3; k++) {
        const x = -w / 2 + 6 + ((k * 9) % (w - 10));
        g.add(box(7.5, 3, 3, colors[k % colors.length]!, x, Math.floor(k / 8) * 3, -44 + (k % 2) * 4));
      }
      standMarks(g, piece, gates);
      break;
    }
    case 'hangar': {
      apron(g, -55, span(piece, gates, 60));
      for (let i = 0; i < gates; i++) {
        const { x } = spotLocal(piece, i, gates);
        const shell = new THREE.Mesh(
          new THREE.CylinderGeometry(27, 27, 52, 24, 1, true, -Math.PI / 2, Math.PI),
          mat(C.wallShade, { side: THREE.DoubleSide }),
        );
        shell.rotation.x = -Math.PI / 2;
        shell.position.set(x, 0, -28);
        shell.castShadow = true;
        shell.receiveShadow = true;
        g.add(shell);
        const back = new THREE.Mesh(new THREE.CircleGeometry(27, 24, 0, Math.PI), mat(C.wall, { side: THREE.DoubleSide }));
        back.position.set(x, 0, -54);
        g.add(back);
        // Ribs on the roof.
        for (let r = 0; r < 4; r++) {
          const rib = new THREE.Mesh(new THREE.TorusGeometry(27.2, 0.5, 6, 24, Math.PI), mat(C.roof));
          rib.position.set(x, 0, -52 + r * 16);
          rib.castShadow = true;
          g.add(rib);
        }
      }
      break;
    }
    case 'tower': {
      const h = [22, 40, 58][level - 1] ?? 22;
      g.add(box(26, 8, 16, C.wall, 0, 0, -30));
      g.add(box(28, 1, 18, C.roof, 0, 8, -30));
      g.add(cyl(3.2, h, C.wall, 0, 0, -10));
      const cabR = level >= 3 ? 8 : 6;
      const cab = cyl(cabR, 7, glass(), 0, h, -10, level >= 3 ? 8 : 16);
      g.add(cab);
      g.add(cyl(cabR + 1, 1.2, C.ink, 0, h + 7, -10, level >= 3 ? 8 : 16));
      g.add(cyl(0.4, 8, C.ink, 0, h + 8.2, -10, 6));
      if (level >= 2) g.add(cyl(cabR + 0.5, 1, C.jade, 0, h - 1, -10, level >= 3 ? 8 : 16));
      break;
    }
    case 'fire': {
      g.add(box(120, 0.5, 70, C.apron, 0, 0, -10));
      g.add(box(48, 11, 22, C.wall, 0, 0, -30));
      g.add(box(50, 1.2, 24, C.red, 0, 11, -30));
      for (let k = 0; k < 3; k++) g.add(box(10, 8, 0.5, C.roofDark, -15 + k * 15, 0, -18.8));
      for (let k = 0; k < 2; k++) {
        g.add(box(5.5, 3.6, 12, C.red, -8 + k * 16, 0.5, 2));
        g.add(box(5.5, 1, 4, C.white, -8 + k * 16, 4.1, -1));
      }
      break;
    }
    case 'fuel': {
      g.add(box(130, 0.5, 100, C.apron, 0, 0, -10));
      const spots = level >= 2 ? [[-40, -35], [0, -35], [40, -35], [-20, 5], [20, 5]] : [[-18, -20], [18, -20]];
      for (const [x, z] of spots) {
        g.add(cyl(13, 11, C.wall, x, 0, z, 28));
        g.add(cyl(13.3, 0.8, C.roof, x, 11, z, 28));
      }
      break;
    }
    case 'parking': {
      if (level >= 2) {
        g.add(box(130, 0.5, 110, C.apron, 0, 0, -5));
        for (let f = 0; f < 3; f++) {
          g.add(box(110, 1.4, 80, f === 2 ? C.taxiway : C.wallShade, 0, f * 6, -10));
          if (f > 0) for (const [x, z] of [[-50, -45], [50, -45], [-50, 25], [50, 25], [0, -45], [0, 25]]) g.add(box(2, 4.6, 2, C.wall, x, (f - 1) * 6 + 1.4, z));
        }
        cars(g, 18, 1.4 + 12, 100, 70, -10);
      } else {
        const lot = box(130, 0.5, 110, C.taxiway, 0, 0, -5);
        lot.castShadow = false;
        g.add(lot);
        for (let r = 0; r < 4; r++) for (let k = 0; k < 13; k++) g.add(box(0.5, 0.1, 9, C.white, -60 + k * 10, 0.5, -42 + r * 26));
        cars(g, 26, 0.5, 120, 100, -5);
      }
      break;
    }
    case 'runway':
      break;
  }
  // Buildings stand a bit taller than life, like a model, so they read from above.
  g.scale.y = 1.5;
  return g;
}

/** Little cars in a lot, the same every time. */
function cars(g: THREE.Group, n: number, y: number, w: number, d: number, z0: number) {
  const colors = [C.wall, C.ink, C.jade, C.roof, C.red, '#D9A21B', '#56617F'];
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (let k = 0; k < n; k++) {
    const x = -w / 2 + 6 + Math.floor(rnd() * 12) * ((w - 12) / 12);
    const z = z0 - d / 2 + 8 + Math.floor(rnd() * 4) * ((d - 16) / 3);
    g.add(box(2.4, 1.8, 4.6, colors[k % colors.length]!, x + 2.5, y, z));
  }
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
