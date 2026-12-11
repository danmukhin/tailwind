import type { RarityTier } from '@tw/shared';
import { TIER_HEX } from '../lib/format.ts';
import type { Fin, Side, Title } from './paint.ts';

/**
 * Airline paint schemes, hand-drawn after the real liveries: body split, cheatlines, titles,
 * tail art, engines. Shapes are simplified (no copied artwork), but each one should be
 * recognizable from the chase camera.
 */
export interface Livery {
  /** Upper fuselage. */
  body: string;
  /** Lower fuselage, from `bellyFrom` degrees below the crown (90 = middle of the side). */
  belly: string;
  bellyFrom: number;
  /** Belly color sweeping up the rear fuselage: starts at `from` (fraction of length), ends at `to` degrees. */
  sweep?: { from: number; to: number };
  /** Lines along the body: top edge in degrees (or following the belly line), width in meters. */
  stripes?: { color: string; deg: number; width: number; from?: number; to?: number; follow?: boolean; offset?: number }[];
  engines: string;
  windows?: string;
  /** Freighter: no cabin windows. */
  cargo?: boolean;
  title: Title;
  /** Base color of the fin, and its artwork. */
  tailColor: string;
  fin?: (f: Fin) => void;
  /** Extra body artwork (one side; drawn on both). */
  art?: (s: Side) => void;
  /** Paint around the cockpit windows (Air Canada's black mask). */
  cockpitMask?: string;
}

const WHITE = '#F4F5F7';
const SANS = '"Segoe UI", "Helvetica Neue", Arial, sans-serif';
const HEAVY = '"Arial Black", "Segoe UI Black", Arial, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';
const GEO = 'Futura, "Century Gothic", "Trebuchet MS", Arial, sans-serif';
const ROUND = '"Trebuchet MS", "Segoe UI", Arial, sans-serif';

// ─── Shapes ───

/** United-style globe: a circle of meridian and latitude lines. */
function globe(f: Fin, t: number, s: number, r: number, color: string) {
  f.draw(t, s, (g) => {
    g.strokeStyle = color;
    g.lineWidth = r * 0.07;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.stroke();
    for (const k of [0.35, 0.75]) {
      g.beginPath();
      g.ellipse(0, 0, r * k, r, 0, 0, Math.PI * 2);
      g.stroke();
    }
    for (const y of [-0.55, 0, 0.55]) {
      const w = Math.sqrt(1 - y * y) * r;
      g.beginPath();
      g.moveTo(-w, y * r);
      g.lineTo(w, y * r);
      g.stroke();
    }
  });
}

const LEAF: [number, number][] = [
  [0, 1], [0.13, 0.74], [0.32, 0.83], [0.26, 0.46], [0.5, 0.62], [0.44, 0.42], [0.66, 0.36], [0.44, 0.2], [0.5, 0.06],
  [0.06, 0.12], [0.06, -0.38], [-0.06, -0.38], [-0.06, 0.12], [-0.5, 0.06], [-0.44, 0.2], [-0.66, 0.36], [-0.44, 0.42],
  [-0.5, 0.62], [-0.26, 0.46], [-0.32, 0.83], [-0.13, 0.74],
];

/** Maple leaf, about `size` tall, centered. */
function mapleLeaf(g: CanvasRenderingContext2D, size: number, color: string) {
  g.fillStyle = color;
  g.beginPath();
  LEAF.forEach(([x, y], i) => (i ? g.lineTo(x * size, (y - 0.31) * size) : g.moveTo(x * size, (y - 0.31) * size)));
  g.closePath();
  g.fill();
}

/** Heart, `size` across, point down. */
function heart(g: CanvasRenderingContext2D, size: number) {
  const k = size / 2;
  g.beginPath();
  g.moveTo(0, -0.95 * k);
  g.bezierCurveTo(-1.15 * k, -0.15 * k, -0.85 * k, 0.95 * k, 0, 0.45 * k);
  g.bezierCurveTo(0.85 * k, 0.95 * k, 1.15 * k, -0.15 * k, 0, -0.95 * k);
  g.closePath();
}

/** Simple flying-bird mark (Lufthansa crane, Turkish goose): body, raised wings, long neck. */
function bird(g: CanvasRenderingContext2D, size: number, color: string, width: number) {
  g.strokeStyle = color;
  g.lineWidth = width * size;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(-0.45 * size, -0.3 * size); // tail
  g.lineTo(0.05 * size, -0.02 * size); // body
  g.lineTo(0.48 * size, 0.08 * size); // neck to head
  g.moveTo(0.0 * size, -0.02 * size);
  g.lineTo(-0.1 * size, 0.45 * size); // far wing
  g.moveTo(0.1 * size, 0.0);
  g.lineTo(0.22 * size, 0.42 * size); // near wing
  g.moveTo(-0.05 * size, -0.05 * size);
  g.lineTo(-0.22 * size, -0.42 * size); // legs
  g.stroke();
}

// ─── Mainline brands that regional airlines fly for ───

const UNITED_BLUE = '#002244';
const united = (text: string): Livery => ({
  body: WHITE,
  belly: UNITED_BLUE,
  bellyFrom: 104,
  sweep: { from: 0.8, to: 20 },
  stripes: [{ color: '#6CACE4', deg: 0, width: 0.1, follow: true, offset: -2.5, from: 0.08 }],
  engines: UNITED_BLUE,
  title: { text, color: UNITED_BLUE, font: SANS, weight: 700, spacing: 0.1, size: 0.72 },
  tailColor: UNITED_BLUE,
  fin: (f) => globe(f, 0.55, 0.52, 0.27, '#FFFFFF'),
});

const DELTA_BLUE = '#0B1F4D';
const delta = (text: string): Livery => ({
  body: WHITE,
  belly: DELTA_BLUE,
  bellyFrom: 112,
  sweep: { from: 0.82, to: 40 },
  engines: DELTA_BLUE,
  title: { text, color: DELTA_BLUE, font: SANS, weight: 700, spacing: 0.16, size: 0.7 },
  tailColor: '#E01933',
  fin: (f) => {
    // The widget: a split red triangle filling the fin, over a blue base that sweeps up from the body.
    f.poly('#8B1028', [
      [0.42, 1.1],
      [1.3, 1.1],
      [1.3, 0.2],
      [0.8, 0.2],
    ]);
    f.poly(DELTA_BLUE, [
      [-0.3, -0.1],
      [1.3, -0.1],
      [1.3, 0.34],
      [0.6, 0.24],
      [-0.3, 0.06],
    ]);
  },
});

const AA_SILVER = '#C3CAD2';
const AA_BLUE = '#36495A';
const american = (text: string): Livery => ({
  body: AA_SILVER,
  belly: AA_SILVER,
  bellyFrom: 180,
  engines: '#B3BBC4',
  windows: '#20262F',
  title: { text, color: AA_BLUE, font: SANS, weight: 600, size: 0.72, x: 0.31 },
  tailColor: '#FFFFFF',
  fin: (f) => {
    // Flag tail: a blue field over red and white stripes, all rising toward the trailing edge.
    for (let i = 0; i < 4; i++) f.band('#C30019', i * 0.13 - 0.06, i * 0.13 + 0.01, 0.3);
    f.band('#0B3B8C', 0.5, 1.4, 0.3);
    f.band('#0078D2', 0.5, 0.56, 0.3);
  },
});

const ALASKA_NAVY = '#01426A';
const alaska = (text: string): Livery => ({
  body: WHITE,
  belly: WHITE,
  bellyFrom: 180,
  engines: ALASKA_NAVY,
  title: { text, color: ALASKA_NAVY, font: ROUND, weight: 800, size: 0.85, x: 0.3 },
  tailColor: ALASKA_NAVY,
  art: (s) => {
    // The "northern lights" wave below the fin.
    s.band('#64CCC9', (x) => 80 - (x - 0.84) * 260, (x) => 92 - (x - 0.84) * 200, 0.84, 1);
    s.band('#48A9C5', (x) => 92 - (x - 0.84) * 200, (x) => 100 - (x - 0.84) * 150, 0.84, 1);
  },
  fin: (f) => {
    // Leading-edge swooshes, then the face in its parka.
    f.poly('#64CCC9', [[-0.3, -0.1], [0.12, -0.1], [0.16, 1.1], [-0.3, 1.1]]);
    f.poly('#9FCB3B', [[0.08, -0.1], [0.18, -0.1], [0.2, 1.1], [0.12, 1.1]]);
    f.disc('#FFFFFF', 0.6, 0.55, 0.25);
    f.disc('#E9B98A', 0.6, 0.53, 0.17);
    f.draw(0.6, 0.53, (g) => {
      g.fillStyle = '#3A2A20';
      for (const x of [-0.06, 0.06]) {
        g.beginPath();
        g.ellipse(x, 0.03, 0.022, 0.012, 0, 0, Math.PI * 2);
        g.fill();
      }
      g.strokeStyle = '#3A2A20';
      g.lineWidth = 0.014;
      g.beginPath();
      g.arc(0, -0.04, 0.06, Math.PI * 1.15, Math.PI * 1.85);
      g.stroke();
    });
  },
});

const AC_BLACK = '#1A1A1A';
const AC_RED = '#D22630';
const airCanada = (text: string): Livery => ({
  body: WHITE,
  belly: AC_BLACK,
  bellyFrom: 110,
  sweep: { from: 0.86, to: 60 },
  engines: AC_BLACK,
  cockpitMask: AC_BLACK,
  title: { text, color: AC_BLACK, font: SANS, weight: 700, spacing: 0.12, size: 0.62 },
  tailColor: AC_BLACK,
  fin: (f) => {
    f.ring(AC_RED, 0.55, 0.55, 0.27, 0.035);
    f.draw(0.55, 0.55, (g) => mapleLeaf(g, 0.42, AC_RED));
  },
});

// ─── Airlines ───

const LIVERIES: Record<string, Livery> = {
  UAL: united('UNITED'),
  DAL: delta('DELTA'),
  AAL: american('American'),
  ASA: alaska('Alaska'),
  ACA: airCanada('AIR CANADA'),

  // Southwest "Heart": bold blue body, red and yellow over a silver belly, the heart up front.
  SWA: {
    body: '#304CB2',
    belly: '#C9CDD4',
    bellyFrom: 128,
    stripes: [
      { color: '#E31837', deg: 106, width: 0.55, from: 0.16 },
      { color: '#FFBF27', deg: 106, width: 0.45, offset: 9, from: 0.16 },
    ],
    engines: '#304CB2',
    title: { text: 'Southwest', color: '#FFFFFF', font: SANS, weight: 800, size: 0.78, x: 0.32 },
    tailColor: '#304CB2',
    art: (s) => {
      s.draw(0.11, 132, (g) => {
        const size = s.r * 0.75;
        g.save();
        heart(g, size);
        g.clip();
        g.fillStyle = '#E31837';
        g.fillRect(-size, -size, size * 0.75, size * 2);
        g.fillStyle = '#FFBF27';
        g.fillRect(-size * 0.25, -size, size * 0.45, size * 2);
        g.fillStyle = '#304CB2';
        g.fillRect(size * 0.2, -size, size, size * 2);
        g.restore();
      });
    },
  },

  FDX: {
    cargo: true,
    body: WHITE,
    belly: '#A2A7AD',
    bellyFrom: 116,
    engines: '#A2A7AD',
    title: { parts: [{ text: 'Fed', color: '#4D148C' }, { text: 'Ex', color: '#FF6200' }], color: '#4D148C', font: HEAVY, weight: 900, size: 0.95, x: 0.33, deg: 50 },
    tailColor: '#4D148C',
    fin: (f) => {
      f.text('FedEx', 0.47, 0.42, 0.15, '#FFFFFF', { font: HEAVY, weight: 900, parts: [{ text: 'Fed', color: '#FFFFFF' }, { text: 'Ex', color: '#FF6200' }] });
    },
  },

  // UPS since 2003: white, with the brown tail sweeping down over the rear fuselage on a gold edge.
  UPS: {
    cargo: true,
    body: WHITE,
    belly: WHITE,
    bellyFrom: 180,
    engines: '#D5D8DC',
    title: { text: '', color: '#351C15', font: SANS },
    tailColor: '#351C15',
    art: (s) => {
      const edge = (x: number) => Math.min(185, 185 * Math.pow(Math.max(0, x - 0.7) / 0.27, 1.25));
      s.band('#FFB500', () => -5, (x) => Math.min(185, edge(x) + 8), 0.68, 1);
      s.band('#351C15', () => -5, edge, 0.7, 1);
    },
    fin: (f) => {
      // Gold shield with "ups".
      f.draw(0.55, 0.5, (g) => {
        g.fillStyle = '#FFB500';
        g.beginPath();
        g.moveTo(-0.22, 0.24);
        g.quadraticCurveTo(0, 0.3, 0.22, 0.24);
        g.lineTo(0.22, -0.05);
        g.quadraticCurveTo(0.2, -0.24, 0, -0.32);
        g.quadraticCurveTo(-0.2, -0.24, -0.22, -0.05);
        g.closePath();
        g.fill();
      });
      f.text('ups', 0.55, 0.47, 0.2, '#351C15', { font: SANS, weight: 700 });
    },
  },

  FFT: {
    body: WHITE,
    belly: WHITE,
    bellyFrom: 180,
    engines: '#008751',
    title: { text: 'FRONTIER', color: '#008751', font: GEO, weight: 700, spacing: 0.06, size: 0.72 },
    tailColor: '#2E6B3A',
    fin: (f) => {
      // The animal tails are photographs; this is the sky-and-forest backdrop they sit on.
      f.band('#7FB7E0', 0.45, 1.2);
      f.band('#A8D0EC', 0.62, 0.8);
      f.band('#3F7F4A', 0.18, 0.45, 0.1);
      f.band('#2A5A33', 0.0, 0.22, 0.05);
    },
  },

  JBU: {
    body: WHITE,
    belly: '#003876',
    bellyFrom: 108,
    sweep: { from: 0.8, to: 30 },
    engines: '#003876',
    title: { text: 'jetBlue', color: '#0033A0', font: SANS, weight: 700, size: 0.85, x: 0.3 },
    tailColor: '#0033A0',
    fin: (f) => {
      // "Dots" tail pattern.
      for (let row = 0; row < 7; row++) for (let col = 0; col < 7; col++) f.disc('#8DC8E8', 0.1 + col * 0.16, 0.12 + row * 0.13, 0.035 + row * 0.004);
    },
  },

  NKS: {
    body: '#FFE600',
    belly: '#FFE600',
    bellyFrom: 180,
    engines: '#FFE600',
    windows: '#111111',
    title: { text: 'spirit', color: '#111111', font: SANS, weight: 800, size: 1.0, x: 0.32 },
    tailColor: '#FFE600',
    fin: (f) => f.text('spirit', 0.55, 0.5, 0.24, '#111111', { font: SANS, weight: 800 }),
  },

  SKW: {
    body: WHITE,
    belly: WHITE,
    bellyFrom: 180,
    stripes: [{ color: '#1D3B6E', deg: 100, width: 0.12, from: 0.1 }],
    engines: '#C9D0D8',
    title: { text: 'SkyWest', color: '#1D3B6E', font: SANS, weight: 700, size: 0.62 },
    tailColor: '#1D3B6E',
    fin: (f) => {
      f.band('#6F8FC2', 0.3, 0.38, 0.25);
      f.band('#C9D0D8', 0.42, 0.46, 0.25);
    },
  },

  RPA: {
    body: WHITE,
    belly: WHITE,
    bellyFrom: 180,
    engines: '#C9D0D8',
    title: { text: 'Republic', color: '#1D3B6E', font: SANS, weight: 600, size: 0.62 },
    tailColor: '#1D3B6E',
    fin: (f) => f.band('#C8102E', 0.25, 0.3, 0.2),
  },

  DLH: {
    body: WHITE,
    belly: WHITE,
    bellyFrom: 180,
    engines: '#05164D',
    title: { text: 'Lufthansa', color: '#05164D', font: SANS, weight: 600, size: 0.7, x: 0.3 },
    tailColor: '#05164D',
    fin: (f) => {
      f.ring('#FFFFFF', 0.55, 0.55, 0.26, 0.03);
      f.draw(0.55, 0.55, (g) => bird(g, 0.34, '#FFFFFF', 0.09));
    },
  },

  BAW: {
    body: WHITE,
    belly: '#0B2C6B',
    bellyFrom: 118,
    stripes: [{ color: '#C8102E', deg: 113, width: 0.16, from: 0.1, to: 0.95 }],
    engines: '#9AA3AE',
    title: { text: 'BRITISH AIRWAYS', color: '#0B2C6B', font: SERIF, weight: 600, spacing: 0.06, size: 0.52, x: 0.33 },
    tailColor: '#0B2C6B',
    fin: (f) => {
      // Chatham Union Flag, tilted to fly back along the fin.
      f.draw(0.5, 0.5, (g) => {
        g.rotate(-0.35);
        g.lineCap = 'butt';
        const bar = (w: number, color: string, x0: number, y0: number, x1: number, y1: number) => {
          g.strokeStyle = color;
          g.lineWidth = w;
          g.beginPath();
          g.moveTo(x0, y0);
          g.lineTo(x1, y1);
          g.stroke();
        };
        for (const d of [1, -1]) bar(0.16, '#FFFFFF', -1, -d, 1, d);
        for (const d of [1, -1]) bar(0.06, '#C8102E', -1, -d, 1, d);
        bar(0.26, '#FFFFFF', -1, 0, 1, 0);
        bar(0.26, '#FFFFFF', 0, -1, 0, 1);
        bar(0.15, '#C8102E', -1, 0, 1, 0);
        bar(0.15, '#C8102E', 0, -1, 0, 1);
      });
    },
  },

  AFR: {
    body: WHITE,
    belly: WHITE,
    bellyFrom: 180,
    engines: '#D9DDE3',
    title: { text: 'AIRFRANCE', color: '#002157', font: SANS, weight: 800, italic: true, size: 0.66 },
    tailColor: '#FFFFFF',
    fin: (f) => {
      // Tricolour strips leaning back across the upper fin.
      const strip = (color: string, a: number, w: number) => f.poly(color, [[a, 0.2], [a + w, 0.2], [a + w + 0.5, 1.1], [a + 0.5, 1.1]]);
      strip('#002157', 0.18, 0.11);
      strip('#002157', 0.33, 0.07);
      strip('#002157', 0.44, 0.04);
      strip('#E1000F', 0.52, 0.1);
    },
  },

  KLM: {
    body: '#00A1DE',
    belly: WHITE,
    bellyFrom: 100,
    stripes: [{ color: '#003F72', deg: 97, width: 0.1 }],
    engines: '#00A1DE',
    windows: '#0B2540',
    title: { text: 'KLM', color: '#FFFFFF', font: SANS, weight: 700, size: 0.9, x: 0.22 },
    tailColor: '#00A1DE',
    fin: (f) => {
      f.text('KLM', 0.45, 0.4, 0.17, '#FFFFFF', { font: SANS, weight: 700 });
      f.draw(0.45, 0.58, (g) => {
        g.fillStyle = '#FFFFFF';
        g.fillRect(-0.1, -0.03, 0.2, 0.035);
        for (const x of [-0.08, -0.04, 0, 0.04, 0.08]) {
          g.beginPath();
          g.arc(x, 0.03 + (x === 0 ? 0.03 : Math.abs(x) < 0.05 ? 0.015 : 0), 0.014, 0, Math.PI * 2);
          g.fill();
        }
      });
    },
  },

  CLX: {
    cargo: true,
    body: WHITE,
    belly: WHITE,
    bellyFrom: 180,
    engines: '#C9D0D8',
    title: { text: 'CARGOLUX', color: '#00529B', font: SANS, weight: 700, size: 0.6, spacing: 0.08 },
    tailColor: '#FFFFFF',
    fin: (f) => {
      f.poly('#00A1E0', [[0.15, 0.2], [0.95, 0.2], [0.75, 0.9]]);
      f.poly('#C8102E', [[0.35, 0.2], [0.95, 0.2], [0.85, 0.55]]);
    },
  },

  GTI: {
    cargo: true,
    body: WHITE,
    belly: WHITE,
    bellyFrom: 180,
    engines: '#C9D0D8',
    title: { text: 'ATLAS AIR', color: '#0B1F65', font: SANS, weight: 700, size: 0.6, spacing: 0.08 },
    tailColor: '#0B1F65',
    fin: (f) => {
      f.ring('#C9A227', 0.55, 0.55, 0.22, 0.03);
      f.band('#C9A227', 0.53, 0.57, 0);
    },
  },

  ATN: {
    cargo: true,
    body: WHITE,
    belly: WHITE,
    bellyFrom: 180,
    engines: '#C9D0D8',
    title: { text: 'ATI', color: '#0B1F65', font: SANS, weight: 800, size: 0.75 },
    tailColor: '#0B1F65',
    fin: (f) => f.band('#C8102E', 0.3, 0.42, 0.3),
  },

  VXP: {
    body: WHITE,
    belly: WHITE,
    bellyFrom: 180,
    engines: '#4B2E83',
    title: { text: 'Avelo', color: '#4B2E83', font: SANS, weight: 700, size: 0.75 },
    tailColor: '#4B2E83',
    fin: (f) => f.poly('#FFC72C', [[0.3, 0.3], [0.55, 0.75], [0.8, 0.3], [0.7, 0.3], [0.55, 0.58], [0.4, 0.3]]),
  },

  MXY: {
    body: WHITE,
    belly: WHITE,
    bellyFrom: 180,
    engines: '#0B2A4A',
    title: { text: 'BREEZE', color: '#0B2A4A', font: SANS, weight: 700, spacing: 0.14, size: 0.62 },
    tailColor: '#0B2A4A',
    fin: (f) => {
      f.band('#41B6E6', 0.3, 0.36, 0.2);
      f.band('#41B6E6', 0.44, 0.48, 0.2);
      f.band('#41B6E6', 0.56, 0.58, 0.2);
    },
  },

  AAY: {
    body: WHITE,
    belly: WHITE,
    bellyFrom: 180,
    engines: '#003D79',
    title: { text: 'Allegiant', color: '#003D79', font: SANS, weight: 700, size: 0.75 },
    tailColor: '#003D79',
    fin: (f) => {
      // Sunburst rising from the base of the fin.
      f.disc('#FF6B00', 0.3, 0.0, 0.42);
      f.disc('#FFB81C', 0.3, 0.0, 0.28);
    },
  },

  KAL: {
    body: '#8FCFEA',
    belly: '#D6DADF',
    bellyFrom: 100,
    stripes: [{ color: '#1D4F91', deg: 97, width: 0.08 }],
    engines: '#D6DADF',
    // The 2025 identity: the "KOREAN" wordmark and the Taegeuk drawn as a dark-blue outline.
    title: { text: 'KOREAN', color: '#0B1F4B', font: SANS, weight: 700, spacing: 0.1, size: 0.66 },
    tailColor: '#FFFFFF',
    fin: (f) => {
      f.draw(0.55, 0.52, (g) => {
        const R = 0.21;
        g.strokeStyle = '#0B1F4B';
        g.lineWidth = 0.035;
        g.beginPath();
        g.arc(0, 0, R, 0, Math.PI * 2);
        g.stroke();
        // The S-curve through the middle.
        g.beginPath();
        g.arc(-R / 2, 0, R / 2, Math.PI, 0, true);
        g.arc(R / 2, 0, R / 2, Math.PI, 0, false);
        g.stroke();
      });
    },
  },

  AMX: {
    body: WHITE,
    belly: WHITE,
    bellyFrom: 180,
    engines: '#0B2341',
    title: { text: 'AEROMEXICO', color: '#0B2341', font: SANS, weight: 700, spacing: 0.08, size: 0.6 },
    tailColor: '#0B2341',
    fin: (f) => {
      // The eagle knight, reduced to the head-and-crest curve.
      f.draw(0.55, 0.52, (g) => {
        g.fillStyle = '#FFFFFF';
        g.beginPath();
        g.arc(0, 0, 0.2, Math.PI * 0.6, Math.PI * 2.1);
        g.lineTo(0.28, -0.02);
        g.closePath();
        g.fill();
        g.fillStyle = '#0B2341';
        g.beginPath();
        g.arc(-0.02, 0, 0.13, 0, Math.PI * 2);
        g.fill();
      });
    },
  },

  VOI: {
    body: WHITE,
    belly: WHITE,
    bellyFrom: 180,
    engines: '#A12885',
    title: { text: 'volaris', color: '#A12885', font: SANS, weight: 700, size: 0.8 },
    tailColor: '#A12885',
    fin: (f) => f.poly('#2EC4C4', [[0.25, 0.75], [0.5, 0.25], [0.75, 0.75], [0.64, 0.75], [0.5, 0.45], [0.36, 0.75]]),
  },

  WJA: {
    body: WHITE,
    belly: WHITE,
    bellyFrom: 180,
    engines: '#00303F',
    title: { text: 'WESTJET', color: '#00303F', font: SANS, weight: 700, spacing: 0.12, size: 0.62 },
    tailColor: '#00303F',
    fin: (f) => {
      f.band('#00AAA5', 0.0, 0.25, 0.3);
      f.draw(0.6, 0.6, (g) => mapleLeaf(g, 0.3, '#00AAA5'));
    },
  },

  UAE: {
    body: WHITE,
    belly: WHITE,
    bellyFrom: 180,
    engines: '#D9DDE3',
    title: { text: 'Emirates', color: '#B8963E', font: SERIF, weight: 600, size: 0.8 },
    tailColor: '#FFFFFF',
    fin: (f) => {
      // UAE flag flying back along the fin.
      f.band('#00732F', 0.62, 1.4, 0.15);
      f.band('#111111', -0.4, 0.3, 0.15);
      f.poly('#D0021B', [[-0.3, -0.1], [0.22, -0.1], [0.34, 1.1], [-0.3, 1.1]]);
    },
  },

  QTR: {
    body: WHITE,
    belly: '#D9DDE3',
    bellyFrom: 118,
    engines: '#D9DDE3',
    title: { text: 'QATAR AIRWAYS', color: '#5C0632', font: SANS, weight: 700, spacing: 0.08, size: 0.56 },
    tailColor: '#5C0632',
    // The burgundy runs off the fin and down over the top of the rear fuselage.
    art: (s) => s.band('#5C0632', () => -5, (x) => Math.min(85, 85 * Math.pow(Math.max(0, x - 0.72) / 0.13, 0.9)), 0.72, 1),
    fin: (f) => {
      // The oryx, reduced to its sweeping horns and head.
      f.draw(0.55, 0.45, (g) => {
        g.strokeStyle = '#FFFFFF';
        g.lineWidth = 0.035;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(-0.05, 0);
        g.quadraticCurveTo(0.05, 0.3, 0.3, 0.42);
        g.stroke();
        g.fillStyle = '#FFFFFF';
        g.beginPath();
        g.ellipse(-0.08, -0.08, 0.07, 0.12, -0.5, 0, Math.PI * 2);
        g.fill();
      });
    },
  },

  THY: {
    body: WHITE,
    belly: WHITE,
    bellyFrom: 180,
    engines: '#D9DDE3',
    title: { text: 'TURKISH AIRLINES', color: '#1D2A4D', font: SANS, weight: 700, spacing: 0.05, size: 0.52 },
    tailColor: '#C8102E',
    fin: (f) => {
      f.disc('#FFFFFF', 0.55, 0.55, 0.25);
      f.draw(0.55, 0.55, (g) => bird(g, 0.34, '#C8102E', 0.1));
    },
  },

  SCX: {
    body: WHITE,
    belly: '#192F51',
    bellyFrom: 112,
    sweep: { from: 0.82, to: 35 },
    engines: '#192F51',
    title: { text: 'SUN COUNTRY', color: '#192F51', font: SANS, weight: 700, spacing: 0.1, size: 0.58 },
    tailColor: '#192F51',
    fin: (f) => {
      f.disc('#F26522', 0.5, 0.48, 0.2);
      f.band('#192F51', 0.42, 0.45, 0);
      f.band('#192F51', 0.34, 0.37, 0);
    },
  },

  HAL: {
    body: WHITE,
    belly: WHITE,
    bellyFrom: 180,
    engines: '#4E2A84',
    title: { text: 'HAWAIIAN', color: '#4E2A84', font: SANS, weight: 700, spacing: 0.08, size: 0.62 },
    tailColor: '#4E2A84',
    fin: (f) => {
      // Pualani: the sunburst behind her, and the hibiscus.
      f.disc('#D6357E', 0.55, 0.6, 0.26);
      f.disc('#4E2A84', 0.55, 0.6, 0.16);
      f.disc('#FFFFFF', 0.62, 0.7, 0.05);
    },
  },

  DHL: {
    cargo: true,
    body: '#FFCC00',
    belly: '#FFCC00',
    bellyFrom: 180,
    stripes: [{ color: '#D40511', deg: 108, width: 0.14, from: 0.5 }],
    engines: '#FFCC00',
    windows: '#3A2A00',
    title: { text: 'DHL', color: '#D40511', font: SANS, weight: 900, italic: true, size: 1.1 },
    tailColor: '#FFCC00',
    fin: (f) => f.text('DHL', 0.45, 0.45, 0.17, '#D40511', { font: SANS, weight: 900, italic: true }),
  },
};
LIVERIES.BCS = LIVERIES.DHL!; // European Air Transport (DHL)
LIVERIES.DAE = LIVERIES.DHL!; // DHL Aero Expreso

/** Regional airlines that fly in a mainline brand's colors. */
const EXPRESS: Record<string, () => Livery> = {
  ENY: () => american('American Eagle'),
  JIA: () => american('American Eagle'),
  PDT: () => american('American Eagle'),
  AWI: () => american('American Eagle'),
  EDV: () => delta('DELTA CONNECTION'),
  ASH: () => united('UNITED EXPRESS'),
  GJS: () => united('UNITED EXPRESS'),
  UCA: () => united('UNITED EXPRESS'),
  QXE: () => alaska('Alaska'),
  JZA: () => airCanada('AIR CANADA EXPRESS'),
};

export function liveryFor(airlineIcao: string | null | undefined, tier: RarityTier): Livery {
  const code = airlineIcao ?? '';
  return LIVERIES[code] ?? EXPRESS[code]?.() ?? plain(TIER_HEX[tier]);
}

/** Unknown airline: white with a gray belly line, its name, and a tail in the rarity color. */
function plain(tail: string): Livery {
  return {
    body: WHITE,
    belly: '#D9DDE3',
    bellyFrom: 118,
    engines: '#C9D0D8',
    title: { color: '#2A3140', font: SANS, weight: 600, size: 0.55 },
    tailColor: tail,
  };
}

/** Short name painted on the fuselage: "Frontier Airlines" → "Frontier", "Delta Air Lines" → "Delta". */
export function brandFor(airlineName: string | null | undefined, callsign: string): string {
  if (!airlineName) return callsign.replace(/\d+[A-Z]*$/, '');
  const short = airlineName
    .replace(/\b(Air Lines|Airlines|Airways|Air Line|Inc\.?|Corp\.?|Co\.?|Ltd\.?|LLC)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return short.length >= 3 ? short : airlineName;
}
