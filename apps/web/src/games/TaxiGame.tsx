import type { RarityTier } from '@tw/shared';
import gsap from 'gsap';
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { DANGER, INK, planePath } from '../lib/format.ts';
import { gameLoop, gameSfx } from '../lib/gameSound.ts';
import type { MiniGameProps } from './index.ts';
import { buttonClass } from '../components/Button.tsx';
import { gamePace, wobbleRules } from '../lib/gamePace.ts';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const RAD = Math.PI / 180;

/**
 * Taxi, by rarity. speed: rolling speed (units a second); half: half the taxiway's width;
 * turns: corners on the way to the runway; leg: length of each straight; turn: how sharp the
 * corners are, degrees (from, to).
 */
export const TAXI: Record<RarityTier, { speed: number; half: number; turns: number; leg: number; turn: [number, number] }> = {
  common: { speed: 15, half: 5.4, turns: 3, leg: 32, turn: [70, 95] },
  uncommon: { speed: 15.5, half: 5.1, turns: 3, leg: 31, turn: [65, 100] },
  rare: { speed: 16.5, half: 4.7, turns: 4, leg: 30, turn: [60, 110] },
  epic: { speed: 17.5, half: 4.35, turns: 4, leg: 29, turn: [60, 115] },
  legendary: { speed: 18.5, half: 4, turns: 5, leg: 28, turn: [60, 125] },
};
/** Wobbled (Record perk): two rarities harder (lib/gamePace.ts), plus one more corner (never sharper than 130°). */
export const taxiRules = (tier: RarityTier, wobbled?: boolean) => wobbleRules(TAXI, tier, wobbled, (r) => ({ turns: r.turns + 1, turn: [r.turn[0], Math.min(130, r.turn[1])] as [number, number] }));

export function taxiSummary(tier: RarityTier, wobbled?: boolean): string {
  const p = taxiRules(tier, wobbled);
  const width = p.half >= 6 ? 'a wide taxiway' : p.half >= 5 ? 'a narrower taxiway' : 'a narrow taxiway';
  return `${p.turns} corners on ${width}.`;
}

/** Fastest the nose wheel turns the plane, degrees a second, and how quickly it answers. */
const TURN_RATE = 130;
const TURN_LAG = 0.12;
/** Where the plane sits on screen (the view turns with it, so its nose always points up). */
const PX = 50;
const PY = 70;

const GRASS = '#DDE8D6';
const TAXIWAY = '#C9CED9';
const EDGE = '#9AA3B5';
const LINE_YELLOW = '#E3B505';
const RUNWAY = '#B3BAC8';

interface Pt {
  x: number;
  y: number;
}

/** A route of straights and corners, heading generally "up" (north), so it never crosses itself. */
function makeRoute(turns: number, leg: number, [lo, hi]: [number, number]): Pt[] {
  const pts: Pt[] = [{ x: 0, y: 0 }];
  let heading = 0;
  let side = Math.random() < 0.5 ? -1 : 1;
  for (let i = 0; i <= turns; i++) {
    const len = leg * (0.85 + Math.random() * 0.3);
    const last = pts[pts.length - 1]!;
    pts.push({ x: last.x + Math.sin(heading * RAD) * len, y: last.y - Math.cos(heading * RAD) * len });
    if (i === turns) break;
    // Turn the other way from last time where possible, keeping the route pointing roughly up.
    const amount = lo + Math.random() * (hi - lo);
    let next = heading + side * amount;
    if (Math.abs(next) > 100) next = heading - side * amount;
    heading = clamp(next, -100, 100);
    side = -side;
  }
  return pts;
}

/** Closest point on the route: how far off it the plane is, how far along, and on which straight. */
function locate(route: Pt[], x: number, y: number) {
  let best = { off: Infinity, along: 0, seg: 0 };
  let run = 0;
  for (let i = 0; i < route.length - 1; i++) {
    const a = route[i]!;
    const b = route[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (len * len), 0, 1);
    const off = Math.hypot(a.x + dx * t - x, a.y + dy * t - y);
    if (off < best.off) best = { off, along: run + t * len, seg: i };
    run += len;
  }
  return { ...best, total: run };
}

const headingOf = (a: Pt, b: Pt) => Math.atan2(b.x - a.x, -(b.y - a.y)) / RAD;

/**
 * Taxi. Seen from just above and behind the plane: the view turns with it, so its nose always
 * points up, and the taxiway comes toward you. The plane rolls on its own; hold left or right (the
 * arrow keys, the Left / Right buttons on touch screens, or press that side of the panel) to turn
 * the nose wheel, and follow the yellow line
 * round the corners to the runway's hold-short bars. Leaving the taxiway is a miss and it starts
 * again from the last straight.
 */
export function TaxiGame({ tier, wobbled, plane, onMiss, onWin }: MiniGameProps) {
  const p = taxiRules(tier, wobbled);
  const route = useMemo(() => makeRoute(p.turns, p.leg, p.turn), [p]);
  const geo = useMemo(() => {
    // Drawn from a little behind the start, so the plane begins on the taxiway, not at its end.
    const d = 'M0 40' + route.map((q) => `L${q.x.toFixed(2)} ${q.y.toFixed(2)}`).join('');
    const end = route[route.length - 1]!;
    const h = headingOf(route[route.length - 2]!, end);
    return { d, end, h };
  }, [route]);
  const path = planePath(plane?.typeCode);

  const rootRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<SVGGElement>(null);
  const planeFillRef = useRef<SVGPathElement>(null);
  const meterRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const stateRef = useRef({
    x: 0,
    y: 0,
    heading: 0,
    turn: 0,
    keys: { left: false, right: false },
    /** The on-screen Left / Right buttons (touch screens). */
    btn: { left: false, right: false },
    ptr: 0,
    pause: 0,
    /** Furthest straight reached, so each corner chimes once. */
    seg: 0,
    done: false,
  });
  /** The arrow keycaps (laptops) and the Left / Right buttons (phones), lit while that way is held. */
  const capRefs = useRef<Record<'left' | 'right', HTMLElement | null>>({ left: null, right: null });
  const btnRefs = useRef<Record<'left' | 'right', HTMLElement | null>>({ left: null, right: null });
  /** The keycaps nudge until the first arrow press, so it's clear the keys steer (2026-12-16). */
  const nudgeRef = useRef<gsap.core.Timeline | null>(null);
  const light = (side: 'left' | 'right') => {
    const g = stateRef.current;
    const on = String(g.keys[side] || g.btn[side]);
    capRefs.current[side]?.setAttribute('data-on', on);
    btnRefs.current[side]?.setAttribute('data-on', on);
  };
  const cb = useRef({ onMiss, onWin });
  cb.current = { onMiss, onWin };

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const speed = p.speed * (reduce ? 0.85 : 1);
    const say = (text: string, color = INK) => {
      if (!statusRef.current) return;
      statusRef.current.textContent = text;
      statusRef.current.style.color = color;
    };
    /** Line up at the start of straight `seg`, pointing along it. */
    const placeAt = (seg: number) => {
      const g = stateRef.current;
      const a = route[seg]!;
      const b = route[seg + 1]!;
      g.x = a.x;
      g.y = a.y;
      g.heading = headingOf(a, b);
      g.turn = 0;
    };
    placeAt(0);
    stateRef.current.seg = 0;
    say('Follow the line');
    // The engines at taxi thrust, a little busier while the nose wheel is turning.
    const engine = gameLoop('engine', 0.5);

    const tick = (_time: number, deltaMs: number) => {
      const g = stateRef.current;
      if (g.done) return;
      const dt = Math.min(0.05, deltaMs / 1000) * gamePace();

      if (g.pause > 0) {
        g.pause -= dt;
        engine.set(0);
        if (g.pause <= 0) {
          planeFillRef.current?.setAttribute('fill', INK);
          say('Follow the line');
        }
      } else {
        const steer = clamp((g.keys.right || g.btn.right ? 1 : 0) - (g.keys.left || g.btn.left ? 1 : 0) + g.ptr, -1, 1);
        g.turn += (steer * TURN_RATE - g.turn) * Math.min(1, dt / TURN_LAG);
        g.heading += g.turn * dt;
        g.x += Math.sin(g.heading * RAD) * speed * dt;
        g.y -= Math.cos(g.heading * RAD) * speed * dt;
        engine.set(0.08 + 0.25 * (Math.abs(g.turn) / TURN_RATE));

        const at = locate(route, g.x, g.y);
        // Round a corner onto the next straight: a note that climbs with each one.
        if (at.seg > g.seg && at.off <= p.half) {
          g.seg = at.seg;
          gameSfx.hit(at.seg * 2);
        }
        if (at.along >= at.total - 0.5 && at.off <= p.half) {
          g.done = true;
          engine.stop();
          say('Holding short', '#0C6354');
          gsap.fromTo(meterRef.current, { opacity: 0.4 }, { opacity: 1, duration: 0.12, yoyo: true, repeat: 3 });
          cb.current.onWin();
        } else if (at.off > p.half) {
          if (!reduce) gsap.fromTo(rootRef.current, { x: 0 }, { keyframes: { x: [-7, 6, -4, 2, 0] }, duration: 0.3, ease: 'none' });
          planeFillRef.current?.setAttribute('fill', DANGER);
          say('On the grass', DANGER);
          // The wheels drop off the edge onto the grass.
          gameSfx.thud(0.35);
          cb.current.onMiss();
          placeAt(at.seg);
          g.pause = 0.6;
        }
        if (meterRef.current) meterRef.current.style.transform = `scaleX(${clamp(at.along / at.total, 0, 1)})`;
      }

      // The view: the plane stays put, nose up; the airfield moves and turns around it.
      worldRef.current?.setAttribute('transform', `translate(${PX} ${PY}) rotate(${(-g.heading).toFixed(2)}) translate(${(-g.x).toFixed(2)} ${(-g.y).toFixed(2)})`);
    };
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      engine.stop();
    };
  }, [p, route]);

  // Keyboard: hold ← → to turn.
  useEffect(() => {
    const set = (e: KeyboardEvent, on: boolean) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (on) e.preventDefault();
      const side = e.key === 'ArrowLeft' ? 'left' : 'right';
      stateRef.current.keys[side] = on;
      light(side);
      if (on && nudgeRef.current) {
        nudgeRef.current.progress(1).kill();
        nudgeRef.current = null;
      }
    };
    const down = (e: KeyboardEvent) => set(e, true);
    const up = (e: KeyboardEvent) => set(e, false);
    const blur = () => {
      const g = stateRef.current;
      g.keys.left = g.keys.right = g.btn.left = g.btn.right = false;
      g.ptr = 0;
      light('left');
      light('right');
    };
    // Laptops: the ← → keycaps on the taxiway take turns nudging until you press one.
    const caps = [capRefs.current.left, capRefs.current.right];
    if (caps[0] && caps[1] && !window.matchMedia('(prefers-reduced-motion: reduce)').matches && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      nudgeRef.current = gsap
        .timeline({ repeat: -1, repeatDelay: 0.5, delay: 0.4 })
        .to(caps[0], { x: -3, duration: 0.12, yoyo: true, repeat: 1, ease: 'power1.inOut' })
        .to(caps[1], { x: 3, duration: 0.12, yoyo: true, repeat: 1, ease: 'power1.inOut' }, '+=0.1');
    }
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      nudgeRef.current?.kill();
      nudgeRef.current = null;
    };
    // `light` only touches refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** The phone buttons: hold one to turn that way. */
  const hold = (side: 'left' | 'right') => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      stateRef.current.btn[side] = true;
      light(side);
      // Keep holding even if the thumb slides off the button.
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* no live pointer to capture */
      }
    },
    onPointerUp: () => ((stateRef.current.btn[side] = false), light(side)),
    onPointerCancel: () => ((stateRef.current.btn[side] = false), light(side)),
    onLostPointerCapture: () => ((stateRef.current.btn[side] = false), light(side)),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  const KEYCAP =
    'inline-flex size-7 items-center justify-center rounded-[3px] bg-paper text-ink ring-1 ring-inset ring-ink transition-colors duration-75 data-[on=true]:bg-ink data-[on=true]:text-paper';
  const HOLD_BTN = buttonClass('secondary', 'lg', 'flex-1 touch-none data-[on=true]:bg-ink data-[on=true]:text-paper');

  /** Held pointer: left or right of the middle turns that way, harder the further out. */
  const steerFrom = (el: HTMLElement, clientX: number) => {
    const r = el.getBoundingClientRect();
    const off = (clientX - r.left) / r.width - 0.5;
    stateRef.current.ptr = Math.abs(off) < 0.04 ? 0 : clamp(off / 0.3, -1, 1);
  };

  const { end, h } = geo;
  const across = (k: number) => ({ x: Math.cos(h * RAD) * k, y: Math.sin(h * RAD) * k });
  const ahead = (k: number) => ({ x: Math.sin(h * RAD) * k, y: -Math.cos(h * RAD) * k });
  /** A line across the taxiway, `k` units past the end of the route. */
  const bar = (k: number) => {
    const c = { x: end.x + ahead(k).x, y: end.y + ahead(k).y };
    const a = across(p.half);
    return { x1: c.x - a.x, y1: c.y - a.y, x2: c.x + a.x, y2: c.y + a.y };
  };
  const rw = { x: end.x + ahead(18).x, y: end.y + ahead(18).y };

  return (
    <div ref={rootRef} className="flex size-full flex-col p-4">
      <div
        role="group"
        tabIndex={0}
        aria-label="Taxiway. Hold the left or right arrow key, the Left or Right button, or press the left or right side, to turn."
        className="relative min-h-0 flex-1 cursor-pointer touch-none select-none overflow-hidden rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
        style={{ background: GRASS }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          steerFrom(e.currentTarget, e.clientX);
        }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && steerFrom(e.currentTarget, e.clientX)}
        onPointerUp={() => (stateRef.current.ptr = 0)}
        onPointerCancel={() => (stateRef.current.ptr = 0)}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" aria-hidden>
          <g ref={worldRef}>
            {/* The runway across the end of the route */}
            <g transform={`translate(${rw.x.toFixed(2)} ${rw.y.toFixed(2)}) rotate(${h.toFixed(2)})`}>
              <rect x="-300" y="-12" width="600" height="24" fill={RUNWAY} />
              <line x1="-300" y1="0" x2="300" y2="0" stroke="#FFFFFF" strokeWidth="0.8" strokeDasharray="6 5" />
            </g>
            {/* The taxiway: an edge, the surface, then the yellow centre line */}
            <path d={geo.d} fill="none" stroke={EDGE} strokeWidth={p.half * 2 + 1.2} strokeLinejoin="round" strokeLinecap="round" />
            <path d={geo.d} fill="none" stroke={TAXIWAY} strokeWidth={p.half * 2} strokeLinejoin="round" strokeLinecap="round" />
            <path d={geo.d} fill="none" stroke={LINE_YELLOW} strokeWidth="0.8" strokeLinejoin="round" />
            {/* Hold-short bars: two solid, two dashed, before the runway */}
            {[0.5, 1.6].map((k) => (
              <line key={k} {...bar(k)} stroke={LINE_YELLOW} strokeWidth="0.6" />
            ))}
            {[2.7, 3.8].map((k) => (
              <line key={k} {...bar(k)} stroke={LINE_YELLOW} strokeWidth="0.6" strokeDasharray="1.4 1" />
            ))}
          </g>
          <g transform={`translate(${PX} ${PY}) scale(0.55) translate(-12 -12)`}>
            <path ref={planeFillRef} d={path} fill={INK} fillRule="nonzero" />
          </g>
        </svg>
        <p ref={statusRef} className="pointer-events-none absolute left-2 top-1.5 font-mono text-xs uppercase tracking-wide" aria-live="polite" />
        {/* Laptops: which keys steer, on the taxiway itself; each key lights while it's held. */}
        <div className="pointer-events-none absolute inset-x-0 bottom-2 hidden justify-center [@media(hover:hover)_and_(pointer:fine)]:flex" aria-hidden>
          <span className="flex items-center gap-1.5 rounded-[3px] bg-paper/85 px-2 py-1.5 font-mono text-[11px] uppercase tracking-[0.05em] text-ink">
            Hold
            <kbd ref={(el) => void (capRefs.current.left = el)} data-on="false" className={KEYCAP}>
              <ArrowLeft className="size-4" strokeWidth={2.5} />
            </kbd>
            <kbd ref={(el) => void (capRefs.current.right = el)} data-on="false" className={KEYCAP}>
              <ArrowRight className="size-4" strokeWidth={2.5} />
            </kbd>
            to steer
          </span>
        </div>
      </div>

      <div className="mt-3">
        <p className="text-xs font-medium text-ink-muted">To the runway</p>
        <div className="mt-1 h-2.5 overflow-hidden rounded-sm bg-cloud-200">
          <div ref={meterRef} className="h-full origin-left bg-jade-dark" style={{ transform: 'scaleX(0)' }} />
        </div>
      </div>

      {/* Touch screens: two big keys to hold (2026-12-16, the user: "add buttons to taxi game cause
          its not clear on mobile"). Pressing the sides of the taxiway still works too. */}
      <div className="mt-3 flex gap-3 [@media(hover:hover)_and_(pointer:fine)]:hidden">
        <button type="button" ref={(el) => void (btnRefs.current.left = el)} data-on="false" aria-label="Steer left" className={HOLD_BTN} {...hold('left')}>
          <ChevronLeft className="size-6" strokeWidth={2.5} aria-hidden />
          Left
        </button>
        <button type="button" ref={(el) => void (btnRefs.current.right = el)} data-on="false" aria-label="Steer right" className={HOLD_BTN} {...hold('right')}>
          Right
          <ChevronRight className="size-6" strokeWidth={2.5} aria-hidden />
        </button>
      </div>
    </div>
  );
}
