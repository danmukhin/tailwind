import * as THREE from 'three';
import type { Livery } from './liveries.ts';

/**
 * Livery painters for the fuselage and the fin.
 *
 * Fuselage texture: canvas x = along the body (nose left, tail right); canvas y = around it
 * (top edge = crown, H/4 = right side, H/2 = belly, 3H/4 = left side). Liveries describe one side
 * as (x = fraction of body length from the nose, deg = degrees down from the crown, 0–180);
 * `paintLivery` draws every shape on both sides, and text is flipped so it reads on both.
 *
 * Fin texture: left half = right side of the fin, right half = left side (see `finHalves`), each
 * half the fin's bounding box (u along the body, v up). Fin art is described in fin space
 * (t = 0 leading edge → 1 trailing edge, s = 0 root → 1 tip).
 */

const TITLE_FONT = '"Barlow Semi Condensed", "Segoe UI", Arial, sans-serif';

/** One side of the fuselage, in livery coordinates. */
export interface Side {
  ctx: CanvasRenderingContext2D;
  /** Body length and radius, meters. */
  L: number;
  r: number;
  /** (fraction along, degrees down from the crown) → canvas px. */
  p(x: number, deg: number): [number, number];
  /** Filled polygon. */
  poly(color: string, pts: [number, number][]): void;
  /** Band between two lines that each run along the body: top(x) and bottom(x) in degrees. */
  band(color: string, top: (x: number) => number, bottom: (x: number) => number, x0?: number, x1?: number): void;
  /** Circle-ish shape: radius in meters (kept round on the curved skin). */
  ellipse(color: string, x: number, deg: number, rM: number): void;
  /** Free drawing in meters, origin at (x, deg), y up (same shape on both sides). */
  draw(x: number, deg: number, fn: (ctx: CanvasRenderingContext2D) => void): void;
  /** Degrees of arc that make `m` meters on this fuselage. */
  degOf(m: number): number;
  /** Fraction of body length that makes `m` meters. */
  xOf(m: number): number;
}

export interface Title {
  /** Text to paint; defaults to the airline's short name. */
  text?: string;
  /** Several colors in one word (e.g. "Fed" + "Ex"); overrides text. */
  parts?: { text: string; color: string }[];
  color: string;
  font?: string;
  weight?: number;
  italic?: boolean;
  /** Letter spacing, in ems. */
  spacing?: number;
  /** Font size, times the fuselage radius (default 0.62). */
  size?: number;
  /** Center along the body, fraction of the length (default 0.3). */
  x?: number;
  /** Center, degrees down from the crown (default 47). */
  deg?: number;
}

/** Fin outline in its texture half (u along the body, v up; both 0–1 of the fin's bounding box). */
export interface FinShape {
  rootLE: number;
  rootTE: number;
  tipLE: number;
  tipTE: number;
  /** Fin height / bounding-box length (to keep circles round). */
  aspect: number;
}

export interface Fin {
  ctx: CanvasRenderingContext2D;
  /** Fin space → canvas px, for the half being drawn. */
  at(t: number, s: number): [number, number];
  fill(color: string): void;
  poly(color: string, pts: [number, number][]): void;
  /** Band across the fin between two heights, each a line rising by `rise` from LE to TE. */
  band(color: string, s0: number, s1: number, rise?: number): void;
  /** Circle at (t, s), radius as a fraction of the fin height. */
  disc(color: string, t: number, s: number, r: number): void;
  ring(color: string, t: number, s: number, r: number, width: number): void;
  /** Text centered at (t, s); size as a fraction of the fin height; angle in degrees (+ = up toward the TE). */
  text(str: string, t: number, s: number, size: number, color: string, opts?: { font?: string; weight?: number; angle?: number; italic?: boolean; parts?: { text: string; color: string }[] }): void;
  /** Free drawing in fin-height units, origin at (t, s), y up; mirrored correctly on each side. */
  draw(t: number, s: number, fn: (ctx: CanvasRenderingContext2D) => void): void;
}

export interface BodyOpts {
  /** Second window row for double-deckers: [from, to] fractions of length. */
  upperDeck?: [number, number];
  /** Where the main-deck windows run, fractions of length. */
  windows?: [number, number];
  /** Title center along the body, overriding the livery's (e.g. behind a turboprop's wing). */
  titleX?: number;
  /** Longest a title may be, fraction of length (default 0.44). */
  titleMax?: number;
}

export function paintLivery(livery: Livery, brand: string, L: number, r: number, opts: BodyOpts = {}) {
  const W = 4096;
  const H = 1024;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  // Second canvas, half resolution: just the cabin windows (white on black) for the night glow.
  const wc = document.createElement('canvas');
  wc.width = W / 2;
  wc.height = H / 2;
  const wctx = wc.getContext('2d')!;
  const circ = 2 * Math.PI * r;
  const X = (x: number) => x * W;
  const Y = (deg: number) => (deg / 360) * H;
  const mx = (m: number) => (m / L) * W;
  const my = (m: number) => (m / circ) * H;

  const sides: Side[] = [1, -1].map((dir) => {
    const p = (x: number, deg: number): [number, number] => [X(x), Y(dir === 1 ? deg : 360 - deg)];
    const side: Side = {
      ctx,
      L,
      r,
      p,
      poly(color, pts) {
        ctx.fillStyle = color;
        ctx.beginPath();
        pts.forEach(([x, d], i) => (i ? ctx.lineTo(...p(x, d)) : ctx.moveTo(...p(x, d))));
        ctx.closePath();
        ctx.fill();
      },
      band(color, top, bottom, x0 = 0, x1 = 1) {
        const N = 64;
        const pts: [number, number][] = [];
        for (let i = 0; i <= N; i++) pts.push([x0 + ((x1 - x0) * i) / N, 0]);
        side.poly(color, [...pts.map(([x]) => [x, top(x)] as [number, number]), ...pts.reverse().map(([x]) => [x, bottom(x)] as [number, number])]);
      },
      ellipse(color, x, deg, rM) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(...p(x, deg), mx(rM), my(rM), 0, 0, Math.PI * 2);
        ctx.fill();
      },
      draw(x, deg, fn) {
        ctx.save();
        ctx.translate(...p(x, deg));
        ctx.scale(mx(1), dir === 1 ? -my(1) : my(1));
        fn(ctx);
        ctx.restore();
      },
      degOf: (m) => (m / circ) * 360,
      xOf: (m) => m / L,
    };
    return side;
  });

  const title = livery.title;
  const draw = () => {
    ctx.fillStyle = livery.body;
    ctx.fillRect(0, 0, W, H);
    const bellyAt = bellyLine(livery);
    for (const s of sides) {
      // Belly (both sides meet under the plane at 180°).
      if (livery.belly !== livery.body) s.band(livery.belly, bellyAt, () => 180.5);
      for (const st of livery.stripes ?? []) {
        const top = (x: number) => (st.follow ? bellyAt(x) : st.deg) + (st.offset ?? 0);
        s.band(st.color, top, (x) => top(x) + s.degOf(st.width), st.from ?? 0, st.to ?? 1);
      }
      livery.art?.(s);
    }

    // Cabin windows and doors.
    wctx.setTransform(1, 0, 0, 1, 0, 0);
    wctx.fillStyle = '#000';
    wctx.fillRect(0, 0, wc.width, wc.height);
    wctx.scale(0.5, 0.5);
    const winW = mx(Math.min(0.27, r * 0.15));
    const winH = my(Math.min(0.37, r * 0.2));
    const pitch = mx(Math.min(0.53, r * 0.3));
    const [w0, w1] = opts.windows ?? [0.16, 0.76];
    const doors = [w0 - 0.012, (w0 + w1) / 2 - 0.02, w1 + 0.02].map(X);
    const winColor = livery.windows ?? '#1B2130';
    const row = (deg: number, from: number, to: number) => {
      for (const s of sides) {
        const cy = s.p(0, deg)[1];
        for (let x = X(from); x < X(to); x += pitch) {
          if (doors.some((d) => Math.abs(d - x) < mx(0.8))) continue;
          roundRect(ctx, x - winW / 2, cy - winH / 2, winW, winH, winW * 0.45, winColor);
          roundRect(wctx, x - winW / 2, cy - winH / 2, winW, winH, winW * 0.45, '#FFFFFF');
        }
      }
    };
    if (!livery.cargo) {
      row(74, w0, w1);
      if (opts.upperDeck) row(40, ...opts.upperDeck);
    }
    ctx.lineWidth = 3;
    for (const s of sides) {
      ctx.strokeStyle = luminance(colorAt(livery, 74)) < 0.4 ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.22)';
      for (const d of livery.cargo ? [doors[0]!] : [doors[0]!, doors[2]!]) {
        const cy = s.p(0, 74)[1];
        ctx.beginPath();
        ctx.roundRect(d - mx(0.43), cy - my(0.95), mx(0.86), my(1.9), mx(0.12));
        ctx.stroke();
      }
    }

    // Cockpit: windscreen and side windows, sloping with the nose.
    const n0 = (r * 1.0) / L;
    const pw = (r * 0.34) / L;
    const panes: [number, number, number, number][] = [
      // x start, x end, top deg, bottom deg
      [n0, n0 + pw, 8, 52],
      [n0 + pw * 1.08, n0 + pw * 2.0, 24, 58],
      [n0 + pw * 2.08, n0 + pw * 2.8, 34, 58],
    ];
    for (const s of sides) {
      for (const [a, b, top, bot] of panes) {
        const k = (b - a) * 0.25;
        s.poly('#11161F', [
          [a + k, top],
          [b, top + 2],
          [b, bot],
          [a, bot - 3],
        ]);
      }
    }

    // Titles, on both sides.
    const size = my(r * (title.size ?? 0.62) * 1.3);
    const parts = title.parts ?? [{ text: title.text ?? brand, color: title.color }];
    ctx.font = `${title.italic ? 'italic ' : ''}${title.weight ?? 700} ${size}px ${title.font ?? TITLE_FONT}`;
    ctx.letterSpacing = `${((title.spacing ?? 0) * size).toFixed(1)}px`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    // Canvas x has more px per meter than canvas y; stretch x so letters keep their shape.
    const kx = mx(1) / my(1);
    const widths = parts.map((pt) => ctx.measureText(pt.text).width);
    const total = widths.reduce((a, b) => a + b, 0);
    const fit = Math.min(1, mx(L * (opts.titleMax ?? 0.44)) / kx / total);
    // Keep clear of the cockpit: a long title on a short body moves back instead.
    const halfW = (total * fit * kx) / 2;
    const tx = Math.max(X(opts.titleX ?? title.x ?? 0.3), mx(r * 2.7) + halfW);
    for (const [dir, deg] of [
      [1, title.deg ?? 47],
      [-1, 360 - (title.deg ?? 47)],
    ] as const) {
      ctx.save();
      ctx.translate(tx, Y(deg));
      // Right side: mirrored horizontally. Left side: flipped vertically.
      ctx.scale(dir === 1 ? -kx * fit : kx * fit, dir === 1 ? 1 : -1);
      let x = -total / 2;
      parts.forEach((pt, i) => {
        ctx.fillStyle = pt.color;
        ctx.fillText(pt.text, x, 0);
        x += widths[i]!;
      });
      ctx.restore();
    }
    ctx.letterSpacing = '0px';
  };

  draw();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const windows = new THREE.CanvasTexture(wc);
  windows.colorSpace = THREE.SRGBColorSpace;
  // Repaint once the title font has loaded, if it wasn't ready yet.
  const font = `700 40px ${title.font ?? TITLE_FONT}`;
  if (document.fonts && !document.fonts.check(font)) {
    void document.fonts.load(font).then(() => {
      draw();
      tex.needsUpdate = true;
    });
  }
  return { tex, windows };
}

/** The belly's top edge (degrees from the crown) along the body, including any sweep up to the tail. */
function bellyLine(lv: Livery) {
  const sw = lv.sweep;
  return (x: number) => {
    if (!sw || x <= sw.from) return lv.bellyFrom;
    const k = Math.min(1, (x - sw.from) / (1 - sw.from));
    const e = k * k * (3 - 2 * k);
    return lv.bellyFrom + (sw.to - lv.bellyFrom) * e;
  };
}

function colorAt(lv: Livery, deg: number) {
  return deg >= lv.bellyFrom ? lv.belly : lv.body;
}

/** The procedural fin's outline. */
export const DEFAULT_FIN: FinShape = { rootLE: 0, rootTE: 0.6, tipLE: 0.62, tipTE: 1, aspect: 1 };

export function paintTail(livery: Livery, shape: FinShape = DEFAULT_FIN) {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S * 2;
  c.height = S;
  const ctx = c.getContext('2d')!;
  // Half 0 (left) = right side of the fin: text is pre-mirrored there.
  for (const half of [0, 1]) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(half * S, 0, S, S);
    ctx.clip();
    const ox = half * S;
    const mirror = half === 0;
    const at = (t: number, s: number): [number, number] => {
      const le = shape.rootLE + (shape.tipLE - shape.rootLE) * s;
      const te = shape.rootTE + (shape.tipTE - shape.rootTE) * s;
      return [ox + (le + (te - le) * t) * S, (1 - s) * S];
    };
    // Fin-height units → px.
    const sy = S;
    const sx = S * shape.aspect;
    // Origin at (t, s), y up, in fin heights. Shapes follow the fin on each side; text is
    // un-mirrored on the right side so it reads (and any angle stays "rising to the right").
    const place = (t: number, s: number, fn: (g: CanvasRenderingContext2D) => void, isText: boolean) => {
      ctx.save();
      ctx.translate(...at(t, s));
      ctx.scale(sx, -sy);
      if (mirror && isText) ctx.scale(-1, 1);
      fn(ctx);
      ctx.restore();
    };
    const fin: Fin = {
      ctx,
      at,
      fill(color) {
        ctx.fillStyle = color;
        ctx.fillRect(ox, 0, S, S);
      },
      poly(color, pts) {
        ctx.fillStyle = color;
        ctx.beginPath();
        pts.forEach(([t, s], i) => (i ? ctx.lineTo(...at(t, s)) : ctx.moveTo(...at(t, s))));
        ctx.closePath();
        ctx.fill();
      },
      band(color, s0, s1, rise = 0) {
        // Extend past the edges so the band reaches them on the real (non-trapezoid) fin.
        fin.poly(color, [
          [-0.3, s0 - rise * 0.3],
          [1.3, s0 + rise * 1.3],
          [1.3, s1 + rise * 1.3],
          [-0.3, s1 - rise * 0.3],
        ]);
      },
      disc(color, t, s, r) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(...at(t, s), r * sx, r * sy, 0, 0, Math.PI * 2);
        ctx.fill();
      },
      ring(color, t, s, r, width) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width * sy;
        ctx.beginPath();
        ctx.ellipse(...at(t, s), r * sx, r * sy, 0, 0, Math.PI * 2);
        ctx.stroke();
      },
      text(str, t, s, size, color, o = {}) {
        place(t, s, (g) => {
          g.rotate((((mirror ? -1 : 1) * (o.angle ?? 0)) * Math.PI) / 180);
          // Fonts misbehave at tiny pixel sizes: draw at 100 px and scale down.
          g.scale(size / 100, -size / 100);
          g.font = `${o.italic ? 'italic ' : ''}${o.weight ?? 700} 100px ${o.font ?? TITLE_FONT}`;
          g.textBaseline = 'middle';
          const parts = o.parts ?? [{ text: str, color }];
          const widths = parts.map((pt) => g.measureText(pt.text).width);
          let x = -widths.reduce((a, b) => a + b, 0) / 2;
          parts.forEach((pt, i) => {
            g.fillStyle = pt.color;
            g.fillText(pt.text, x, 0);
            x += widths[i]!;
          });
        }, true);
      },
      draw(t, s, fn) {
        place(t, s, fn, false);
      },
    };
    ctx.fillStyle = livery.tailColor;
    ctx.fillRect(ox, 0, S, S);
    livery.fin?.(fin);
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * Map a fin for `paintTail` and return its outline. Only the upright faces count as fin (so
 * fairings and stabilizer roots that came along don't stretch it); every face then gets
 * u = position along the fin (left half of the texture for faces pointing +x, right half for −x)
 * and v = height up the fin.
 */
export function prepareFin(geo: THREE.BufferGeometry): FinShape {
  const pos = geo.getAttribute('position');
  let uv = geo.getAttribute('uv');
  if (!uv) {
    uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
    geo.setAttribute('uv', uv);
  }
  const idx = geo.getIndex();
  const n = idx ? idx.count : pos.count;
  const vi = (i: number) => (idx ? idx.getX(i) : i);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const side = new Int8Array(pos.count);
  const upright: number[] = [];
  for (let i = 0; i + 2 < n; i += 3) {
    const v = [vi(i), vi(i + 1), vi(i + 2)] as const;
    a.fromBufferAttribute(pos, v[0]);
    b.fromBufferAttribute(pos, v[1]);
    c.fromBufferAttribute(pos, v[2]);
    const nrm = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const cx = (a.x + b.x + c.x) / 3;
    const sgn = Math.abs(nrm.x) > 0.2 ? Math.sign(nrm.x) : cx >= 0 ? 1 : -1;
    for (const k of v) side[k] = sgn >= 0 ? 1 : -1;
    if (Math.abs(nrm.x) > 0.6) upright.push(...v);
  }
  const pts = upright.length ? upright : Array.from({ length: pos.count }, (_, i) => i);
  let z0 = Infinity;
  let z1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const i of pts) {
    z0 = Math.min(z0, pos.getZ(i));
    z1 = Math.max(z1, pos.getZ(i));
    y0 = Math.min(y0, pos.getY(i));
    y1 = Math.max(y1, pos.getY(i));
  }
  const ez = z1 - z0 || 1;
  const ey = y1 - y0 || 1;
  const shape: FinShape = { rootLE: 1, rootTE: 0, tipLE: 1, tipTE: 0, aspect: ey / ez };
  for (const i of pts) {
    const yf = (pos.getY(i) - y0) / ey;
    const zf = (pos.getZ(i) - z0) / ez;
    if (yf < 0.2) {
      shape.rootLE = Math.min(shape.rootLE, zf);
      shape.rootTE = Math.max(shape.rootTE, zf);
    }
    if (yf > 0.8) {
      shape.tipLE = Math.min(shape.tipLE, zf);
      shape.tipTE = Math.max(shape.tipTE, zf);
    }
  }
  const clamp = (x: number) => Math.min(0.998, Math.max(0.002, x));
  for (let i = 0; i < pos.count; i++) {
    const zf = clamp((pos.getZ(i) - z0) / ez);
    const yf = clamp((pos.getY(i) - y0) / ey);
    uv.setXY(i, side[i] === 1 ? zf * 0.5 : 0.5 + zf * 0.5, yf);
  }
  uv.needsUpdate = true;
  return shape;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rad: number, fill: string) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, rad);
  ctx.fill();
}

export function luminance(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}
