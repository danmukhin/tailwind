import type { RarityTier } from '@tw/shared';
import gsap from 'gsap';
import { useEffect, useRef } from 'react';
import { INK, JADE, SKY_100 } from '../lib/format.ts';
import { gameLoop, gameSfx } from '../lib/gameSound.ts';
import type { MiniGameProps } from './index.ts';
import { gamePace, wobbleRules } from '../lib/gamePace.ts';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Glide slope, by rarity. tol: how far off each needle still counts (share of the instrument
 * width, either side), speed: how fast the needles wander, hold: seconds on target to lock,
 * gust: how far a gust shoves the diamond (0 = calm air), limit: seconds before the try runs out.
 */
export const GLIDE: Record<RarityTier, { tol: number; speed: number; hold: number; gust: number; limit: number }> = {
  common: { tol: 0.095, speed: 0.68, hold: 2.6, gust: 0.06, limit: 14 },
  uncommon: { tol: 0.09, speed: 0.74, hold: 2.8, gust: 0.09, limit: 14 },
  rare: { tol: 0.084, speed: 0.84, hold: 3.1, gust: 0.12, limit: 15 },
  epic: { tol: 0.079, speed: 0.94, hold: 3.4, gust: 0.15, limit: 15 },
  legendary: { tol: 0.074, speed: 1.05, hold: 3.7, gust: 0.18, limit: 16 },
};
/** Wobbled (Record perk): two rarities harder (lib/gamePace.ts), plus gusts half as strong again. */
export const glideRules = (tier: RarityTier, wobbled?: boolean) => wobbleRules(GLIDE, tier, wobbled, (r) => ({ gust: r.gust * 1.5 }));

export function glideSummary(tier: RarityTier, wobbled?: boolean): string {
  const p = glideRules(tier, wobbled);
  return `Hold it for ${p.hold} s.${p.gust ? ' Gusts on.' : ''}`;
}

/** The instrument face: positions 0..1 map onto this part of the 100-unit SVG. */
const PAD = 8;
const SPAN = 84;
const at = (u: number) => PAD + u * SPAN;
/** Arrow keys move the diamond this many instrument widths per second. */
const KEY_SPEED = 0.7;
/** How quickly a gust's shove dies away (seconds). */
const GUST_TAU = 0.22;
const DOTS = [0.1, 0.3, 0.7, 0.9];
/**
 * Wind you can see (the user, 2026-12-14: "add a wind effect to the glidesope so its more clear"):
 * streaks sweep across the instrument the way the gust blows, starting this long before it shoves the
 * diamond (like Crosswind landing's windsock), and an arrow by "Gust" shows which way it pushes.
 */
const LEAD = 0.4;
/** How long the streaks blow, from the first sign to the last streak leaving. */
const WIND_S = LEAD + 0.75;
/** Streak lanes across the wind (instrument units from the middle) and how far behind each starts. */
const STREAKS = [
  { lane: -34, lag: 6, len: 13 },
  { lane: -22, lag: 30, len: 9 },
  { lane: -11, lag: 0, len: 15 },
  { lane: 0, lag: 22, len: 11 },
  { lane: 10, lag: 8, len: 14 },
  { lane: 21, lag: 34, len: 10 },
  { lane: 33, lag: 14, len: 12 },
];

type Dir = 'left' | 'right' | 'up' | 'down';
const KEYS: Record<string, Dir> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };

/**
 * Glide slope. Two needles wander over an ILS-style instrument: the localizer (vertical, moves
 * left and right) and the glide slope (horizontal, moves up and down). Keep the diamond where
 * they cross and the lock meter fills; drift off and it drains. A miss: the meter drains to empty
 * after you'd got going, or time runs out. From rare up, gusts shove the diamond now and then.
 */
export function GlideGame({ tier, wobbled, onMiss, onWin }: MiniGameProps) {
  const p = glideRules(tier, wobbled);
  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const locRef = useRef<SVGLineElement>(null);
  const gsRef = useRef<SVGLineElement>(null);
  const boxRef = useRef<SVGRectElement>(null);
  const diamondRef = useRef<SVGPolygonElement>(null);
  const gustRef = useRef<SVGGElement>(null);
  const gustArrowRef = useRef<SVGPathElement>(null);
  const streakRefs = useRef<(SVGLineElement | null)[]>([]);
  const meterRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({
    x: 0.5,
    y: 0.5,
    vx: 0,
    vy: 0,
    keys: { left: false, right: false, up: false, down: false } as Record<Dir, boolean>,
    /** While dragging: the diamond's offset from the pointer, so it doesn't jump under the finger. */
    drag: null as null | { dx: number; dy: number },
    t: 0,
    phase: [0, 1, 2, 3].map(() => Math.random() * Math.PI * 2),
    meter: 0,
    armed: false,
    elapsed: 0,
    nextGust: 3,
    gustShow: 0,
    /** The coming (or current) gust's direction, radians; and seconds since its streaks began (-1: none). */
    gustAngle: 0,
    windT: -1,
    done: false,
    /** Quarter marks of the lock meter already chimed (0..3). */
    chimes: 0,
  });
  const cb = useRef({ onMiss, onWin });
  cb.current = { onMiss, onWin };

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const slow = reduce ? 0.8 : 1;
    const shake = () => {
      if (!reduce) gsap.fromTo(rootRef.current, { x: 0 }, { keyframes: { x: [-7, 6, -4, 2, 0] }, duration: 0.3, ease: 'none' });
    };
    // The engines on approach: a low hum that spools up as the lock builds.
    const engine = gameLoop('engine', 0.5);
    const miss = () => {
      const g = stateRef.current;
      g.armed = false;
      shake();
      cb.current.onMiss();
    };
    const tick = (_time: number, deltaMs: number) => {
      const g = stateRef.current;
      if (g.done) return;
      const dt = Math.min(0.05, deltaMs / 1000) * gamePace();
      g.t += dt * slow;
      g.elapsed += dt;

      // Keys move the diamond; dragging sets it in the pointer handlers.
      const kx = (g.keys.right ? 1 : 0) - (g.keys.left ? 1 : 0);
      const ky = (g.keys.down ? 1 : 0) - (g.keys.up ? 1 : 0);
      g.x = clamp(g.x + kx * KEY_SPEED * dt, 0, 1);
      g.y = clamp(g.y + ky * KEY_SPEED * dt, 0, 1);

      // Gusts: a quick shove in a random direction that dies away.
      if (p.gust) {
        g.nextGust -= dt;
        // The wind shows first: pick the direction and start the streaks a moment before the shove.
        if (g.nextGust <= LEAD && g.windT < 0) {
          g.gustAngle = Math.random() * Math.PI * 2;
          g.windT = 0;
        }
        if (g.windT >= 0) {
          g.windT += dt;
          if (g.windT > WIND_S) g.windT = -1;
        }
        if (g.nextGust <= 0) {
          g.nextGust = 3 + Math.random() * 2;
          const a = g.gustAngle;
          g.vx = (Math.cos(a) * p.gust * slow) / GUST_TAU;
          g.vy = (Math.sin(a) * p.gust * slow) / GUST_TAU;
          g.gustShow = 0.9;
          gameSfx.whoosh(0.35, 0.14);
        }
        const nx = clamp(g.x + g.vx * dt, 0, 1);
        const ny = clamp(g.y + g.vy * dt, 0, 1);
        if (g.drag) {
          g.drag.dx += nx - g.x;
          g.drag.dy += ny - g.y;
        }
        g.x = nx;
        g.y = ny;
        const decay = Math.exp(-dt / GUST_TAU);
        g.vx *= decay;
        g.vy *= decay;
        g.gustShow = Math.max(0, g.gustShow - dt);
      }

      // Two sines per needle: smooth, alive, never random jitter.
      const [a = 0, b = 0, c = 0, d = 0] = g.phase;
      const s = p.speed;
      const loc = 0.5 + 0.27 * Math.sin(g.t * s + a) + 0.08 * Math.sin(g.t * s * 2.1 + b);
      const gs = 0.5 + 0.27 * Math.sin(g.t * s * 0.83 + c) + 0.08 * Math.sin(g.t * s * 1.9 + d);
      const on = Math.abs(g.x - loc) <= p.tol && Math.abs(g.y - gs) <= p.tol;

      // Drifting off drains the meter a little slower than holding fills it.
      g.meter = clamp(g.meter + (on ? dt / p.hold : -dt / (p.hold * 1.25)), 0, 1);
      if (g.meter >= 0.3) g.armed = true;
      // A rising note as the lock passes a quarter, half and three quarters. Drifting back well
      // below a mark lets it chime again, so hovering on the edge doesn't chatter.
      if (g.chimes < 3 && g.meter >= (g.chimes + 1) * 0.25) {
        g.chimes += 1;
        gameSfx.hit(g.chimes * 2);
      } else if (g.chimes > 0 && g.meter < g.chimes * 0.25 - 0.12) g.chimes -= 1;
      engine.set(g.meter * 0.7);
      if (g.armed && g.meter === 0) miss();
      if (g.elapsed >= p.limit) {
        g.elapsed = 0;
        g.meter = 0;
        miss();
      }
      if (g.meter >= 1) {
        g.done = true;
        engine.stop();
        gsap.fromTo(meterRef.current, { opacity: 0.4 }, { opacity: 1, duration: 0.12, yoyo: true, repeat: 3 });
        cb.current.onWin();
      }

      // Draw.
      locRef.current?.setAttribute('x1', String(at(loc)));
      locRef.current?.setAttribute('x2', String(at(loc)));
      gsRef.current?.setAttribute('y1', String(at(gs)));
      gsRef.current?.setAttribute('y2', String(at(gs)));
      if (boxRef.current) {
        boxRef.current.setAttribute('x', String(at(loc - p.tol)));
        boxRef.current.setAttribute('y', String(at(gs - p.tol)));
        boxRef.current.setAttribute('fill-opacity', on ? '0.18' : '0');
      }
      if (diamondRef.current) {
        diamondRef.current.setAttribute('transform', `translate(${at(g.x)} ${at(g.y)})`);
        diamondRef.current.setAttribute('fill', on ? JADE : INK);
      }
      gustRef.current?.setAttribute('opacity', g.gustShow > 0 ? '1' : '0');
      gustArrowRef.current?.setAttribute('transform', `rotate(${((g.gustAngle * 180) / Math.PI).toFixed(1)})`);
      // Streaks fly across along the gust, faded in at the start and out at the end.
      const ux = Math.cos(g.gustAngle);
      const uy = Math.sin(g.gustAngle);
      const env = g.windT < 0 || reduce ? 0 : Math.min(1, g.windT / 0.15, (WIND_S - g.windT) / 0.3);
      STREAKS.forEach((k, i) => {
        const el = streakRefs.current[i];
        if (!el) return;
        if (env <= 0) {
          el.setAttribute('opacity', '0');
          return;
        }
        // Distance along the wind: from well upstream of the middle to well past it.
        const d = -70 - k.lag + g.windT * 150;
        const hx = 50 + ux * d - uy * k.lane;
        const hy = 50 + uy * d + ux * k.lane;
        el.setAttribute('x1', hx.toFixed(2));
        el.setAttribute('y1', hy.toFixed(2));
        el.setAttribute('x2', (hx - ux * k.len).toFixed(2));
        el.setAttribute('y2', (hy - uy * k.len).toFixed(2));
        el.setAttribute('opacity', (env * 0.55).toFixed(2));
      });
      if (meterRef.current) meterRef.current.style.transform = `scaleX(${g.meter})`;
      if (timeRef.current) timeRef.current.style.transform = `scaleX(${1 - g.elapsed / p.limit})`;
    };
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      engine.stop();
    };
  }, [p]);

  // Keyboard: hold the arrow keys (two at once for diagonals).
  useEffect(() => {
    const set = (e: KeyboardEvent, on: boolean) => {
      const dir = KEYS[e.key];
      if (!dir) return;
      if (on) e.preventDefault();
      stateRef.current.keys[dir] = on;
    };
    const down = (e: KeyboardEvent) => set(e, true);
    const up = (e: KeyboardEvent) => set(e, false);
    const blur = () => {
      const k = stateRef.current.keys;
      k.left = k.right = k.up = k.down = false;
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

  /** Pointer position in instrument units (0..1). */
  const toUnits = (clientX: number, clientY: number) => {
    const m = svgRef.current?.getScreenCTM();
    if (!m) return null;
    const pt = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    return { u: (pt.x - PAD) / SPAN, v: (pt.y - PAD) / SPAN };
  };

  return (
    <div ref={rootRef} className="flex size-full flex-col p-4">
      <div
        role="group"
        tabIndex={0}
        aria-label="Glide slope instrument. Use the arrow keys to move the diamond."
        className="relative min-h-0 flex-1 cursor-move touch-none select-none rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
        onPointerDown={(e) => {
          const q = toUnits(e.clientX, e.clientY);
          if (!q) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const g = stateRef.current;
          g.drag = { dx: g.x - q.u, dy: g.y - q.v };
        }}
        onPointerMove={(e) => {
          const g = stateRef.current;
          if (!g.drag || g.done) return;
          const q = toUnits(e.clientX, e.clientY);
          if (!q) return;
          g.x = clamp(q.u + g.drag.dx, 0, 1);
          g.y = clamp(q.v + g.drag.dy, 0, 1);
        }}
        onPointerUp={() => (stateRef.current.drag = null)}
        onPointerCancel={() => (stateRef.current.drag = null)}
      >
        <svg ref={svgRef} viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden>
          <rect x="0" y="0" width="100" height="100" rx="3" fill={SKY_100} />
          <rect x={PAD} y={PAD} width={SPAN} height={SPAN} fill="none" stroke={INK} strokeOpacity="0.2" strokeWidth="0.5" />
          {/* Centre lines and scale dots, like an ILS indicator. */}
          <line x1={PAD} y1="50" x2={PAD + SPAN} y2="50" stroke={INK} strokeOpacity="0.15" strokeWidth="0.5" />
          <line x1="50" y1={PAD} x2="50" y2={PAD + SPAN} stroke={INK} strokeOpacity="0.15" strokeWidth="0.5" />
          {DOTS.map((u) => (
            <g key={u} fill="none" stroke={INK} strokeOpacity="0.4" strokeWidth="0.5">
              <circle cx={at(u)} cy="50" r="1.4" />
              <circle cx="50" cy={at(u)} r="1.4" />
            </g>
          ))}
          {/* The wind: streaks clipped to the instrument, under the needles. */}
          <clipPath id="glide-face">
            <rect x={PAD} y={PAD} width={SPAN} height={SPAN} />
          </clipPath>
          <g clipPath="url(#glide-face)" stroke={INK} strokeWidth="0.8" strokeLinecap="round">
            {STREAKS.map((k, i) => (
              <line
                key={k.lane}
                ref={(el) => {
                  streakRefs.current[i] = el;
                }}
                opacity="0"
              />
            ))}
          </g>
          <rect ref={boxRef} width={p.tol * 2 * SPAN} height={p.tol * 2 * SPAN} fill={JADE} fillOpacity="0" stroke={JADE} strokeWidth="0.7" />
          <line ref={locRef} y1={PAD} y2={PAD + SPAN} stroke={INK} strokeWidth="1.1" />
          <line ref={gsRef} x1={PAD} x2={PAD + SPAN} stroke={INK} strokeWidth="1.1" />
          <polygon ref={diamondRef} points="0,-4.2 4.2,0 0,4.2 -4.2,0" fill={INK} stroke="#FFFFFF" strokeWidth="0.6" />
          <g ref={gustRef} opacity="0">
            <text x={PAD + 2} y={PAD + 6} fontSize="5" fontWeight="600" fill={INK}>
              Gust
            </text>
            {/* Which way it's pushing. */}
            <g transform={`translate(${PAD + 18} ${PAD + 4.3})`}>
              <path ref={gustArrowRef} d="M-3.2 0H3.2M1 -2.2L3.4 0L1 2.2" fill="none" stroke={INK} strokeWidth="0.9" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          </g>
        </svg>
      </div>

      <div className="mt-3">
        <p className="text-xs font-medium text-ink-muted">Lock</p>
        <div className="mt-1 h-2.5 overflow-hidden rounded-sm bg-cloud-200">
          <div ref={meterRef} className="h-full origin-left bg-jade-dark" style={{ transform: 'scaleX(0)' }} />
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-sm bg-cloud-200" title="Time left">
          <div ref={timeRef} className="h-full origin-left bg-ink/40" />
        </div>
      </div>
    </div>
  );
}
