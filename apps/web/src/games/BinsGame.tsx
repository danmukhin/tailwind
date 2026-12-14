import type { RarityTier } from '@tw/shared';
import type { MiniGameProps } from './index.ts';
import { CanvasGame } from './canvas/CanvasGame.tsx';
import { atTier, C, clamp, H, L, Li, lv, rnd, sfx, text, W, type CanvasGameDef } from './canvas/kit.ts';

/**
 * Overhead bins (2026-12-14, from the user's picks): looking down the cabin at five overhead bins.
 * Bins pop open and a bag starts sliding out; tap the bin to slam it shut before the bag drops. A bin
 * with a passenger's hand in it must be left alone. Rarer: more bins open at once, bags slide out
 * faster, the hand comes more often (and from epic, sometimes a moment after the bin opens).
 */
interface Bin {
  st: 'shut' | 'open' | 'hand';
  t: number;
  dur: number;
  willHand: boolean;
  slam: number;
  drop: number;
}
const BINS_X = (i: number) => 10 + i * 60;

const def: CanvasGameDef<{ bins: Bin[]; slammed: number; need: number; next: number }> = {
  label: 'Overhead bins. Tap a bin to slam it shut before its bag falls out. Leave bins with a hand in them alone.',
  init: () => ({
    bins: Array.from({ length: 5 }, () => ({ st: 'shut' as const, t: 0, dur: 1, willHand: false, slam: 0, drop: -1 })),
    slammed: 0,
    need: Li(8, 10, 12),
    next: 0.6,
  }),
  step(s, dt, api) {
    s.next -= dt;
    const open = s.bins.filter((b) => b.st !== 'shut').length;
    if (s.next <= 0 && open < Li(2, 3, 3)) {
      const shut = s.bins.filter((b) => b.st === 'shut' && b.drop < 0);
      const b = shut[Math.floor(Math.random() * shut.length)];
      if (b) {
        b.t = 0;
        if (Math.random() < L(0.15, 0.22, 0.25)) {
          b.st = 'hand';
          b.dur = 1.1;
        } else {
          b.st = 'open';
          b.dur = L(1.5, 1.2, 0.95);
          b.willHand = lv() >= 0.75 && Math.random() < 0.2;
        }
      }
      s.next = L(0.9, 0.7, 0.55) * rnd(0.7, 1.3);
    }
    for (const b of s.bins) {
      b.slam = Math.max(0, b.slam - dt * 4);
      if (b.drop >= 0) {
        b.drop += dt;
        if (b.drop > 0.6) b.drop = -1;
      }
      if (b.st === 'shut') continue;
      b.t += dt;
      if (b.st === 'open' && b.willHand && b.t > 0.3) {
        b.st = 'hand';
        b.t = 0;
        b.dur = 1.0;
        b.willHand = false;
      }
      if (b.st === 'open' && b.t >= b.dur) {
        b.st = 'shut';
        b.drop = 0;
        sfx.thud(0.25);
        api.miss('Bag fell out!');
      }
      if (b.st === 'hand' && b.t >= b.dur) b.st = 'shut';
    }
  },
  down(s, x, y, api) {
    if (y < 30 || y > 120) return;
    const b = s.bins[clamp(Math.floor((x - 10) / 60), 0, 4)]!;
    if (b.st === 'open') {
      b.st = 'shut';
      b.slam = 1;
      s.slammed++;
      sfx.thud(0.2);
      sfx.hit(Math.min(10, s.slammed));
      if (s.slammed >= s.need) api.win();
    } else if (b.st === 'hand') {
      b.st = 'shut';
      api.miss("That's a hand!");
    }
  },
  numberKeys: Array.from({ length: 5 }, (_, i) => ({ x: BINS_X(i) + 28, y: 57 })),
  status: (s) => `Slammed ${s.slammed} / ${s.need}`,
  progress: (s) => s.slammed / s.need,
  draw(g, s) {
    g.fillStyle = '#F7F4EE';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#E4E8F1';
    g.fillRect(0, 0, W, 34);
    s.bins.forEach((b, i) => {
      const x = BINS_X(i),
        y = 34;
      g.fillStyle = '#fff';
      g.fillRect(x, y, 56, 46);
      g.strokeStyle = '#B9C2D6';
      g.lineWidth = 1.5;
      g.strokeRect(x + 0.5, y + 0.5, 55, 45);
      if (b.st !== 'shut') {
        g.fillStyle = '#3B4664';
        g.fillRect(x + 3, y + 3, 50, 40);
        g.fillStyle = '#fff';
        g.fillRect(x, y + 46, 56, 8); // the door, swung down
        if (b.st === 'open') {
          const u = Math.min(1, b.t / b.dur);
          g.fillStyle = u > 0.7 ? C.red : C.jade;
          g.fillRect(x + 12, y + 18 + u * 34, 32, 22);
          g.fillStyle = 'rgba(0,0,0,.15)';
          g.fillRect(x + 25, y + 16 + u * 34, 6, 4);
        } else {
          g.fillStyle = '#E9B48A';
          g.beginPath();
          g.ellipse(x + 28, y + 50, 10, 8, 0, 0, 7);
          g.fill();
          for (let k = 0; k < 4; k++) g.fillRect(x + 20 + k * 5, y + 54, 3, 9);
        }
      } else if (b.slam > 0) {
        g.fillStyle = `rgba(15,122,104,${b.slam * 0.4})`;
        g.fillRect(x, y, 56, 46);
      }
      if (b.drop >= 0) {
        g.fillStyle = C.red;
        g.fillRect(x + 12, y + 60 + b.drop * 160, 32, 22);
      }
    });
    g.fillStyle = '#D3D9E6';
    for (let i = 0; i < 5; i++) {
      g.fillRect(14 + i * 60, 150, 22, 50);
      g.fillRect(40 + i * 60, 150, 22, 50);
    }
    text(g, 'TAP OPEN BINS · NOT THE HAND', 10, 136, 8, C.ink);
  },
};

export const binsSummary = (tier: RarityTier) => atTier(tier, () => `Slam ${Li(8, 10, 12)} bins shut. Leave the hands alone.`);

export function BinsGame(props: MiniGameProps) {
  return <CanvasGame def={def} {...props} />;
}
