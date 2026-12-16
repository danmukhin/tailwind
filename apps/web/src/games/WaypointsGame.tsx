import { CloudLightning } from 'lucide-react';
import gsap from 'gsap';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DANGER, INK, planePath } from '../lib/format.ts';
import { gameSfx } from '../lib/gameSound.ts';
import { useReducedMotion } from '../lib/motion.ts';
import { waypointsRules, type MiniGameProps } from './index.ts';
import { gamePace } from '../lib/gamePace.ts';

interface Pt {
  x: number;
  y: number;
}
interface Storm extends Pt {
  r: number;
}
interface Waypoint extends Pt {
  vx: number;
  vy: number;
}

/** Storm cells (radius as a share of the chart), kept apart and off the edges. */
function makeStorms(n: number): Storm[] {
  const out: Storm[] = [];
  for (let tries = 0; out.length < n && tries < 400; tries++) {
    const s = { x: 0.2 + Math.random() * 0.6, y: 0.2 + Math.random() * 0.6, r: 0.09 + Math.random() * 0.03 };
    if (out.every((o) => Math.hypot(o.x - s.x, o.y - s.y) > o.r + s.r + 0.12)) out.push(s);
  }
  return out;
}

/** The next waypoint: well away from the last one (so you have to move) and clear of the storms. */
function place(from: Pt | null, storms: Storm[], move: number): Waypoint {
  let best: Pt = { x: 0.5, y: 0.5 };
  for (let tries = 0; tries < 300; tries++) {
    const q = { x: 0.1 + Math.random() * 0.8, y: 0.1 + Math.random() * 0.8 };
    if (from && Math.hypot(q.x - from.x, q.y - from.y) < 0.32) continue;
    if (storms.some((s) => Math.hypot(q.x - s.x, q.y - s.y) < s.r + 0.09)) continue;
    best = q;
    break;
  }
  const a = Math.random() * Math.PI * 2;
  return { ...best, vx: Math.cos(a) * move, vy: Math.sin(a) * move };
}

/**
 * The route draws as you go (the user, 2026-12-14: "Your route draws as you go"): a little plane
 * flies from the last waypoint to the one you just tapped, this many seconds, leaving the dashed
 * line behind it. It sits under the storms and the waypoint and never takes a tap.
 */
const LEG_S = 0.35;

/**
 * Waypoints (reworked 2026-12-13, the user: "waypoints is too easy give it something else"). One
 * waypoint at a time, with a ring closing in on it: tap it before the ring closes and the next one
 * pops up somewhere else. A ring that closes is a miss (the waypoint jumps somewhere new; you keep
 * the ones you've flown). From uncommon, storm cells sit on the chart and tapping one is a miss;
 * from rare, the waypoints slide around while their ring closes.
 */
export function WaypointsGame({ tier, wobbled, plane, onMiss, onWin }: MiniGameProps) {
  const p = waypointsRules(tier, wobbled);
  const reduced = useReducedMotion();
  const [storms] = useState(() => makeStorms(p.storms));
  const [flown, setFlown] = useState(0);
  const [route, setRoute] = useState<Pt[]>([]);
  /** Bumped for each new waypoint, so its button remounts and pops in. */
  const [wpKey, setWpKey] = useState(0);
  const wp = useRef<Waypoint>(place(null, storms, p.move));
  const state = useRef({ age: 0, flown: 0, done: false, stormT: 99 });
  const rootRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const legLineRef = useRef<SVGLineElement>(null);
  const legPlaneRef = useRef<HTMLDivElement>(null);
  /** The newest leg: where from and to, its heading on screen, and seconds into the flight. */
  const leg = useRef({ from: { x: 0, y: 0 }, to: { x: 0, y: 0 }, heading: 0, t: 99 });
  const cb = useRef({ onMiss, onWin });
  cb.current = { onMiss, onWin };
  const slow = reduced ? 1.3 : 1;

  const shake = (el: Element | null) => el && gsap.fromTo(el, { x: 0 }, { keyframes: { x: [-6, 5, -3, 2, 0] }, duration: 0.28, ease: 'none' });

  const next = (from: Pt | null) => {
    wp.current = place(from, storms, p.move);
    state.current.age = 0;
    setWpKey((k) => k + 1);
  };

  // A new leg starts as the route grows (before paint, so the old leg never blinks out).
  useLayoutEffect(() => {
    const a = route[route.length - 2];
    const b = route[route.length - 1];
    const line = legLineRef.current;
    if (!a || !b || !line) return;
    const L = leg.current;
    L.from = a;
    L.to = b;
    const box = chartRef.current;
    const w = box?.clientWidth || 1;
    const h = box?.clientHeight || 1;
    L.heading = (Math.atan2((b.y - a.y) * h, (b.x - a.x) * w) * 180) / Math.PI + 90;
    line.setAttribute('x1', String(a.x * 100));
    line.setAttribute('y1', String(a.y * 100));
    // With reduced motion the line just appears.
    L.t = reduced ? LEG_S : 0;
    line.setAttribute('x2', String((reduced ? b.x : a.x) * 100));
    line.setAttribute('y2', String((reduced ? b.y : a.y) * 100));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route]);

  useEffect(() => {
    const tick = (_time: number, deltaMs: number) => {
      const g = state.current;
      const dt = Math.min(0.05, deltaMs / 1000) * gamePace();
      // The little plane flies the newest leg (even after the last waypoint), easing in at the end.
      const L = leg.current;
      if (L.t < LEG_S) {
        L.t += dt;
        const u = Math.min(1, L.t / LEG_S);
        const e = 1 - (1 - u) * (1 - u);
        const x = L.from.x + (L.to.x - L.from.x) * e;
        const y = L.from.y + (L.to.y - L.from.y) * e;
        legLineRef.current?.setAttribute('x2', String(x * 100));
        legLineRef.current?.setAttribute('y2', String(y * 100));
        const pl = legPlaneRef.current;
        if (pl) {
          pl.style.display = u < 1 ? '' : 'none';
          pl.style.left = `${x * 100}%`;
          pl.style.top = `${y * 100}%`;
          pl.style.transform = `translate(-50%, -50%) rotate(${L.heading.toFixed(1)}deg)`;
        }
      }
      if (g.done) return;
      g.age += dt;
      g.stormT += dt;
      // Moving waypoints bounce off the chart's edges.
      const w = wp.current;
      if (p.move) {
        w.x += w.vx * dt * (reduced ? 0.6 : 1);
        w.y += w.vy * dt * (reduced ? 0.6 : 1);
        if (w.x < 0.08 || w.x > 0.92) w.vx *= -1;
        if (w.y < 0.08 || w.y > 0.92) w.vy *= -1;
        w.x = Math.min(0.92, Math.max(0.08, w.x));
        w.y = Math.min(0.92, Math.max(0.08, w.y));
      }
      for (const el of [btnRef.current, ringRef.current]) {
        if (!el) continue;
        el.style.left = `${w.x * 100}%`;
        el.style.top = `${w.y * 100}%`;
      }
      // The ring closes from three times the waypoint's size down to it.
      const t = Math.min(1, g.age / (p.ring * slow));
      if (ringRef.current) {
        ringRef.current.style.transform = `translate(-50%, -50%) scale(${(1 + 2 * (1 - t)).toFixed(3)})`;
        ringRef.current.style.borderColor = t > 0.75 ? DANGER : '';
      }
      if (t >= 1) {
        shake(rootRef.current);
        cb.current.onMiss();
        next(w);
      }
    };
    gsap.ticker.add(tick);
    return () => gsap.ticker.remove(tick);
    // next only reads refs, storms and p.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, reduced, slow]);

  const hit = () => {
    const g = state.current;
    if (g.done) return;
    const at = { x: wp.current.x, y: wp.current.y };
    g.flown += 1;
    setFlown(g.flown);
    setRoute((r) => [...r, at]);
    if (g.flown >= p.count) {
      g.done = true;
      cb.current.onWin();
      return;
    }
    // Each waypoint a note higher; the host plays the win sound for the last one.
    gameSfx.hit(g.flown - 1);
    next(at);
  };

  const hitStorm = (el: HTMLElement) => {
    const g = state.current;
    if (g.done || g.stormT < 0.5) return;
    g.stormT = 0;
    shake(el);
    cb.current.onMiss();
  };

  return (
    <div ref={rootRef} className="flex size-full flex-col p-4">
      <div
        ref={chartRef}
        className="relative min-h-0 flex-1 touch-none select-none overflow-hidden rounded-md bg-cloud-100"
        style={{ backgroundImage: 'linear-gradient(#DCE3F5 1px, transparent 1px), linear-gradient(90deg, #DCE3F5 1px, transparent 1px)', backgroundSize: '12.5% 12.5%' }}
      >
        {/* The route flown so far */}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full" aria-hidden>
          {/* Every leg but the newest; the newest is drawn by the game loop as the plane flies it. */}
          <polyline points={route.slice(0, -1).map((q) => `${q.x * 100},${q.y * 100}`).join(' ')} fill="none" stroke="#1E2A4A" strokeWidth="0.8" strokeDasharray="2 1.5" vectorEffect="non-scaling-stroke" />
          <line ref={legLineRef} stroke="#1E2A4A" strokeWidth="0.8" strokeDasharray="2 1.5" vectorEffect="non-scaling-stroke" />
          {route.map((q, i) => (
            <circle key={i} cx={q.x * 100} cy={q.y * 100} r="1" fill="#1E2A4A" vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        {/* The little plane flying the newest leg, faint and under everything you tap */}
        <div ref={legPlaneRef} aria-hidden className="pointer-events-none absolute size-5 opacity-50" style={{ display: 'none' }}>
          <svg viewBox="0 0 24 24" className="size-full">
            <path d={planePath(plane?.typeCode)} fill={INK} />
          </svg>
        </div>

        {/* Storm cells: tapping one is a miss */}
        {storms.map((s, i) => (
          <button
            key={i}
            type="button"
            aria-label="Storm cell. Don't tap it."
            onPointerDown={(e) => {
              e.preventDefault();
              hitStorm(e.currentTarget);
            }}
            className="absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full"
            style={{
              left: `${s.x * 100}%`,
              top: `${s.y * 100}%`,
              width: `${s.r * 200}%`,
              aspectRatio: '1',
              background: `repeating-linear-gradient(135deg, ${DANGER}26 0 4px, ${DANGER}0D 4px 8px)`,
              boxShadow: `inset 0 0 0 1.5px ${DANGER}80`,
            }}
          >
            <CloudLightning className="size-5" style={{ color: DANGER }} strokeWidth={2} aria-hidden />
          </button>
        ))}

        {/* The waypoint and its closing ring */}
        <div
          ref={ringRef}
          aria-hidden
          className="pointer-events-none absolute size-11 rounded-full border-2 border-jade"
          style={{ left: `${wp.current.x * 100}%`, top: `${wp.current.y * 100}%`, transform: 'translate(-50%, -50%) scale(3)' }}
        />
        <button
          key={wpKey}
          ref={btnRef}
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            hit();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              hit();
            }
          }}
          aria-label={`Waypoint ${flown + 1} of ${p.count}`}
          className="tabular absolute flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white font-display text-lg font-semibold text-ink ring-2 ring-inset ring-ink focus-visible:outline-none focus-visible:ring-4"
          style={{ left: `${wp.current.x * 100}%`, top: `${wp.current.y * 100}%` }}
        >
          {flown + 1}
        </button>
      </div>
      <div className="mt-3 flex items-baseline justify-between">
        <p className="text-xs font-medium text-ink-muted">Route</p>
        <p className="tabular font-mono text-xs text-ink-muted" aria-live="polite">
          {flown} of {p.count}
        </p>
      </div>
      <div className="mt-1 flex gap-1" aria-hidden>
        {Array.from({ length: p.count }, (_, i) => (
          <span key={i} className={`h-2.5 flex-1 rounded-sm ${i < flown ? 'bg-jade-dark' : 'bg-cloud-200'}`} />
        ))}
      </div>
    </div>
  );
}
