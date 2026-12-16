import type { RarityTier } from '@tw/shared';
import gsap from 'gsap';
import { useEffect, useRef } from 'react';
import { DANGER, INK, INK_MUTED, PLANE_PATH, SKY_100, SKY_200 } from '../lib/format.ts';
import { gameLoop, gameSfx } from '../lib/gameSound.ts';
import { useReducedMotion } from '../lib/motion.ts';
import type { MiniGameProps } from './index.ts';
import { gamePace, wobbleRules } from '../lib/gamePace.ts';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Crosswind landing, by rarity. gust: strongest sideways push (runway half-widths per second;
 * full steering is STEER), every: seconds between wind changes, flip: chance a change swaps
 * the wind to the other side, seconds: length of the approach to touchdown.
 */
export const CROSSWIND: Record<RarityTier, { gust: number; every: number; flip: number; seconds: number }> = {
  common: { gust: 0.85, every: 1.3, flip: 0.5, seconds: 7.5 },
  uncommon: { gust: 0.92, every: 1.15, flip: 0.6, seconds: 8 },
  rare: { gust: 1, every: 1.05, flip: 0.7, seconds: 8.5 },
  epic: { gust: 1.07, every: 0.95, flip: 0.78, seconds: 9 },
  legendary: { gust: 1.13, every: 0.85, flip: 0.85, seconds: 9.5 },
};
/** Wobbled (Record perk): two rarities harder (lib/gamePace.ts), plus the wind changes a fifth more often. */
export const crosswindRules = (tier: RarityTier, wobbled?: boolean) => wobbleRules(CROSSWIND, tier, wobbled, (r) => ({ every: r.every * 0.8, flip: Math.min(0.95, r.flip) }));

/** Knots shown per unit of wind (display only). */
const KT = 30;

export function crosswindSummary(tier: RarityTier, wobbled?: boolean): string {
  const p = crosswindRules(tier, wobbled);
  return `Wind up to ${Math.round(p.gust * KT)} kt${p.flip ? ', switching sides' : ''}. ${p.seconds} s to touchdown.`;
}

/** Full steering, in runway half-widths per second. */
const STEER = 1.2;

// The view down the runway: a horizon, and ground distance d mapped to screen y by perspective.
const HORIZON = 16;
const BOTTOM = 100;
const HALF_W = 46; // runway half-width at the bottom edge
const yAt = (d: number) => HORIZON + (BOTTOM - HORIZON) / d;
const halfAt = (y: number) => (HALF_W * (y - HORIZON)) / (BOTTOM - HORIZON);
const PLANE_Y = 80;
const PLANE_D = (BOTTOM - HORIZON) / (PLANE_Y - HORIZON);
const PLANE_HALF = halfAt(PLANE_Y);
const FAR_D = 40;
const FAR_Y = yAt(FAR_D);
const FAR_HALF = halfAt(FAR_Y);
/** Ground distance from the touchdown marks to the plane at the start of the approach. */
const TD_RUN = 24;

/**
 * You can see the wind (the user, 2026-12-14: "a windsock by the runway and streaks of rain swing
 * the moment a gust starts, a beat before it shoves the plane, so you can react"). Each new gust
 * shows on the windsock and the rain this many seconds before its push reaches the plane. Shorter
 * than the quickest wind change (0.68 s), so one warning never overlaps the next.
 */
const LEAD = 0.4;
/** Wind that fills the windsock straight out and slants the rain the most. */
const FULL_WIND = 1.13;
/** The windsock's pole, beside the runway's right edge, well above the plane. */
const SOCK_X = 78;
const SOCK_TOP = 33;
const SOCK_FOOT = 44;
/** Rain streaks in the sky: length, falling speed (units per second), and their spread. */
const RAIN_LEN = 4;
const RAIN_FALL = 26;
const RAIN_SPAN = HORIZON - 1 + RAIN_LEN;
const RAIN = Array.from({ length: 9 }, (_, i) => ({ x: 5 + i * 11, u: (i * 0.618) % 1, speed: 0.85 + ((i * 7) % 5) * 0.06 }));

/** A strip across the runway between ground distances d1 and d2, from lateral a to b (-1..1). */
function strip(d1: number, d2: number, a: number, b: number): string {
  const y1 = yAt(d1);
  const y2 = yAt(d2);
  const h1 = halfAt(y1);
  const h2 = halfAt(y2);
  const f = (n: number) => n.toFixed(2);
  return `M${f(50 + a * h1)} ${f(y1)}L${f(50 + b * h1)} ${f(y1)}L${f(50 + b * h2)} ${f(y2)}L${f(50 + a * h2)} ${f(y2)}Z`;
}

/**
 * Crosswind landing. Looking down the runway from behind the plane: gusts push it sideways and
 * you steer back (arrow keys, or press and hold the left or right side of the panel; the further
 * from the middle, the harder it steers). Stay between the runway edges until touchdown. Drifting
 * past an edge is a miss and the approach starts again. Rarer planes get stronger, more frequent
 * gusts that switch sides. A windsock and the rain show each gust a beat before it arrives.
 */
export function CrosswindGame({ tier, wobbled, onMiss, onWin }: MiniGameProps) {
  const p = crosswindRules(tier, wobbled);
  const rootRef = useRef<HTMLDivElement>(null);
  const dashRef = useRef<SVGPathElement>(null);
  const zoneRef = useRef<SVGPathElement>(null);
  const planeRef = useRef<SVGGElement>(null);
  const planePathRef = useRef<SVGPathElement>(null);
  const windRef = useRef<SVGTextElement>(null);
  const meterRef = useRef<HTMLDivElement>(null);
  const sockRef = useRef<SVGPolygonElement>(null);
  const rainRef = useRef<SVGPathElement>(null);
  const reduced = useReducedMotion();
  const stateRef = useRef({
    x: 0,
    v: 0,
    wind: 0,
    windTarget: 0,
    /** The coming gust: shown on the windsock and rain now, pushing the plane LEAD seconds later. */
    cueTarget: 0,
    /** Seconds until cueTarget reaches the plane (0: nothing waiting). */
    applyIn: 0,
    /** What the windsock and rain show, easing quickly towards cueTarget. */
    cue: 0,
    rain: RAIN.map((r) => ({ ...r })),
    side: Math.random() < 0.5 ? -1 : 1,
    nextChange: 0,
    progress: 0,
    scroll: 0,
    t: 0,
    keys: { left: false, right: false },
    /** Steering from a held pointer, -1..1. */
    ptr: 0,
    windText: '',
    /** Near a runway edge (the plane shows red), so the warning beeps once per drift. */
    edge: false,
    done: false,
  });
  const cb = useRef({ onMiss, onWin });
  cb.current = { onMiss, onWin };

  useEffect(() => {
    const reduce = reduced;
    const slow = reduce ? 0.85 : 1;
    // Wind noise that swells with the gust.
    const windSound = gameLoop('hiss', 0.6);
    const shake = () => {
      if (!reduce) gsap.fromTo(rootRef.current, { x: 0 }, { keyframes: { x: [-7, 6, -4, 2, 0] }, duration: 0.3, ease: 'none' });
    };
    /** A fresh approach: centred, calm, with the first gust building up. */
    const restart = () => {
      const g = stateRef.current;
      g.x = 0;
      g.v = 0;
      g.wind = 0;
      g.side = Math.random() < 0.5 ? -1 : 1;
      // The windsock goes limp, then the first gust shows on it before it reaches the plane.
      g.windTarget = 0;
      g.cue = 0;
      g.cueTarget = g.side * p.gust * 0.6;
      g.applyIn = LEAD;
      g.nextChange = p.every;
      g.progress = 0;
      g.edge = false;
    };
    restart();

    const tick = (_time: number, deltaMs: number) => {
      const g = stateRef.current;
      if (g.done) return;
      const dt = Math.min(0.05, deltaMs / 1000) * gamePace();
      g.t += dt;

      // Wind: every so often pick a new strength, sometimes from the other side. The windsock and
      // rain show it straight away; the plane feels it LEAD seconds later, then eases into it.
      g.nextChange -= dt;
      if (g.nextChange <= 0) {
        g.nextChange = p.every * (0.8 + Math.random() * 0.4);
        if (Math.random() < p.flip) {
          g.side = -g.side;
          // The wind swings to the other side: a rush of air (with the windsock, so it warns too).
          gameSfx.whoosh(0.45, 0.12);
        }
        g.cueTarget = g.side * p.gust * (0.55 + Math.random() * 0.45);
        g.applyIn = LEAD;
      }
      if (g.applyIn > 0) {
        g.applyIn -= dt;
        if (g.applyIn <= 0) g.windTarget = g.cueTarget;
      }
      // The windsock swings round fast (reduced motion: it just points).
      g.cue = reduce ? g.cueTarget : g.cue + (g.cueTarget - g.cue) * Math.min(1, dt * 10);
      // Gusts build quickly (made harder 2026-12-11), but the strongest stays under full steering.
      g.wind += (g.windTarget - g.wind) * Math.min(1, dt * 4);
      const wind = (g.wind + 0.05 * Math.sin(g.t * 2.7)) * slow;
      windSound.set((Math.abs(wind) / p.gust) * 0.5);

      // Steering, with a little inertia so it feels like an aeroplane.
      const steer = clamp((g.keys.right ? 1 : 0) - (g.keys.left ? 1 : 0) + g.ptr, -1, 1);
      g.v += (wind + steer * STEER - g.v) * Math.min(1, dt / 0.3);
      g.x += g.v * dt;
      g.progress = Math.min(1, g.progress + dt / p.seconds);
      // The ground moves at the same speed the touchdown marks close in.
      g.scroll = (g.scroll + (dt * TD_RUN) / p.seconds) % 6;

      if (Math.abs(g.x) > 1) {
        shake();
        cb.current.onMiss();
        restart();
      } else if (g.progress >= 1) {
        g.done = true;
        windSound.stop();
        // Main gear on the runway.
        gameSfx.thud(0.9);
        gsap.fromTo(meterRef.current, { opacity: 0.4 }, { opacity: 1, duration: 0.12, yoyo: true, repeat: 3 });
        cb.current.onWin();
      }

      // Draw. Centre-line dashes scroll towards you; the touchdown marks close in as you land.
      let dashes = '';
      for (let d = 1 - g.scroll; d < FAR_D; d += 6) {
        if (d + 2.5 > 1) dashes += strip(Math.max(1, d), d + 2.5, -0.025, 0.025);
      }
      dashRef.current?.setAttribute('d', dashes);
      const tz = PLANE_D + (1 - g.progress) * TD_RUN;
      zoneRef.current?.setAttribute('d', strip(tz, tz + 1.6, -0.6, -0.3) + strip(tz, tz + 1.6, 0.3, 0.6));
      if (planeRef.current) {
        const crab = clamp(-g.wind * 18, -14, 14) + clamp(g.v * 8, -8, 8);
        planeRef.current.setAttribute('transform', `translate(${50 + g.x * PLANE_HALF} ${PLANE_Y}) rotate(${crab.toFixed(1)}) scale(0.8) translate(-12 -12)`);
      }
      const nearEdge = Math.abs(g.x) > 0.75;
      // A warning beep as the plane drifts close to an edge (once, until it's back inside).
      if (nearEdge && !g.edge && !g.done) gameSfx.beep(740, 0.07, 0.07);
      g.edge = nearEdge;
      planePathRef.current?.setAttribute('fill', nearEdge ? DANGER : INK);
      if (meterRef.current) meterRef.current.style.transform = `scaleX(${g.progress})`;

      // The windsock: hangs down when calm, swings towards the downwind side and fills out as the
      // coming gust gets stronger, with a little flutter.
      const cue = g.cue * slow;
      const s = clamp(Math.abs(cue) / FULL_WIND, 0, 1);
      if (sockRef.current) {
        const flutter = reduce ? 0 : Math.sin(g.t * 11) * 4 * s;
        const angle = 90 - (cue >= 0 ? 1 : -1) * (s * 80 + flutter);
        const len = 6.5 + 2.5 * s;
        const tail = 0.35 + 0.75 * s;
        sockRef.current.setAttribute('points', `0,-1.3 ${len.toFixed(2)},${(-tail).toFixed(2)} ${len.toFixed(2)},${tail.toFixed(2)} 0,1.3`);
        sockRef.current.setAttribute('transform', `translate(${SOCK_X} ${SOCK_TOP}) rotate(${angle.toFixed(1)})`);
      }
      // Rain in the sky, slanting with the coming gust (reduced motion: it slants but doesn't fall).
      const slant = (cue / FULL_WIND) * 0.9;
      let rain = '';
      for (const r of g.rain) {
        if (!reduce) {
          r.u = (r.u + (dt * RAIN_FALL * r.speed) / RAIN_SPAN) % 1;
          r.x = (((r.x + slant * RAIN_FALL * r.speed * dt) % 100) + 100) % 100;
        }
        // r.x is where the streak's lower end is; it falls from upwind.
        const b = r.u * RAIN_SPAN;
        const top = Math.max(0.5, b - RAIN_LEN);
        const bottom = Math.min(HORIZON - 1, b);
        if (bottom <= top) continue;
        rain += `M${(r.x + slant * (top - b)).toFixed(2)} ${top.toFixed(2)}L${(r.x + slant * (bottom - b)).toFixed(2)} ${bottom.toFixed(2)}`;
      }
      rainRef.current?.setAttribute('d', rain);
      const kt = Math.round(Math.abs(wind) * KT);
      const text = kt === 0 ? 'Wind calm' : `Wind ${kt} kt ${wind > 0 ? '→' : '←'}`;
      if (text !== g.windText && windRef.current) {
        g.windText = text;
        windRef.current.textContent = text;
      }
    };
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      windSound.stop();
    };
  }, [p, reduced]);

  // Keyboard: hold ← → to steer.
  useEffect(() => {
    const set = (e: KeyboardEvent, on: boolean) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (on) e.preventDefault();
      stateRef.current.keys[e.key === 'ArrowLeft' ? 'left' : 'right'] = on;
    };
    const down = (e: KeyboardEvent) => set(e, true);
    const up = (e: KeyboardEvent) => set(e, false);
    const blur = () => {
      stateRef.current.keys.left = false;
      stateRef.current.keys.right = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  /** Held pointer: left or right of the middle steers that way, harder the further out. */
  const steerFrom = (el: HTMLElement, clientX: number) => {
    const r = el.getBoundingClientRect();
    const off = (clientX - r.left) / r.width - 0.5;
    stateRef.current.ptr = Math.abs(off) < 0.04 ? 0 : clamp(off / 0.3, -1, 1);
  };

  return (
    <div ref={rootRef} className="flex size-full flex-col p-4">
      <div
        role="group"
        tabIndex={0}
        aria-label="Runway. Hold the left or right arrow key, or press the left or right side, to steer."
        className="relative min-h-0 flex-1 cursor-pointer touch-none select-none rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          steerFrom(e.currentTarget, e.clientX);
        }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && steerFrom(e.currentTarget, e.clientX)}
        onPointerUp={() => (stateRef.current.ptr = 0)}
        onPointerCancel={() => (stateRef.current.ptr = 0)}
      >
        <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden>
          <rect x="0" y="0" width="100" height="100" rx="3" fill={SKY_100} />
          {/* Rain in the sky, faint, slanting with the wind */}
          <path ref={rainRef} fill="none" stroke={INK} strokeOpacity="0.22" strokeWidth="0.3" strokeLinecap="round" />
          <line x1="0" y1={HORIZON} x2="100" y2={HORIZON} stroke={INK} strokeOpacity="0.2" strokeWidth="0.5" />
          <polygon
            points={`${50 - HALF_W},${BOTTOM} ${50 + HALF_W},${BOTTOM} ${50 + FAR_HALF},${FAR_Y} ${50 - FAR_HALF},${FAR_Y}`}
            fill={SKY_200}
            stroke={INK}
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          <path ref={dashRef} fill={INK} fillOpacity="0.7" />
          <path ref={zoneRef} fill={INK} fillOpacity="0.45" />
          {/* The windsock beside the runway: pole, and the sock pointing downwind */}
          <line x1={SOCK_X} y1={SOCK_FOOT} x2={SOCK_X} y2={SOCK_TOP - 0.6} stroke={INK} strokeOpacity="0.4" strokeWidth="0.45" strokeLinecap="round" />
          <polygon ref={sockRef} points="0,-1.3 6.5,-0.35 6.5,0.35 0,1.3" transform={`translate(${SOCK_X} ${SOCK_TOP}) rotate(90)`} fill={INK} fillOpacity="0.3" />
          {/* The wind, in the sky's top-left corner (inside the drawing, so it stays on the panel) */}
          <text ref={windRef} x="3" y="8" fontSize="4.2" fill={INK_MUTED} style={{ fontFamily: "'Departure Mono', monospace", fontVariantNumeric: 'tabular-nums' }} />
          <g ref={planeRef}>
            <path ref={planePathRef} d={PLANE_PATH} fill={INK} fillRule="nonzero" />
          </g>
        </svg>
      </div>

      <div className="mt-3">
        <p className="text-xs font-medium text-ink-muted">Touchdown</p>
        <div className="mt-1 h-2.5 overflow-hidden rounded-sm bg-cloud-200">
          <div ref={meterRef} className="h-full origin-left bg-jade-dark" style={{ transform: 'scaleX(0)' }} />
        </div>
      </div>
    </div>
  );
}
