import type { RarityTier } from '@tw/shared';
import type { MiniGameProps } from './index.ts';
import { CanvasGame } from './canvas/CanvasGame.tsx';
import { atTier, C, H, L, rnd, wobbling, sfx, side, text, W, type CanvasGameDef } from './canvas/kit.ts';

/**
 * Gate dash (2026-12-14, from the user's picks; jump only, since swiping to slide was too hard): side
 * view, you sprint through the terminal to gate B12. Tap to jump over roller bags, strollers and mop
 * buckets; a tap just before you land still counts. Moving walkways speed you up and four clean dodges
 * in a row give a sprint. Each trip is a miss; the gate closing loses the plane. Rarer: you run faster,
 * things come closer together, the run is longer and the clock tighter.
 */
type Kind = 'bag' | 'stroller' | 'bucket';
interface Obstacle {
  at: number;
  k: Kind;
  passed: boolean;
  hit: boolean;
}
interface Dash {
  y: number;
  vy: number;
  dist: number;
  D: number;
  T: number;
  obs: Obstacle[];
  nextAt: number;
  inv: number;
  stumble: number;
  t: number;
  clock: number;
  streak: number;
  sprint: number;
  walks: [number, number][];
  puffs: { x: number; t: number }[];
  buffer: number;
}

const SIZE: Record<Kind, { w: number; h: number }> = { bag: { w: 16, h: 20 }, stroller: { w: 26, h: 24 }, bucket: { w: 22, h: 14 } };
const GY = 176;
const base = () => L(140, 160, 180);
/** Seconds to spare at a clean run. Wobbled (Record perk): one less. */
const spare = () => L(6, 4.5, 3.5) - (wobbling() ? 1 : 0);
const onWalk = (s: Dash) => s.walks.some(([a, b]) => s.dist + 60 >= a && s.dist + 60 <= b);
const speed = (s: Dash) => base() * (onWalk(s) ? 1.5 : 1) * (s.sprint > 0 ? 1.18 : 1) * (s.stumble > 0 ? 0.3 : 1);
const jump = (s: Dash) => {
  s.vy = 420;
  sfx.beep(520, 0.05, 0.04);
};

const def: CanvasGameDef<Dash> = {
  label: 'Gate dash. Tap to jump over the bags, strollers and buckets and reach the gate before it closes.',
  init: () => {
    const D = L(1900, 2300, 2700);
    // Moving walkways: stretches of the run that go 1.5 times as fast.
    const walks: [number, number][] = [];
    for (let x = 380; x < D - 300; x += rnd(560, 760)) walks.push([x, x + rnd(220, 300)]);
    return { y: 0, vy: 0, dist: 0, D, T: D / (base() * 1.12) + spare(), obs: [], nextAt: 260, inv: 0, stumble: 0, t: 0, clock: 0, streak: 0, sprint: 0, walks, puffs: [], buffer: 0 };
  },
  step(s, dt, api) {
    s.t += dt;
    s.clock += dt;
    if (s.clock >= s.T) return api.fail('Gate closed');
    s.stumble = Math.max(0, s.stumble - dt);
    s.inv = Math.max(0, s.inv - dt);
    s.sprint = Math.max(0, s.sprint - dt);
    s.buffer = Math.max(0, s.buffer - dt);
    s.dist += speed(s) * dt;
    if (s.y > 0 || s.vy > 0) {
      s.vy -= 1500 * dt;
      s.y = Math.max(0, s.y + s.vy * dt);
      if (s.y === 0) {
        s.vy = 0;
        s.puffs.push({ x: 66, t: 0 });
        if (s.buffer > 0) {
          s.buffer = 0;
          jump(s);
        }
      }
    }
    // Spawned by distance, so the gaps stay fair at any speed.
    if (s.dist + W > s.nextAt && s.nextAt < s.D - 120) {
      const k = (['bag', 'bag', 'stroller', 'bucket'] as const)[Math.floor(Math.random() * 4)]!;
      s.obs.push({ at: s.nextAt, k, passed: false, hit: false });
      s.nextAt += rnd(L(230, 200, 175), L(330, 290, 250));
    }
    s.obs = s.obs.filter((o) => o.at - s.dist > -80);
    for (const o of s.obs) {
      const x = 6 + (o.at - s.dist); // the obstacle's left edge; the runner covers x 60–72
      const sz = SIZE[o.k];
      if (x < 72 && x + sz.w > 60 && s.inv <= 0 && !o.hit && s.y < sz.h) {
        o.hit = true;
        s.inv = 1.1;
        s.stumble = 0.5;
        s.streak = 0;
        s.sprint = 0;
        sfx.thud(0.3);
        api.miss('Tripped!');
      }
      if (!o.passed && x + sz.w < 60) {
        o.passed = true;
        if (!o.hit) {
          s.streak++;
          sfx.hit(Math.min(s.streak, 6));
          if (s.streak % 4 === 0) {
            s.sprint = 2.2;
            api.note('Sprint!');
          }
        }
      }
    }
    for (const p of s.puffs) p.t += dt;
    s.puffs = s.puffs.filter((p) => p.t < 0.35);
    if (s.dist >= s.D) api.win();
  },
  // A tap in the air is remembered for a moment, so tapping just before you land still jumps.
  down(s) {
    if (s.y === 0) jump(s);
    else s.buffer = 0.15;
  },
  keyAt: { x: 160, y: 110 },
  status: (s) => `Gate closes in ${Math.max(0, Math.ceil(s.T - s.clock))} s`,
  progress: (s) => s.dist / s.D,
  draw(g, s) {
    const left = s.T - s.clock;
    // Terminal wall and windows (slow parallax), with a plane outside.
    g.fillStyle = '#F4F6FB';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#E3EAF6';
    g.fillRect(0, 40, W, 78);
    const wx = -((s.dist * 0.3) % 80);
    for (let x = wx; x < W; x += 80) {
      g.fillStyle = '#CFE0F2';
      g.fillRect(x + 4, 46, 72, 66);
      g.fillStyle = '#fff';
      g.fillRect(x + 4, 92, 72, 2);
    }
    side(g, 250 - ((s.dist * 0.12) % 420) + 60, 86, 0.55, 0, '#9FB2CF');
    g.fillStyle = '#E3EAF6';
    for (let x = wx; x < W; x += 80) g.fillRect(x, 40, 4, 78);
    // Gate signs going by (faster parallax): B5, B6 ... up to B12 at the end.
    for (let k = 0; k < 8; k++) {
      const sx = 66 + ((s.D / 8) * k - s.dist) * 0.7;
      if (sx < -40 || sx > W + 40) continue;
      g.fillStyle = C.ink;
      g.fillRect(sx, 22, 2, 10);
      g.fillStyle = C.yellow;
      g.fillRect(sx - 14, 30, 30, 13);
      text(g, `B${5 + k}`, sx + 1, 40, 8, C.ink, 'center');
    }
    // Floor, walkways (blue, with chevrons) and tiles.
    g.fillStyle = '#C9D2E3';
    g.fillRect(0, GY, W, H - GY);
    for (const [a, b] of s.walks) {
      const x0 = 6 + (a - s.dist),
        x1 = 6 + (b - s.dist);
      if (x1 < 0 || x0 > W) continue;
      g.fillStyle = '#7FA6D9';
      g.fillRect(x0, GY, x1 - x0, 9);
      g.fillStyle = '#fff';
      for (let x = x0 + ((s.t * 60) % 16); x < x1 - 4; x += 16) {
        g.beginPath();
        g.moveTo(x, GY + 2);
        g.lineTo(x + 4, GY + 4.5);
        g.lineTo(x, GY + 7);
        g.fill();
      }
      g.fillStyle = '#5C7FB5';
      g.fillRect(x0, GY - 14, 3, 14);
      g.fillRect(x1 - 3, GY - 14, 3, 14);
      g.fillRect(x0, GY - 14, x1 - x0, 2);
    }
    g.fillStyle = '#AEB8CC';
    for (let x = -(s.dist % 24); x < W; x += 24) g.fillRect(x, GY + 14, 12, 2);
    // The gate: agent, desk and the jet bridge door, sliding shut in the last 3 seconds.
    const gx = 66 + (s.D - s.dist);
    if (gx < W + 60) {
      const shut = Math.max(0, Math.min(1, 1 - left / 3));
      g.fillStyle = C.ink2;
      g.fillRect(gx, GY - 76, 44, 76);
      g.fillStyle = '#B7C6DD';
      g.fillRect(gx + 4, GY - 72, 36 * (1 - shut * 0.8), 72);
      g.fillStyle = C.jade;
      g.fillRect(gx - 4, GY - 92, 52, 14);
      text(g, 'GATE B12', gx + 22, GY - 82, 8, '#fff', 'center');
      g.fillStyle = '#fff';
      g.fillRect(gx - 34, GY - 24, 26, 24);
      g.strokeStyle = C.ink;
      g.lineWidth = 1;
      g.strokeRect(gx - 33.5, GY - 23.5, 25, 23);
      g.fillStyle = C.ink;
      g.beginPath();
      g.arc(gx - 21, GY - 34, 4, 0, 7);
      g.fill();
      g.fillRect(gx - 24, GY - 30, 6, 7);
    }
    // Obstacles.
    for (const o of s.obs) {
      const x = 6 + (o.at - s.dist),
        sz = SIZE[o.k];
      if (x > W + 40) continue;
      if (o.k === 'bag') {
        g.fillStyle = C.jade;
        g.beginPath();
        g.roundRect(x, GY - 16, sz.w, 16, 3);
        g.fill();
        g.fillStyle = C.ink;
        g.fillRect(x + 6, GY - sz.h, 4, 4);
        g.fillRect(x + 3, GY - 1, 3, 2);
        g.fillRect(x + 11, GY - 1, 3, 2);
      } else if (o.k === 'stroller') {
        g.fillStyle = '#8B6FB8';
        g.beginPath();
        g.moveTo(x + 4, GY - 8);
        g.lineTo(x + 24, GY - 8);
        g.arc(x + 14, GY - 12, 11, 0, Math.PI, true);
        g.fill();
        g.strokeStyle = C.ink;
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(x + 24, GY - 10);
        g.lineTo(x + 28, GY - sz.h);
        g.stroke();
        g.fillStyle = C.ink;
        g.beginPath();
        g.arc(x + 7, GY - 3, 3, 0, 7);
        g.arc(x + 21, GY - 3, 3, 0, 7);
        g.fill();
      } else {
        g.fillStyle = C.yellow;
        g.fillRect(x, GY - 12, 12, 12);
        g.beginPath();
        g.moveTo(x + 14, GY);
        g.lineTo(x + 18, GY - sz.h);
        g.lineTo(x + 22, GY);
        g.fill();
        g.fillStyle = 'rgba(127,166,217,.35)';
        g.beginPath();
        g.ellipse(x + 10, GY + 3, 16, 2.5, 0, 0, 7);
        g.fill();
      }
    }
    // Landing puffs and speed lines.
    for (const p of s.puffs) {
      g.fillStyle = `rgba(133,144,170,${0.5 - p.t})`;
      g.beginPath();
      g.arc(p.x - 8 - p.t * 30, GY - 2, 3 + p.t * 8, 0, 7);
      g.arc(p.x + 8 + p.t * 30, GY - 2, 3 + p.t * 8, 0, 7);
      g.fill();
    }
    if (s.sprint > 0 || onWalk(s)) {
      g.strokeStyle = s.sprint > 0 ? C.jade : '#7FA6D9';
      g.lineWidth = 1.5;
      for (let k = 0; k < 4; k++) {
        const yy = GY - 8 - k * 8 - s.y,
          xx = 44 - ((s.t * 400 + k * 37) % 30);
        g.beginPath();
        g.moveTo(xx, yy);
        g.lineTo(xx - 14, yy);
        g.stroke();
      }
    }
    // The runner, with a backpack: running, jumping or stumbling (blinking while it can't trip again).
    const x = 66,
      by = GY - s.y;
    if (!(s.inv > 0 && Math.floor(s.t * 14) % 2)) {
      g.strokeStyle = C.ink;
      g.fillStyle = C.ink;
      g.lineWidth = 3;
      g.lineCap = 'round';
      const run = s.y > 0 ? 0.6 : Math.sin(s.t * (s.sprint > 0 ? 24 : 18));
      const lean = s.stumble > 0 ? 6 : 2;
      g.beginPath();
      g.arc(x + lean, by - 27, 4.5, 0, 7);
      g.fill();
      g.fillStyle = C.red;
      g.fillRect(x - 6 + lean / 2, by - 22, 5, 9);
      g.beginPath();
      g.moveTo(x + lean, by - 22);
      g.lineTo(x, by - 11);
      g.moveTo(x, by - 11);
      g.lineTo(x - 6 * run, by);
      g.moveTo(x, by - 11);
      g.lineTo(x + 6 * run, by - (s.y > 0 ? 4 : 0));
      g.moveTo(x + lean, by - 19);
      g.lineTo(x + lean + 7 * run, by - 13);
      g.moveTo(x + lean, by - 19);
      g.lineTo(x + lean - 6 * run, by - 14);
      g.stroke();
      g.lineCap = 'butt';
    }
    // Departure board: final call, blinking red in the last 3 seconds.
    const urgent = left < 3 && Math.floor(s.t * 4) % 2;
    g.fillStyle = C.ink;
    g.fillRect(W / 2 - 58, 4, 116, 15);
    text(g, 'B12 · FINAL CALL', W / 2, 15, 8, urgent ? C.red : C.yellow, 'center');
    if (s.streak > 1) text(g, `×${s.streak}`, 66, by - 40, 9, C.jade, 'center');
    text(g, 'TAP TO JUMP', 12, 212, 8, C.ink);
  },
};

export const dashSummary = (tier: RarityTier, wobbled?: boolean) =>
  atTier(tier, () => `Jump the bags and strollers and reach the gate in ${Math.ceil(L(1900, 2300, 2700) / (base() * 1.12) + spare())} s.`, wobbled);

export function GateDashGame(props: MiniGameProps) {
  return <CanvasGame def={def} {...props} />;
}
