import type { RarityTier } from '@tw/shared';
import type { MiniGameProps } from './index.ts';
import { CanvasGame } from './canvas/CanvasGame.tsx';
import { atTier, C, H, L, Li, rnd, wobbling, sfx, side, text, W, type CanvasGameDef } from './canvas/kit.ts';

/**
 * Loop the loop (2026-12-14, from the user's picks; one course per rarity instead of many loops): a
 * smoke course is painted across the sky. Put your finger on the plane and drag it along the green
 * from START to the flag. Leaving the green is a miss and puts the plane back at the last quarter
 * checkpoint; running out of time is a miss and adds 4 seconds. Every game draws a new random course
 * (course() below). Rarer: more loops (one on commons, three on legendaries), tighter ones, more wave in
 * between, and the green gets narrower.
 */
interface Pt {
  x: number;
  y: number;
}
interface Loop {
  path: Pt[];
  prog: number;
  cp: number;
  x: number;
  y: number;
  ang: number;
  fx: number;
  fy: number;
  armed: boolean;
  out: number;
  left: number;
  trail: (Pt & { i: number })[];
  flash: number;
  bad: number;
  t: number;
}

const hw = () => L(19, 15, 12);
/** How many loops a course has: 1 on commons, 1 or 2 uncommon, 2 rare, 2 or 3 epic, 3 legendary. */
const loopCount = () => L(1, 2, 3);
/** Seconds to fly the course. Wobbled (Record perk): one less. */
const seconds = () => L(12, 12, 11) - (wobbling() ? 1 : 0);

/**
 * A new random course every game (the user, 2026-12-14: "random courses for the loop game that are
 * appropriate for the level"): a wavy line from left to right that starts and ends at random heights,
 * with its loops dropped in at random spots, each a random size, looping up or down. Rarer: more
 * loops, smaller (tighter) ones, and more wave in between. Courses that would leave the picture are
 * thrown away and drawn again.
 */
function course(): Pt[] {
  const w = hw();
  for (let tries = 0; tries < 200; tries++) {
    const pts = randomCourse();
    if (!pts) continue;
    const inside = pts.every((p) => p.x - w >= 4 && p.x + w <= W - 4 && p.y - w >= 16 && p.y + w <= 198);
    const start = pts[0]!,
      end = pts[pts.length - 1]!;
    if (inside && start.y + w + 12 <= 204 && end.y - 28 >= 2) return pts;
  }
  return cycloid();
}

/** A random course, or null when two of its loops would sit on top of each other. */
function randomCourse(): Pt[] | null {
  const n = Math.floor(loopCount() + Math.random()),
    y0 = rnd(80, 150),
    y1 = rnd(80, 150),
    amp = rnd(0.5, 1) * L(12, 24, 36),
    freq = rnd(L(0.5, 1, 1.5), L(1, 1.5, 2)),
    phase = rnd(0, Math.PI * 2);
  const base = (u: number) => y0 + (y1 - y0) * (u * u * (3 - 2 * u)) + amp * Math.sin(2 * Math.PI * freq * u + phase);
  // Each loop gets its own stretch of the course, a little off centre.
  const slot = 0.84 / n;
  const loops = Array.from({ length: n }, (_, k) => {
    const c = 0.08 + (k + 0.5) * slot + rnd(-0.15, 0.15) * slot,
      half = slot * 0.3,
      r = rnd(L(48, 38, 30), L(58, 46, 36));
    // Loop towards the middle of the sky, sometimes the other way.
    const up = base(c) > 112 ? Math.random() < 0.8 : Math.random() < 0.2;
    return { a: c - half, b: c + half, r, s: up ? 1 : -1 };
  });
  // Neighbouring loops may cross like a figure 8, but not sit inside each other.
  const centre = (l: (typeof loops)[number]) => ({ x: 40 + 240 * ((l.a + l.b) / 2), y: base((l.a + l.b) / 2) - l.s * l.r });
  for (let k = 1; k < n; k++) {
    const p = centre(loops[k - 1]!),
      q = centre(loops[k]!);
    if (Math.hypot(p.x - q.x, p.y - q.y) < 0.9 * (loops[k - 1]!.r + loops[k]!.r)) return null;
  }
  const pts: Pt[] = [];
  for (let i = 0; i <= 1600; i++) {
    const u = i / 1600;
    let x = 40 + 240 * u,
      y = base(u);
    for (const l of loops) {
      if (u <= l.a || u >= l.b) continue;
      // A full loop: forward, up (or down), back over the top, and out the way it came in.
      const a = (2 * Math.PI * (u - l.a)) / (l.b - l.a);
      x += l.r * Math.sin(a);
      y -= l.s * l.r * (1 - Math.cos(a));
    }
    pts.push({ x, y });
  }
  return even(pts);
}

/** The first course design, kept as a fallback: a prolate cycloid with evenly spaced loops. */
function cycloid(): Pt[] {
  const loops = Li(1, 2, 3),
    r = L(58, 44, 34),
    amp = L(58, 50, 42),
    pts: Pt[] = [];
  for (let i = 0; i <= 600; i++) {
    const u = i / 600,
      a = 2 * Math.PI * loops * u;
    pts.push({ x: 40 + 240 * u + r * Math.sin(a), y: 112 + amp * Math.cos(a) });
  }
  return even(pts);
}

/** Resampled to even ~3 px steps, so progress along the course is fair everywhere. */
function even(pts: Pt[]): Pt[] {
  const even = [pts[0]!];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    acc += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
    if (acc >= 3) {
      even.push(pts[i]!);
      acc = 0;
    }
  }
  return even;
}

function stroke(g: CanvasRenderingContext2D, pts: Pt[], from: number, to: number) {
  g.beginPath();
  for (let i = from; i <= to && i < pts.length; i++) {
    if (i === from) g.moveTo(pts[i]!.x, pts[i]!.y);
    else g.lineTo(pts[i]!.x, pts[i]!.y);
  }
  g.stroke();
}

const def: CanvasGameDef<Loop> = {
  label: 'Loop the loop. Put your finger on the plane and drag it along the green course to the flag.',
  init: () => {
    const path = course();
    return { path, prog: 0, cp: 0, x: path[0]!.x, y: path[0]!.y, ang: 0, fx: 0, fy: 0, armed: false, out: 0, left: seconds(), trail: [], flash: 0, bad: 0, t: 0 };
  },
  step(s, dt, api) {
    s.t += dt;
    s.left -= dt;
    s.flash = Math.max(0, s.flash - dt * 2.5);
    s.bad = Math.max(0, s.bad - dt * 2.5);
    if (s.left <= 0) {
      api.miss('Out of time');
      s.left += 4;
    }
    if (!s.armed) return;
    if (!api.held) {
      s.armed = false;
      return;
    }
    const k = Math.min(1, 24 * dt),
      dx = (s.fx - s.x) * k,
      dy = (s.fy - s.y) * k;
    s.x += dx;
    s.y += dy;
    if (Math.hypot(dx, dy) > 0.3) s.ang = Math.atan2(dy, dx);
    // The nearest point of the course just behind or ahead of the plane (so crossings don't count).
    let best = s.prog,
      bd = 1e9;
    for (let i = Math.max(0, s.prog - 6); i < Math.min(s.path.length, s.prog + 26); i++) {
      const d = Math.hypot(s.path[i]!.x - s.x, s.path[i]!.y - s.y);
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    if (bd > hw()) {
      s.out += dt;
      if (s.out > 0.07) {
        api.miss('Off the course!');
        s.bad = 1;
        s.armed = false;
        s.out = 0;
        s.prog = s.cp;
        s.x = s.path[s.cp]!.x;
        s.y = s.path[s.cp]!.y;
        s.trail = s.trail.filter((p) => p.i <= s.cp);
      }
      return;
    }
    s.out = 0;
    if (best > s.prog) {
      s.prog = best;
      s.trail.push({ x: s.x, y: s.y, i: best });
      // Checkpoints every quarter.
      const q = Math.floor((s.prog / (s.path.length - 1)) * 4);
      const cpi = Math.floor(((s.path.length - 1) * q) / 4);
      if (cpi > s.cp) {
        s.cp = cpi;
        s.flash = 1;
        sfx.hit(q * 2);
        if (q < 4) api.note('Checkpoint');
      }
    }
    if (s.prog >= s.path.length - 3) api.win();
  },
  down(s, x, y, api) {
    s.fx = x;
    s.fy = y;
    if (Math.hypot(x - s.x, y - s.y) < 30) {
      s.armed = true;
      s.out = 0;
      sfx.tap(1);
    } else api.note('Grab the plane', true);
  },
  move(s, x, y, api) {
    if (api.held) {
      s.fx = x;
      s.fy = y;
    }
  },
  status: (s) => `${Math.round((s.prog / (s.path.length - 1)) * 100)}% · ${Math.max(0, Math.ceil(s.left))} s left`,
  progress: (s) => s.prog / (s.path.length - 1),
  draw(g, s) {
    const w = hw(),
      P = s.path,
      n = P.length - 1;
    g.fillStyle = C.sky;
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#fff';
    for (const [x0, y, cw] of [
      [40, 44, 46],
      [230, 196, 60],
      [270, 60, 38],
    ] as const) {
      const x = ((x0 + s.t * 8) % (W + 80)) - 40;
      g.beginPath();
      g.roundRect(x, y, cw, 12, 6);
      g.fill();
      g.beginPath();
      g.roundRect(x + cw * 0.2, y - 7, cw * 0.45, 12, 6);
      g.fill();
    }
    // The course: a green band with a dashed centre line ahead of the plane.
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = s.bad > 0 ? `rgba(229,72,77,${0.35 * s.bad + 0.25})` : 'rgba(15,122,104,.35)';
    g.lineWidth = w * 2 + 3;
    stroke(g, P, 0, n);
    g.strokeStyle = 'rgba(215,238,231,1)';
    g.lineWidth = w * 2 - 1;
    stroke(g, P, 0, n);
    g.setLineDash([3, 6]);
    g.strokeStyle = 'rgba(15,122,104,.45)';
    g.lineWidth = 1;
    stroke(g, P, s.prog, n);
    g.setLineDash([]);
    // Checkpoints.
    for (let q = 1; q < 4; q++) {
      const i = Math.floor((n * q) / 4),
        p = P[i]!;
      g.fillStyle = i <= s.cp ? C.jade : '#fff';
      g.strokeStyle = C.jade;
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(p.x, p.y, 4, 0, 7);
      g.fill();
      g.stroke();
    }
    // Start and the finish flag.
    text(g, 'START', P[0]!.x, P[0]!.y + w + 12, 8, C.jade, 'center');
    const f = P[n]!;
    g.fillStyle = C.ink;
    g.fillRect(f.x - 1, f.y - 26, 2, 26);
    for (let r = 0; r < 2; r++)
      for (let c = 0; c < 3; c++) {
        g.fillStyle = (r + c) % 2 ? '#fff' : C.ink;
        g.fillRect(f.x + 1 + c * 5, f.y - 26 + r * 5, 5, 5);
      }
    // Smoke.
    if (s.trail.length > 1) {
      g.beginPath();
      s.trail.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.strokeStyle = 'rgba(185,194,214,.95)';
      g.lineWidth = 7;
      g.stroke();
      g.strokeStyle = '#fff';
      g.lineWidth = 3.5;
      g.stroke();
    }
    if (s.flash > 0) {
      g.strokeStyle = `rgba(15,122,104,${s.flash})`;
      g.lineWidth = 3;
      g.beginPath();
      g.arc(s.x, s.y, 10 + (1 - s.flash) * 18, 0, 7);
      g.stroke();
    }
    g.lineCap = 'butt';
    g.lineJoin = 'miter';
    // The plane (side() has its nose at -x), with a pulsing ring until you grab it.
    side(g, s.x, s.y, 0.34, s.ang + Math.PI, C.ink);
    if (!s.armed) {
      g.strokeStyle = 'rgba(19,29,56,.45)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(s.x, s.y, 15 + Math.sin(s.t * 5) * 3, 0, Math.PI * 2);
      g.stroke();
    }
    text(g, s.armed ? 'STAY IN THE GREEN' : 'PUT YOUR FINGER ON THE PLANE · DRAG IT ALONG', 12, 214, 8, C.ink);
  },
};

export const loopSummary = (tier: RarityTier, wobbled?: boolean) =>
  atTier(tier, () => {
    const n = loopCount(),
      lo = Math.floor(n),
      loops = n > lo ? `${lo} or ${lo + 1} loops` : lo === 1 ? 'one loop' : `${lo} loops`;
    return `Drag the plane along a random course: ${loops} in ${Math.round(seconds())} s.`;
  }, wobbled);

export function LoopGame(props: MiniGameProps) {
  return <CanvasGame def={def} {...props} />;
}
