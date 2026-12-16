import type { RarityTier } from '@tw/shared';
import type { MiniGameProps } from './index.ts';
import { CanvasGame } from './canvas/CanvasGame.tsx';
import { atTier, C, H, L, Li, rnd, sfx, text, W, type CanvasGameDef, wobbling } from './canvas/kit.ts';

/**
 * Stamp it (2026-12-14, from the user's picks): open passports ride a belt under a rubber stamp; tap to
 * slam it into the empty box. The photo, the wrong spot, empty belt or a passport going by unstamped
 * are misses. The belt changes speed for every passport and the photo can be on either page. Rarer:
 * a faster belt whose speed swings more, a smaller box, and more stamps.
 */
interface Passport {
  x: number;
  photoCx: number;
  boxCx: number;
  bw: number;
  done: boolean;
  mark: { rx: number; ok: boolean } | null;
  flash: number;
}
interface Stamp {
  pp: Passport[];
  v: number;
  vt: number;
  belt: number;
  ok: number;
  need: number;
  slam: number;
  cool: number;
  /** Seconds left of the 3-2-1 before the belt starts (2026-12-14, the user: "stamp it also needs a 3 2 1"). */
  count: number;
}

const SX = 160;
const SY = 119;
const PW = 130;
const PAGE = 65;

function make(x: number): Passport {
  const flip = Math.random() < 0.5,
    bw = L(32, 28, 24);
  const photoPage = flip ? PAGE : 0,
    boxPage = flip ? 0 : PAGE;
  return { x, photoCx: photoPage + PAGE / 2 + rnd(-6, 6), boxCx: boxPage + PAGE / 2 + rnd(-(PAGE - bw) / 2 + 5, (PAGE - bw) / 2 - 5), bw, done: false, mark: null, flash: 0 };
}
const nextSpeed = (s: Stamp) => {
  const va = L(0.15, 0.22, 0.3);
  s.vt = L(160, 185, 210) * (1 + rnd(-va, va));
};

const def: CanvasGameDef<Stamp> = {
  label: 'Stamp it. Tap to stamp the empty box on each passport as it passes under the stamp. Not the photo.',
  init: () => ({ pp: [], v: L(160, 185, 210), vt: L(160, 185, 210), belt: 0, ok: 0, need: Li(6, 7, 8) + (wobbling() ? 2 : 0), slam: -1, cool: 0, count: 3 }),
  step(s, dt, api) {
    if (s.count > 0) {
      // A beep on each number, a higher one as the belt starts.
      const before = Math.ceil(s.count);
      s.count -= dt;
      const after = Math.ceil(s.count);
      if (after !== before) sfx.beep(after > 0 ? 660 : 990, after > 0 ? 0.08 : 0.14, 0.06);
      if (s.pp.length === 0) s.pp.push(make(220));
      return;
    }
    s.cool = Math.max(0, s.cool - dt);
    if (s.slam >= 0) {
      s.slam += dt;
      if (s.slam > 0.24) s.slam = -1;
    }
    s.v += (s.vt - s.v) * Math.min(1, dt * 4);
    s.belt += s.v * dt;
    const last = s.pp[s.pp.length - 1];
    if (!last) s.pp.push(make(220));
    else if (last.x + PW < W - 46) s.pp.push(make(Math.max(W + 4, last.x + PW + 46)));
    for (const p of s.pp) {
      p.x -= s.v * dt;
      p.flash = Math.max(0, p.flash - dt * 3);
      if (!p.done && p.x + PW < SX - 12) {
        p.done = true;
        api.miss('Missed one');
        nextSpeed(s);
      }
    }
    s.pp = s.pp.filter((p) => p.x + PW > -20);
  },
  down(s, _x, _y, api) {
    if (s.count > 0 || s.cool > 0) return;
    s.cool = 0.2;
    s.slam = 0;
    sfx.thud(0.45);
    const p = s.pp.find((q) => !q.done && q.x + PW > SX - 12);
    if (!p || p.x > SX + 12) return api.miss('Off the page');
    const rx = SX - p.x;
    p.done = true;
    nextSpeed(s);
    if (Math.abs(rx - p.boxCx) <= p.bw / 2 - 2) {
      p.mark = { rx, ok: true };
      p.flash = 1;
      s.ok++;
      sfx.hit(s.ok);
      api.note(Math.abs(rx - p.boxCx) <= 4 ? 'Dead centre!' : 'Stamped!');
      if (s.ok >= s.need) api.win();
      return;
    }
    p.mark = { rx, ok: false };
    if (rx < 0 || rx > PW) api.miss('Off the page');
    else if (Math.abs(rx - p.photoCx) <= 19) api.miss('Not the photo!');
    else api.miss('Missed the box');
  },
  keyAt: { x: SX, y: SY },
  status: (s) => `Stamped ${s.ok} / ${s.need}`,
  progress: (s) => s.ok / s.need,
  draw(g, s) {
    g.fillStyle = '#EEF1F7';
    g.fillRect(0, 0, W, H);
    // Belt.
    g.fillStyle = '#3B4664';
    g.fillRect(0, 72, W, 96);
    g.fillStyle = '#4A5573';
    for (let x = -(s.belt % 18); x < W; x += 18) g.fillRect(x, 72, 3, 96);
    g.fillStyle = C.ink;
    g.fillRect(0, 70, W, 3);
    g.fillRect(0, 167, W, 3);
    // Passports.
    for (const p of s.pp) {
      const x = p.x;
      g.fillStyle = C.ink2;
      g.beginPath();
      g.roundRect(x - 3, 77, PW + 6, 86, 4);
      g.fill();
      g.fillStyle = '#FBFAF6';
      g.fillRect(x, 80, 64, 80);
      g.fillRect(x + 66, 80, 64, 80);
      g.fillStyle = '#E4E8F1';
      g.fillRect(x + 64, 80, 2, 80);
      // Photo.
      const pc = x + p.photoCx;
      g.fillStyle = '#DCE3F5';
      g.fillRect(pc - 15, SY - 19, 30, 38);
      g.fillStyle = C.faint;
      g.beginPath();
      g.arc(pc, SY - 6, 7, 0, 7);
      g.fill();
      g.beginPath();
      g.ellipse(pc, SY + 19, 12, 10, 0, Math.PI, 0);
      g.fill();
      g.fillStyle = C.rule;
      g.fillRect(pc - 18, 146, 36, 3);
      g.fillRect(pc - 18, 152, 24, 3);
      g.fillRect(pc - 18, 88, 30, 3);
      // The empty box.
      const bc = x + p.boxCx;
      g.fillRect(bc - 16, 88, 32, 3);
      g.fillRect(bc - 16, 94, 20, 3);
      if (p.flash > 0) {
        g.fillStyle = `rgba(15,122,104,${0.3 * p.flash})`;
        g.fillRect(bc - p.bw / 2, SY - 17, p.bw, 34);
      }
      g.strokeStyle = C.faint;
      g.lineWidth = 1.2;
      g.setLineDash([3, 2]);
      g.strokeRect(bc - p.bw / 2 + 0.5, SY - 17 + 0.5, p.bw - 1, 33);
      g.setLineDash([]);
      // Ink.
      if (p.mark) {
        const mx = x + p.mark.rx,
          col = p.mark.ok ? C.jade : C.red;
        g.strokeStyle = col;
        g.lineWidth = 2.5;
        g.beginPath();
        g.arc(mx, SY, 11, 0, 7);
        g.stroke();
        g.lineWidth = 1;
        g.beginPath();
        g.arc(mx, SY, 7.5, 0, 7);
        g.stroke();
        text(g, p.mark.ok ? 'OK' : 'X', mx, SY + 3, 7, col, 'center');
      }
    }
    // Aim ring under the stamp.
    g.strokeStyle = 'rgba(232,185,49,.9)';
    g.lineWidth = 1.5;
    g.setLineDash([2, 3]);
    g.beginPath();
    g.arc(SX, SY, 12, 0, 7);
    g.stroke();
    g.setLineDash([]);
    // The stamp: down fast, a squash at the bottom, back up.
    const t = s.slam,
      d = t < 0 ? 0 : t < 0.05 ? t / 0.05 : t < 0.12 ? 1 : Math.max(0, 1 - (t - 0.12) / 0.12);
    const bot = 66 + d * (SY + 8 - 66),
      squash = d >= 1 ? 1.12 : 1;
    g.save();
    g.translate(SX, bot);
    g.scale(squash, 1 / squash);
    g.fillStyle = '#8B5A2B';
    g.fillRect(-5, -32, 10, 18);
    g.beginPath();
    g.arc(0, -36, 9, 0, 7);
    g.fill();
    g.fillStyle = C.ink2;
    g.fillRect(-17, -15, 34, 12);
    g.fillStyle = C.red;
    g.fillRect(-15, -3, 30, 3);
    g.restore();
    if (d >= 1) {
      g.strokeStyle = 'rgba(19,29,56,.3)';
      g.lineWidth = 2;
      for (const sd of [-1, 1]) {
        g.beginPath();
        g.moveTo(SX + sd * 22, SY + 2);
        g.lineTo(SX + sd * 30, SY - 2);
        g.stroke();
      }
    }
    text(g, 'TAP TO STAMP THE EMPTY BOX', 12, 212, 8, C.ink);
    if (s.count > 0) {
      // 3, 2, 1 over the belt, each number popping in big and settling.
      const n = Math.ceil(s.count);
      const u = n - s.count; // 0 as the number appears, 1 as it ends
      g.fillStyle = 'rgba(238,241,247,.72)';
      g.fillRect(0, 0, W, H);
      g.save();
      g.translate(W / 2, 112);
      const k = 1.35 - Math.min(1, u * 4) * 0.35;
      g.scale(k, k);
      g.globalAlpha = u > 0.8 ? (1 - u) / 0.2 : 1;
      g.font = '700 64px "Barlow Semi Condensed", system-ui, sans-serif';
      g.fillStyle = C.ink;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(n), 0, 0);
      g.restore();
      text(g, 'GET READY', W / 2, 160, 9, C.muted, 'center');
    }
  },
};

export const stampSummary = (tier: RarityTier, wobbled?: boolean) => atTier(tier, () => `Stamp ${Li(6, 7, 8) + (wobbling() ? 2 : 0)} passports in the empty box. Not the photo.`, wobbled);

export function StampGame(props: MiniGameProps) {
  return <CanvasGame def={def} {...props} />;
}
