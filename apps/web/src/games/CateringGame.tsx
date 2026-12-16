import type { RarityTier } from '@tw/shared';
import type { MiniGameProps } from './index.ts';
import { CanvasGame } from './canvas/CanvasGame.tsx';
import { atTier, C, clamp, H, L, Li, rnd, sfx, text, W, type CanvasGameDef, wobbling } from './canvas/kit.ts';

/**
 * Catering lift (2026-12-14, from the user's picks, redrawn so it's clear the box goes to the door):
 * hold to raise the catering truck's box and let go when its gold floor is level with the open door's
 * gold floor (the door turns green). Too high bumps the door, too low and the cart can't roll in:
 * both misses. The plane bobs as it's loaded. Rarer: the lift is faster, the plane bobs more and
 * quicker, you have to be closer to level, and legendary needs one more delivery.
 */
interface Lift {
  t: number;
  lift: number;
  done: number;
  need: number;
  phase: 'ready' | 'deliver' | 'lower' | 'drop' | 'over';
  pt: number;
  sill: number;
  armed: boolean;
  jolt: number;
  flash: number;
  bad: number;
}

const BASE = 124;
const GY = 186;
const speed = () => L(62, 74, 86);
const tol = () => L(5, 4.5, 4);
/** The plane bobbing: two uneven waves, quicker when rarer, plus a jolt when you bump it. */
function bob(s: Lift) {
  const A = L(3.5, 5, 6.5);
  return A * Math.sin(s.t * L(2.2, 2.6, 3)) + 0.5 * A * Math.sin(s.t * 3.7 + 1) + s.jolt * Math.sin(s.t * 40) * 3;
}
const sillY = (s: Lift) => s.sill + bob(s);
/** The box's floor (it's 34 tall; its top starts at BASE). */
const floor = (s: Lift) => BASE - s.lift + 34;

const def: CanvasGameDef<Lift> = {
  label: "Catering lift. Hold to raise the truck's box and let go when it is level with the plane's door.",
  init: () => ({ t: 0, lift: 0, done: 0, need: Li(4, 4, 5) + (wobbling() ? 1 : 0), phase: 'ready', pt: 0, sill: rnd(70, 92), armed: false, jolt: 0, flash: 0, bad: 0 }),
  step(s, dt, api) {
    s.t += dt;
    s.jolt = Math.max(0, s.jolt - dt * 3);
    s.flash = Math.max(0, s.flash - dt * 3);
    s.bad = Math.max(0, s.bad - dt * 2.5);
    if (s.phase === 'ready') {
      if (api.held && s.armed) {
        s.lift += speed() * dt;
        if (Math.floor(s.t * 14) !== Math.floor((s.t - dt) * 14)) sfx.beep(180 + s.lift * 3, 0.03, 0.012);
        if (floor(s) < sillY(s) - tol()) {
          s.armed = false;
          s.phase = 'drop';
          s.jolt = 1;
          s.bad = 1;
          sfx.thud(0.4);
          api.miss('Hit the door!');
        }
      }
    } else if (s.phase === 'deliver') {
      s.pt += dt;
      if (s.pt > 0.85) {
        if (s.done >= s.need) {
          s.phase = 'over';
          api.win();
        } else s.phase = 'lower';
      }
    } else if (s.phase === 'lower' || s.phase === 'drop') {
      s.lift -= (s.phase === 'drop' ? 240 : 130) * dt;
      if (s.lift <= 0) {
        s.lift = 0;
        if (s.phase === 'drop') sfx.thud(0.2);
        else s.sill = rnd(70, 92);
        s.phase = 'ready';
      }
    }
  },
  down(s) {
    if (s.phase === 'ready') s.armed = true;
  },
  up(s, _x, _y, api) {
    if (!s.armed || s.phase !== 'ready') return;
    s.armed = false;
    if (s.lift < 4) return;
    const err = floor(s) - sillY(s),
      t = tol();
    if (Math.abs(err) <= t) {
      s.done++;
      s.phase = 'deliver';
      s.pt = 0;
      s.flash = 1;
      api.note(Math.abs(err) <= t * 0.4 ? 'Spot on!' : 'Delivered');
      sfx.hit(s.done);
    } else {
      s.phase = 'drop';
      s.bad = 1;
      api.miss('Too low');
    }
  },
  keyAt: { x: 160, y: 110 },
  status: (s) => `Delivered ${s.done} / ${s.need}`,
  progress: (s) => s.done / s.need,
  draw(g, s) {
    const sy = sillY(s),
      fl = floor(s),
      top = fl - 34,
      t = tol();
    g.fillStyle = C.sky;
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#C9D2E3';
    g.fillRect(0, GY, W, H - GY);
    g.fillStyle = '#fff';
    for (let x = 6; x < W; x += 28) g.fillRect(x, GY + 6, 14, 2);
    // The plane: a slice of fuselage with its gear leg and the door.
    g.fillStyle = C.ink;
    g.fillRect(296, sy + 20, 4, GY - 9 - sy - 20);
    g.beginPath();
    g.arc(298, GY - 8, 8, 0, 7);
    g.fill();
    g.fillStyle = '#F4F6FB';
    g.strokeStyle = C.ink;
    g.lineWidth = 2;
    g.beginPath();
    g.roundRect(188, sy - 52, 170, 76, 30);
    g.fill();
    g.stroke();
    g.fillStyle = C.jade;
    g.fillRect(189, sy + 4, 168, 4);
    g.fillStyle = C.ink2;
    for (let x = 246; x < W; x += 15) {
      g.beginPath();
      g.roundRect(x, sy - 34, 7, 10, 3);
      g.fill();
    }
    // The open door is the target: dark doorway, a crew member waiting, a pulsing frame and an arrow.
    const level = s.phase === 'ready' && Math.abs(fl - sy) <= t;
    const green = level || s.phase === 'deliver';
    g.fillStyle = '#3B4664';
    g.fillRect(200, sy - 42, 30, 42);
    g.fillStyle = '#C9D4EA';
    g.beginPath();
    g.arc(218, sy - 30, 4, 0, 7);
    g.fill();
    g.fillRect(214, sy - 26, 8, 16);
    g.fillRect(215, sy - 10, 2.5, 10);
    g.fillRect(218.5, sy - 10, 2.5, 10);
    g.fillStyle = '#E6EAF3';
    g.strokeStyle = C.ink;
    g.lineWidth = 1;
    g.fillRect(230, sy - 42, 9, 42);
    g.strokeRect(230.5, sy - 41.5, 8, 41); // the door, swung open
    const pulse = 0.55 + 0.45 * Math.sin(s.t * 6);
    g.strokeStyle = green ? C.jade : `rgba(224,164,16,${s.phase === 'ready' ? pulse : 0.35})`;
    g.lineWidth = 3;
    g.strokeRect(198.5, sy - 43.5, 33, 44);
    text(g, 'DOOR', 215, sy - 45.5, 7, C.ink, 'center');
    if (s.phase === 'ready') {
      const ax = 182 + Math.sin(s.t * 6) * 2;
      g.fillStyle = C.gold;
      g.beginPath();
      g.moveTo(ax, sy - 26);
      g.lineTo(ax + 9, sy - 20);
      g.lineTo(ax, sy - 14);
      g.fill();
    }
    // The doorway's floor (gold): green when the box's gold floor is level with it.
    g.fillStyle = green ? C.jade : C.gold;
    g.fillRect(196, sy - 1, 38, 4);
    // Truck: chassis, cab, wheels.
    g.fillStyle = C.ink2;
    g.fillRect(16, 160, 162, 12);
    g.fillStyle = '#fff';
    g.strokeStyle = C.ink;
    g.lineWidth = 2;
    g.beginPath();
    g.roundRect(16, 128, 40, 32, 4);
    g.fill();
    g.stroke();
    g.fillStyle = '#D6E6F7';
    g.fillRect(22, 134, 22, 12);
    for (const wx of [40, 152]) {
      g.fillStyle = C.ink;
      g.beginPath();
      g.arc(wx, 176, 9, 0, 7);
      g.fill();
      g.fillStyle = C.faint;
      g.beginPath();
      g.arc(wx, 176, 3, 0, 7);
      g.fill();
    }
    // Where the box has to go: a dotted outline right beside the door.
    if (s.phase === 'ready') {
      g.setLineDash([4, 4]);
      g.strokeStyle = level ? C.jade : 'rgba(224,164,16,.8)';
      g.lineWidth = 1.5;
      g.strokeRect(64.5, sy - 33.5, 111, 33);
      g.setLineDash([]);
    }
    // Scissor lift (two stages).
    const h = 160 - fl;
    g.strokeStyle = '#5D6886';
    g.lineWidth = 3;
    g.beginPath();
    for (let k = 0; k < 2; k++) {
      const y0 = 160 - (k * h) / 2,
        y1 = y0 - h / 2;
      g.moveTo(84, y0);
      g.lineTo(156, y1);
      g.moveTo(156, y0);
      g.lineTo(84, y1);
    }
    g.stroke();
    // The box: plain sides, open at the plane end with the cart inside.
    const red = Math.round(246 - s.bad * 120);
    g.fillStyle = s.bad > 0 ? `rgb(246,${red},${red})` : '#F6F6F6';
    g.strokeStyle = C.ink;
    g.lineWidth = 2;
    g.beginPath();
    g.rect(64, top, 112, 34);
    g.fill();
    g.stroke();
    g.fillStyle = '#3B4664';
    g.fillRect(148, top + 3, 26, 29);
    text(g, 'CATERING', 104, top + 20, 8, C.muted, 'center');
    // The box's floor and the little platform that bridges to the door: gold, like the door's floor.
    g.fillStyle = s.flash > 0 || level ? C.jade : C.gold;
    g.fillRect(64, fl - 2, 134, 4);
    if (s.flash > 0) {
      g.fillStyle = `rgba(15,122,104,${0.35 * s.flash})`;
      g.fillRect(60, fl - 8, 176, 12);
    }
    // The cart: inside the box, rolling across into the door on a delivery.
    if (s.phase === 'ready' || s.phase === 'deliver') {
      const u = s.phase === 'deliver' ? clamp(s.pt / 0.55, 0, 1) : 0,
        cx = 161 + u * 54;
      if (u < 1) {
        g.fillStyle = '#B9C2D6';
        g.fillRect(cx - 8, fl - 22, 16, 20);
        g.fillStyle = C.ink;
        g.fillRect(cx - 8, fl - 22, 16, 3);
        g.fillRect(cx - 6, fl - 12, 12, 1.5);
      }
    }
    text(g, 'HOLD TO RAISE · LET GO WHEN THE DOOR TURNS GREEN', 12, 210, 8, C.ink);
  },
};

export const cateringSummary = (tier: RarityTier, wobbled?: boolean) => atTier(tier, () => `Lift the catering box level with the door ${Li(4, 4, 5) + (wobbling() ? 1 : 0)} times.`, wobbled);

export function CateringGame(props: MiniGameProps) {
  return <CanvasGame def={def} {...props} />;
}
