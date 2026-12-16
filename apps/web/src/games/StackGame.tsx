import type { RarityTier } from '@tw/shared';
import type { MiniGameProps } from './index.ts';
import { CanvasGame } from './canvas/CanvasGame.tsx';
import { atTier, C, H, L, Li, rnd, sfx, text, W, type CanvasGameDef, wobbling } from './canvas/kit.ts';

/**
 * Stack the cans (2026-12-14, from the user's picks): a crane swings a cargo can (a ULD) left and
 * right; tap to drop it on the stack. Whatever hangs over the edge is cut off, so the stack gets
 * thinner; a dead-on drop is "Perfect" and grows the can back a little. Missing the stack, or a can
 * too thin to keep, is a miss (the next can comes a bit wider). Rarer: the crane swings faster, you
 * need more cans, and the first can is narrower.
 */
interface Can {
  x: number;
  w: number;
}
interface Bit extends Can {
  y: number;
  vx: number;
  vy: number;
  r: number;
  vr: number;
}
interface Stack {
  stack: Can[];
  w0: number;
  cx: number;
  dir: number;
  cw: number;
  drop: (Can & { y: number; vy: number }) | null;
  bits: Bit[];
  wait: number;
  stacked: number;
  need: number;
  cam: number;
  flash: number;
}

const GY = 196;
const LH = 18;
const HY = 58;
const topY = (i: number) => GY - 10 - i * LH;
const fresh = (s: Stack, w: number) => {
  s.cw = w;
  s.dir = Math.random() < 0.5 ? 1 : -1;
  s.cx = s.dir > 0 ? 60 : 260;
  s.wait = 0.25;
};

function can(g: CanvasRenderingContext2D, x: number, y: number, w: number, col = '#D9DFEA') {
  const cut = Math.min(8, w * 0.25);
  g.fillStyle = col;
  g.strokeStyle = C.ink;
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(x, y + 1);
  g.lineTo(x + w, y + 1);
  g.lineTo(x + w, y + LH);
  g.lineTo(x + cut, y + LH);
  g.lineTo(x, y + LH - cut);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = C.yellow;
  g.fillRect(x + 1, y + 2, w - 2, 2);
  g.strokeStyle = 'rgba(19,29,56,.22)';
  g.lineWidth = 1;
  for (let k = x + 9; k < x + w - 4; k += 9) {
    g.beginPath();
    g.moveTo(k, y + 6);
    g.lineTo(k, y + LH - 3);
    g.stroke();
  }
}

const def: CanvasGameDef<Stack> = {
  label: 'Stack the cans. Tap to drop each cargo can right on top of the stack.',
  init() {
    const w0 = L(84, 78, 72);
    return { stack: [{ x: 160 - w0 / 2, w: w0 }], w0, cx: 60, dir: 1, cw: w0, drop: null, bits: [], wait: 0.15, stacked: 0, need: Li(6, 7, 8) + (wobbling() ? 2 : 0), cam: 0, flash: 0 };
  },
  step(s, dt, api) {
    s.flash = Math.max(0, s.flash - dt * 3);
    s.cam += (Math.max(0, (s.stack.length - 1) * LH - 80) - s.cam) * Math.min(1, dt * 6);
    for (const b of s.bits) {
      b.vy += 1400 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.r += b.vr * dt;
    }
    s.bits = s.bits.filter((b) => b.y + s.cam < H + 60);
    if (s.wait > 0) {
      s.wait -= dt;
      return;
    }
    const d = s.drop;
    if (!d) {
      s.cx += s.dir * L(115, 155, 190) * dt;
      if (s.cx > 260) {
        s.cx = 260;
        s.dir = -1;
      } else if (s.cx < 60) {
        s.cx = 60;
        s.dir = 1;
      }
      return;
    }
    d.vy += 2200 * dt;
    d.y += d.vy * dt;
    const n = s.stack.length,
      landY = topY(n);
    if (d.y < landY) return;
    s.drop = null;
    const top = s.stack[n - 1]!;
    const lo = Math.max(d.x, top.x),
      hi = Math.min(d.x + d.w, top.x + top.w),
      ov = hi - lo;
    const fall = (x: number, w: number, sgn: number) => s.bits.push({ x, w, y: landY, vx: sgn * rnd(30, 60), vy: -40, r: 0, vr: sgn * rnd(3, 6) });
    if (ov < L(14, 16, 18)) {
      fall(d.x, d.w, d.x < top.x ? -1 : 1);
      sfx.thud(0.3);
      api.miss(ov <= 0 ? 'Missed the stack!' : 'Too thin!');
      fresh(s, Math.min(s.w0, top.w + 10));
      s.wait = 0.5;
      return;
    }
    let layer: Can;
    if (ov >= Math.min(d.w, top.w) - L(4, 3, 3)) {
      const nw = Math.min(s.w0, Math.min(d.w, top.w) + L(6, 4, 4));
      layer = { x: top.x + top.w / 2 - nw / 2, w: nw };
      api.note('Perfect!');
      sfx.beep(1046, 0.09, 0.05);
    } else {
      layer = { x: lo, w: ov };
      if (d.x < lo) fall(d.x, lo - d.x, -1);
      if (d.x + d.w > hi) fall(hi, d.x + d.w - hi, 1);
      sfx.thud(0.2);
    }
    s.stack.push(layer);
    s.stacked++;
    s.flash = 1;
    sfx.hit(s.stacked);
    if (s.stacked >= s.need) return api.win();
    fresh(s, layer.w);
  },
  down(s) {
    if (s.drop || s.wait > 0) return;
    s.drop = { x: s.cx - s.cw / 2, w: s.cw, y: HY - s.cam, vy: 0 };
    sfx.tap(0.8);
  },
  keyAt: { x: 160, y: 110 },
  status: (s) => `Stacked ${s.stacked} / ${s.need}`,
  progress: (s) => s.stacked / s.need,
  draw(g, s) {
    const cam = s.cam;
    g.fillStyle = C.cloud;
    g.fillRect(0, 0, W, H);
    // Apron and the loader the stack sits on.
    g.fillStyle = '#C9D2E3';
    g.fillRect(0, GY + cam, W, H);
    const b = s.stack[0]!;
    g.fillStyle = C.ink2;
    g.fillRect(b.x - 6, GY - 10 + cam, b.w + 12, 10);
    g.fillStyle = C.ink;
    for (const wx of [b.x + 4, b.x + b.w - 4]) {
      g.beginPath();
      g.arc(wx, GY + 2 + cam, 4, 0, 7);
      g.fill();
    }
    // The stack.
    for (let i = 1; i < s.stack.length; i++) {
      const l = s.stack[i]!;
      can(g, l.x, topY(i) + cam, l.w);
      if (i === s.stack.length - 1 && s.flash > 0) {
        g.fillStyle = `rgba(15,122,104,${0.45 * s.flash})`;
        g.fillRect(l.x, topY(i) + cam, l.w, LH);
      }
    }
    // Guides up from the top can's edges.
    const top = s.stack[s.stack.length - 1]!,
      ty = topY(s.stack.length - 1) + cam;
    g.strokeStyle = C.rule;
    g.lineWidth = 1;
    g.setLineDash([3, 4]);
    g.beginPath();
    g.moveTo(top.x, ty);
    g.lineTo(top.x, HY);
    g.moveTo(top.x + top.w, ty);
    g.lineTo(top.x + top.w, HY);
    g.stroke();
    g.setLineDash([]);
    // Cut bits tumbling away.
    for (const p of s.bits) {
      g.save();
      g.translate(p.x + p.w / 2, p.y + cam + LH / 2);
      g.rotate(p.r);
      can(g, -p.w / 2, -LH / 2, p.w, '#C9D2E3');
      g.restore();
    }
    // Crane rail, trolley, cable and the hanging (or falling) can.
    g.fillStyle = C.ink;
    g.fillRect(0, 28, W, 3);
    g.fillStyle = C.ink2;
    g.fillRect(s.cx - 11, 24, 22, 10);
    g.strokeStyle = C.ink;
    g.lineWidth = 1.5;
    if (s.drop) {
      can(g, s.drop.x, s.drop.y + cam, s.drop.w);
    } else if (s.wait <= 0) {
      g.beginPath();
      g.moveTo(s.cx - s.dir * 3, 34);
      g.lineTo(s.cx, HY);
      g.stroke();
      can(g, s.cx - s.cw / 2, HY, s.cw);
    } else {
      g.beginPath();
      g.moveTo(s.cx, 34);
      g.lineTo(s.cx, 46);
      g.stroke();
    }
    text(g, 'TAP TO DROP · LINE IT UP', 12, 212, 8, C.ink);
  },
};

export const stackSummary = (tier: RarityTier, wobbled?: boolean) => atTier(tier, () => `Stack ${Li(6, 7, 8) + (wobbling() ? 2 : 0)} cargo cans. Overhangs get cut off.`, wobbled);

export function StackGame(props: MiniGameProps) {
  return <CanvasGame def={def} {...props} />;
}
