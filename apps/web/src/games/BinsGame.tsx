import type { RarityTier } from '@tw/shared';
import type { MiniGameProps } from './index.ts';
import { CanvasGame } from './canvas/CanvasGame.tsx';
import { atTier, C, clamp, H, L, Li, lv, rnd, sfx, text, W, type CanvasGameDef, wobbling } from './canvas/kit.ts';

/**
 * Overhead bins (2026-12-14, from the user's picks): looking up at a row of five overhead bins.
 * Bins pop open and a suitcase starts sliding out; tap the bin to slam it shut before the bag drops.
 * A bin with a passenger's hand in it must be left alone. Rarer: more bins open at once, bags slide
 * out faster, the hand comes more often (and from epic, sometimes a moment after the bin opens).
 * Redrawn 2026-12-14 (the user: "it doesnt look good", and remove the shapes under the bins): bigger
 * bins with doors that swing up, real suitcases, an arm reaching up, and bags that tumble to the floor.
 */
interface Bin {
  st: 'shut' | 'open' | 'hand';
  t: number;
  dur: number;
  willHand: boolean;
  /** 1 right after a slam, fading to 0: the door snaps down and the bin shakes. */
  slam: number;
  /** How far the door has swung up, 0 to 1. */
  door: number;
  bag: string;
}
interface Fallen {
  x: number;
  y: number;
  vy: number;
  rot: number;
  spin: number;
  t: number;
  bag: string;
}

const BIN_W = 58;
const BIN_Y = 30;
const BIN_H = 84;
const LIP = BIN_Y + BIN_H; // the bins' underside
const FLOOR = 190;
const BINS_X = (i: number) => 7 + i * 62;
const BAGS = ['#0F7A68', '#3E64C8', '#E0A410', '#8E4B8A', '#D9653B'];

/** A hard-shell suitcase, standing, bottom centre at (0, 0). */
function suitcase(g: CanvasRenderingContext2D, w: number, h: number, col: string) {
  g.fillStyle = C.ink;
  g.beginPath();
  g.roundRect(-w * 0.2, -h - 6, w * 0.4, 7, 2);
  g.fill();
  g.fillStyle = col;
  g.beginPath();
  g.roundRect(-w / 2, -h, w, h, 4);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.18)';
  g.fillRect(-w / 2 + 3, -h + 3, w - 6, 3);
  g.fillStyle = 'rgba(0,0,0,.18)';
  for (const f of [-0.22, 0.22]) g.fillRect(f * w - 1, -h + 5, 2, h - 9);
  g.fillStyle = C.ink;
  for (const f of [-0.3, 0.3]) {
    g.beginPath();
    g.arc(f * w, 0, 2.4, 0, 7);
    g.fill();
  }
}

const def: CanvasGameDef<{ bins: Bin[]; fallen: Fallen[]; slammed: number; need: number; next: number }> = {
  label: 'Overhead bins. Tap a bin to slam it shut before its bag falls out. Leave bins with a hand in them alone.',
  init: () => ({
    bins: Array.from({ length: 5 }, () => ({ st: 'shut' as const, t: 0, dur: 1, willHand: false, slam: 0, door: 0, bag: BAGS[0]! })),
    fallen: [],
    slammed: 0,
    need: Li(8, 10, 12),
    next: 0.6,
  }),
  step(s, dt, api) {
    s.next -= dt;
    const open = s.bins.filter((b) => b.st !== 'shut').length;
    if (s.next <= 0 && open < Li(2, 3, 3) + (wobbling() ? 1 : 0)) {
      const shut = s.bins.filter((b) => b.st === 'shut' && b.door < 0.05);
      const b = shut[Math.floor(Math.random() * shut.length)];
      if (b) {
        b.t = 0;
        b.bag = BAGS[Math.floor(Math.random() * BAGS.length)]!;
        if (Math.random() < L(0.15, 0.22, 0.25)) {
          b.st = 'hand';
          b.dur = 1.1;
        } else {
          b.st = 'open';
          b.dur = L(1.5, 1.2, 0.95);
          b.willHand = lv() >= 0.75 && Math.random() < 0.2;
        }
        sfx.tap(0.7);
      }
      s.next = L(0.9, 0.7, 0.55) * rnd(0.7, 1.3);
    }
    for (const f of s.fallen) {
      f.t += dt;
      if (f.y < FLOOR) {
        f.vy += 900 * dt;
        f.y += f.vy * dt;
        f.rot += f.spin * dt;
        if (f.y >= FLOOR) {
          f.y = FLOOR;
          f.rot = 0;
          sfx.thud(0.35);
        }
      }
    }
    s.fallen = s.fallen.filter((f) => f.t < 1.6);
    s.bins.forEach((b, i) => {
      b.slam = Math.max(0, b.slam - dt * 4);
      b.door = b.st === 'shut' ? Math.max(0, b.door - dt * 12) : Math.min(1, b.door + dt * 9);
      if (b.st === 'shut') return;
      b.t += dt;
      if (b.st === 'open' && b.willHand && b.t > 0.3) {
        b.st = 'hand';
        b.t = 0;
        b.dur = 1.0;
        b.willHand = false;
      }
      if (b.st === 'open' && b.t >= b.dur) {
        b.st = 'shut';
        s.fallen.push({ x: BINS_X(i) + BIN_W / 2, y: LIP + 4, vy: 40, rot: 0, spin: rnd(5, 9) * (Math.random() < 0.5 ? -1 : 1), t: 0, bag: b.bag });
        sfx.whoosh(0.25, 0.08);
        api.miss('Bag fell out!');
      }
      if (b.st === 'hand' && b.t >= b.dur) b.st = 'shut';
    });
  },
  down(s, x, y, api) {
    if (y < BIN_Y - 20 || y > LIP + 40) return;
    const b = s.bins[clamp(Math.floor((x - 5) / 62), 0, 4)]!;
    if (b.st === 'open') {
      b.st = 'shut';
      b.slam = 1;
      s.slammed++;
      sfx.thud(0.2);
      sfx.hit(Math.min(10, s.slammed));
      if (s.slammed >= s.need) api.win();
    } else if (b.st === 'hand') {
      b.st = 'shut';
      b.slam = 1;
      api.miss("That's a hand!");
    }
  },
  numberKeys: Array.from({ length: 5 }, (_, i) => ({ x: BINS_X(i) + BIN_W / 2, y: BIN_Y + BIN_H / 2 })),
  status: (s) => `Slammed ${s.slammed} / ${s.need}`,
  progress: (s) => s.slammed / s.need,
  draw(g, s) {
    // Cabin: ceiling with its light strip, the wall, then the aisle carpet where bags land.
    const wall = g.createLinearGradient(0, 0, 0, H);
    wall.addColorStop(0, '#F4F1EA');
    wall.addColorStop(1, '#ECE7DD');
    g.fillStyle = wall;
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#E4E8F1';
    g.fillRect(0, 0, W, BIN_Y - 6);
    g.fillStyle = '#FFFFFF';
    g.fillRect(0, 3, W, 1.5);
    g.fillStyle = '#C9CFDD';
    g.fillRect(0, FLOOR, W, H - FLOOR);
    g.fillStyle = '#B7BED0';
    for (let x = 6; x < W; x += 12) for (let y = FLOOR + 6; y < H; y += 8) g.fillRect(x + ((y / 8) % 2) * 6, y, 2, 2);
    // The bins' underside, a long lip with reading lights.
    g.fillStyle = '#D9DEEA';
    g.fillRect(0, LIP, W, 10);
    g.fillStyle = '#C3CADB';
    g.fillRect(0, LIP + 10, W, 1.5);

    s.bins.forEach((b, i) => {
      const shake = b.slam > 0 ? Math.sin(b.slam * 40) * b.slam * 2 : 0;
      const x = BINS_X(i) + shake;
      const u = b.st === 'open' ? Math.min(1, b.t / b.dur) : 0;
      const danger = b.st === 'open' && u > 0.65;
      g.fillStyle = '#FFFBEA';
      g.fillRect(x + BIN_W / 2 - 8, LIP + 4, 4, 2);
      g.fillRect(x + BIN_W / 2 + 4, LIP + 4, 4, 2);

      if (b.door > 0.02) {
        // Inside the bin: dark, with the suitcase sliding toward you.
        g.fillStyle = '#2A3350';
        g.beginPath();
        g.roundRect(x, BIN_Y, BIN_W, BIN_H, 5);
        g.fill();
        g.fillStyle = '#353F60';
        g.fillRect(x + 4, BIN_Y + 4, BIN_W - 8, 14);
        if (b.st !== 'shut') {
          const sc = 0.8 + u * 0.35;
          const tilt = u > 0.7 ? Math.sin(b.t * 30) * 0.06 * u : 0;
          g.save();
          g.beginPath();
          g.rect(x - 4, BIN_Y, BIN_W + 8, BIN_H + 30);
          g.clip();
          g.translate(x + BIN_W / 2, BIN_Y + 66 + u * 30);
          g.rotate(tilt);
          g.scale(sc, sc);
          suitcase(g, 34, 30, b.bag);
          g.restore();
        }
        // The door, swung up above the bin.
        const dh = 11 * b.door;
        g.fillStyle = '#FFFFFF';
        g.strokeStyle = '#C3CADB';
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(x, BIN_Y);
        g.lineTo(x + BIN_W, BIN_Y);
        g.lineTo(x + BIN_W - 3, BIN_Y - dh);
        g.lineTo(x + 3, BIN_Y - dh);
        g.closePath();
        g.fill();
        g.stroke();
        if (danger) {
          g.strokeStyle = C.red;
          g.lineWidth = 2.5 + Math.sin(b.t * 25);
          g.beginPath();
          g.roundRect(x - 1, BIN_Y - 1, BIN_W + 2, BIN_H + 2, 6);
          g.stroke();
        }
      } else {
        // A shut bin: a white door, lighter at the top, with its latch.
        const door = g.createLinearGradient(0, BIN_Y, 0, LIP);
        door.addColorStop(0, '#FFFFFF');
        door.addColorStop(1, '#EEF1F7');
        g.fillStyle = door;
        g.strokeStyle = '#C3CADB';
        g.lineWidth = 1.2;
        g.beginPath();
        g.roundRect(x + 0.5, BIN_Y + 0.5, BIN_W - 1, BIN_H - 1, 5);
        g.fill();
        g.stroke();
        g.fillStyle = '#DCE1EC';
        g.fillRect(x + 6, BIN_Y + 8, BIN_W - 12, 1);
        g.fillStyle = C.ink2;
        g.beginPath();
        g.roundRect(x + BIN_W / 2 - 10, LIP - 13, 20, 6, 3);
        g.fill();
        if (b.slam > 0) {
          g.fillStyle = `rgba(15,122,104,${b.slam * 0.35})`;
          g.beginPath();
          g.roundRect(x, BIN_Y, BIN_W, BIN_H, 5);
          g.fill();
          // Impact lines off the bottom corners.
          g.strokeStyle = `rgba(19,29,56,${b.slam * 0.6})`;
          g.lineWidth = 1.5;
          g.beginPath();
          for (const [sx, dx] of [
            [x - 2, -1],
            [x + BIN_W + 2, 1],
          ] as const) {
            g.moveTo(sx, LIP - 4);
            g.lineTo(sx + dx * 7 * (1.2 - b.slam * 0.2), LIP + 2);
          }
          g.stroke();
        }
      }

      // A passenger reaching up into the bin: sleeve, wrist, fingers over the edge.
      if (b.st === 'hand') {
        const rise = Math.min(1, b.t / 0.15);
        const hx = x + BIN_W / 2;
        const hy = LIP - 8 + (1 - rise) * 50;
        g.fillStyle = '#3E64C8';
        g.beginPath();
        g.moveTo(hx - 9, hy + 20);
        g.lineTo(hx + 9, hy + 20);
        g.lineTo(hx + 16, H);
        g.lineTo(hx - 16, H);
        g.closePath();
        g.fill();
        g.fillStyle = '#3456AE';
        g.fillRect(hx - 10, hy + 18, 20, 6);
        g.fillStyle = '#E9B48A';
        g.fillRect(hx - 7, hy + 8, 14, 11);
        g.beginPath();
        g.ellipse(hx, hy + 6, 14, 10, 0, 0, 7);
        g.fill();
        g.fillStyle = '#D99C70';
        for (let k = 0; k < 4; k++) {
          g.beginPath();
          g.roundRect(hx - 13 + k * 6.8, hy - 10, 5.6, 15, 2.8);
          g.fill();
        }
        g.beginPath();
        g.ellipse(hx + 14, hy + 8, 3.5, 6, -0.5, 0, 7);
        g.fill();
      }
    });

    for (const f of s.fallen) {
      g.save();
      g.globalAlpha = f.t > 1.2 ? Math.max(0, (1.6 - f.t) / 0.4) : 1;
      g.translate(f.x, f.y);
      g.rotate(f.rot);
      suitcase(g, 34 * 1.15, 30 * 1.15, f.bag);
      g.restore();
    }

    text(g, 'TAP OPEN BINS · NOT THE HAND', W / 2, 13, 8, C.muted, 'center');
  },
};

export const binsSummary = (tier: RarityTier, wobbled?: boolean) => atTier(tier, () => `Slam ${Li(8, 10, 12)} bins shut. Leave the hands alone.`, wobbled);

export function BinsGame(props: MiniGameProps) {
  return <CanvasGame def={def} {...props} />;
}
