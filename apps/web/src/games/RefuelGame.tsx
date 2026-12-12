import type { RarityTier } from '@tw/shared';
import gsap from 'gsap';
import { useEffect, useRef, useState } from 'react';
import { DANGER, INK, INK_MUTED, JADE, SKY_100, SKY_200, planePath } from '../lib/format.ts';
import { gameLoop, gameSfx, type GameLoop } from '../lib/gameSound.ts';
import { useReducedMotion } from '../lib/motion.ts';
import type { MiniGameProps } from './index.ts';

/**
 * Refuel, by rarity. band: half the height of the green band (the gauge runs 0 to 1). pump: top
 * pumping speed (gauge per second; it starts at a third of that and builds up over RAMP seconds of
 * holding). lag: how long fuel keeps flowing after you let go (seconds; the extra is about speed ×
 * lag). surge: from epic up, how much the pump speed wobbles (0.3 = ±30%). seconds: time to fill.
 */
export const REFUEL: Record<RarityTier, { band: number; pump: number; lag: number; surge: number; seconds: number }> = {
  common: { band: 0.055, pump: 0.21, lag: 0.24, surge: 0, seconds: 16 },
  uncommon: { band: 0.052, pump: 0.22, lag: 0.27, surge: 0, seconds: 16 },
  rare: { band: 0.045, pump: 0.25, lag: 0.33, surge: 0, seconds: 15 },
  epic: { band: 0.04, pump: 0.27, lag: 0.38, surge: 0.25, seconds: 15 },
  legendary: { band: 0.034, pump: 0.3, lag: 0.43, surge: 0.35, seconds: 15 },
};

const SUMMARY: Record<RarityTier, string> = {
  common: 'A wide band and a gentle pump.',
  uncommon: 'A wide band; the fuel runs on a little.',
  rare: 'A narrower band; the fuel runs on.',
  epic: 'A narrow band, and the pump surges.',
  legendary: 'A tight band, a fast pump that surges, and it runs on.',
};

export function refuelSummary(tier: RarityTier): string {
  return SUMMARY[tier];
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Seconds of holding before the pump reaches full speed. */
const RAMP = 2;
/** Where each attempt starts. */
const EMPTY = 0.06;
// Gauge geometry (viewBox 0 0 100 100): level 0 at the bottom, 1 at the top.
const GX = 13;
const GW = 22;
const G_BOTTOM = 90;
const G_TOP = 10;
const yOf = (level: number) => G_BOTTOM - level * (G_BOTTOM - G_TOP);
/** The hose from the truck to the plane's wing. */
const HOSE = 'M24 90V95C24 98 30 98 36 96C46 92 52 66 61 51.1';

/**
 * Refuel. A tall fuel gauge with a green band somewhere up it (a new height each attempt). Hold
 * (pointer or Space) to pump: slowly at first, then faster. Let go and a little more flows before
 * it stops. Stop inside the band to win. Over the band is a spill: a miss, and it drains for a
 * fresh try. Under it is fine: hold again to top up. But the clock runs, and running out is a miss.
 */
export function RefuelGame({ tier, plane, onMiss, onWin }: MiniGameProps) {
  const p = REFUEL[tier];
  const reduced = useReducedMotion();
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  const path = planePath(plane?.typeCode);

  const rootRef = useRef<HTMLDivElement>(null);
  const fuelRef = useRef<SVGRectElement>(null);
  const levelLineRef = useRef<SVGLineElement>(null);
  const bandRef = useRef<SVGGElement>(null);
  const bandFillRef = useRef<SVGRectElement>(null);
  const flowRef = useRef<SVGPathElement>(null);
  const levelRef = useRef<HTMLSpanElement>(null);
  const lineRef = useRef<HTMLParagraphElement>(null);
  const timeRef = useRef<HTMLDivElement>(null);

  const newBand = () => 0.42 + Math.random() * 0.4;
  const [g] = useState(() => ({
    level: EMPTY,
    center: newBand(),
    flow: 0,
    held: 0,
    hold: { key: false, ptr: false },
    pumped: false,
    /** Whether the level was in the band last frame (to chime as it enters). */
    inBand: false,
    elapsed: 0,
    /** Draining back to empty after a miss. */
    drain: false,
    t: 0,
    dash: 0,
    levelText: '',
    done: false,
  }));
  const cb = useRef({ onMiss, onWin });
  cb.current = { onMiss, onWin };

  const say = (text: string, color: string) => {
    const el = lineRef.current;
    if (!el) return;
    el.textContent = text;
    el.style.color = color;
  };

  useEffect(() => {
    const shake = () => {
      if (!reducedRef.current) gsap.fromTo(rootRef.current, { x: 0 }, { keyframes: { x: [-7, 6, -4, 2, 0] }, duration: 0.3, ease: 'none' });
    };
    // Fuel rushing through the hose (follows the flow, so you hear the run-on), and a tone that
    // climbs as the tank fills, only while fuel is flowing.
    const hose = gameLoop('hiss', 0.55);
    let fill: GameLoop | null = null;
    const quiet = () => {
      hose.set(0);
      fill?.stop();
      fill = null;
    };
    const miss = (why: string) => {
      quiet();
      shake();
      say(why, DANGER);
      g.flow = 0;
      g.held = 0;
      g.pumped = false;
      g.drain = true;
      cb.current.onMiss();
    };

    const draw = () => {
      const top = g.center + p.band;
      const bottom = g.center - p.band;
      const inBand = g.level >= bottom && g.level <= top;
      if (bandRef.current) bandRef.current.setAttribute('transform', `translate(0 ${(yOf(g.center) - yOf(0.5)).toFixed(2)})`);
      bandFillRef.current?.setAttribute('fill-opacity', inBand && !g.drain ? '0.32' : '0.14');
      const y = yOf(g.level);
      if (fuelRef.current) {
        fuelRef.current.setAttribute('y', y.toFixed(2));
        fuelRef.current.setAttribute('height', Math.max(0, G_BOTTOM - y).toFixed(2));
      }
      if (levelLineRef.current) {
        levelLineRef.current.setAttribute('y1', y.toFixed(2));
        levelLineRef.current.setAttribute('y2', y.toFixed(2));
        levelLineRef.current.setAttribute('stroke', g.drain ? DANGER : inBand ? JADE : INK);
      }
      if (flowRef.current) {
        flowRef.current.setAttribute('stroke-opacity', g.flow > 0.002 ? '1' : '0');
        flowRef.current.setAttribute('stroke-dashoffset', g.dash.toFixed(2));
      }
      const text = `${Math.round(g.level * 100)}%`;
      if (text !== g.levelText && levelRef.current) {
        g.levelText = text;
        levelRef.current.textContent = text;
      }
      if (timeRef.current) timeRef.current.style.transform = `scaleX(${Math.max(0, 1 - g.elapsed / p.seconds)})`;
    };

    const tick = (_time: number, deltaMs: number) => {
      if (g.done) return;
      const dt = Math.min(0.05, deltaMs / 1000);
      g.t += dt;

      if (g.drain) {
        g.level = reducedRef.current ? EMPTY : Math.max(EMPTY, g.level - 1.2 * dt);
        if (g.level <= EMPTY) {
          g.drain = false;
          g.elapsed = 0;
          g.center = newBand();
          say('Hold to pump', INK_MUTED);
        }
        draw();
        return;
      }

      g.elapsed += dt;
      const pumping = g.hold.key || g.hold.ptr;
      if (pumping) {
        // Slow at first, then faster; from epic up the pump surges.
        // The nozzle clicks open.
        if (g.held === 0) gameSfx.tap(0.7);
        g.held += dt;
        const k = Math.min(1, g.held / RAMP);
        const surge = p.surge ? 1 + p.surge * (0.7 * Math.sin(g.t * 4.3) + 0.3 * Math.sin(g.t * 9.1 + 2)) : 1;
        g.flow = p.pump * (1 / 3 + (2 / 3) * k * k) * surge;
        if (!g.pumped) say('Let go in the band', INK_MUTED);
        g.pumped = true;
      } else {
        // The run-on after you let go.
        g.held = 0;
        g.flow *= Math.exp(-dt / p.lag);
        if (g.flow < 0.002) g.flow = 0;
      }
      g.level += g.flow * dt;
      if (!reducedRef.current) g.dash -= g.flow * dt * 60;
      if (g.flow > 0) {
        hose.set(g.flow / p.pump);
        fill ??= gameLoop('tone', 0.45);
        fill.set(g.level);
      } else {
        quiet();
      }
      // A soft chime as the level rises into the band (when it lights up).
      const inBand = Math.abs(g.level - g.center) <= p.band;
      if (inBand && !g.inBand) gameSfx.beep(988, 0.06, 0.05);
      g.inBand = inBand;

      if (g.level > g.center + p.band) miss('Spilled');
      else if (g.elapsed >= p.seconds) miss('Out of time');
      else if (!pumping && g.flow === 0 && g.pumped) {
        g.pumped = false;
        const off = Math.abs(g.level - g.center);
        if (off <= p.band) {
          g.done = true;
          hose.stop();
          fill?.stop();
          draw();
          say(off <= p.band * 0.3 ? 'Spot on' : 'Tanks full', JADE);
          if (!reducedRef.current) gsap.fromTo(bandRef.current, { opacity: 0.4 }, { opacity: 1, duration: 0.12, yoyo: true, repeat: 3 });
          cb.current.onWin();
          return;
        }
        say('Top it up', INK_MUTED);
      }
      draw();
    };
    draw();
    gsap.ticker.add(tick);
    const els = [rootRef.current, bandRef.current].filter((el): el is HTMLDivElement | SVGGElement => el !== null);
    return () => {
      gsap.ticker.remove(tick);
      hose.stop();
      fill?.stop();
      gsap.killTweensOf(els);
    };
  }, [p, g]);

  // Keyboard: hold Space (or ↑) to pump.
  useEffect(() => {
    const set = (e: KeyboardEvent, on: boolean) => {
      if (e.key !== ' ' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      g.hold.key = on;
    };
    const down = (e: KeyboardEvent) => set(e, true);
    const up = (e: KeyboardEvent) => set(e, false);
    const blur = () => {
      g.hold.key = false;
      g.hold.ptr = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [g]);

  const release = () => (g.hold.ptr = false);
  const ticks = Array.from({ length: 11 }, (_, i) => i / 10);

  return (
    <div ref={rootRef} className="flex size-full flex-col p-4">
      <div
        role="button"
        tabIndex={0}
        aria-label="Fuel pump. Press and hold, or hold Space, to pump. Let go inside the green band."
        className="relative min-h-0 flex-1 cursor-pointer touch-none select-none overflow-hidden rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
        style={{ background: SKY_100 }}
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          g.hold.ptr = true;
        }}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden>
          {/* The plane, with the hose running to its wing */}
          <path d={path} transform="translate(45.6 25.6) scale(2.2)" fill={SKY_200} stroke={INK} strokeWidth="0.3" strokeLinejoin="round" />
          <path d={HOSE} fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
          <path ref={flowRef} d={HOSE} fill="none" stroke={SKY_100} strokeWidth="0.7" strokeDasharray="1.6 2.6" strokeLinecap="round" strokeOpacity="0" />
          <circle cx="61" cy="51.1" r="1.4" fill={INK} />
          {/* Gauge */}
          <rect x={GX} y={G_TOP} width={GW} height={G_BOTTOM - G_TOP} fill="#FFFFFF" />
          <rect ref={fuelRef} x={GX} y={G_BOTTOM} width={GW} height="0" fill={INK} fillOpacity="0.16" />
          <g ref={bandRef}>
            <rect ref={bandFillRef} x={GX} y={yOf(0.5 + p.band)} width={GW} height={yOf(0.5 - p.band) - yOf(0.5 + p.band)} fill={JADE} fillOpacity="0.14" />
            <g stroke={JADE} strokeWidth="0.6">
              <line x1={GX - 2.5} y1={yOf(0.5 + p.band)} x2={GX + GW + 2.5} y2={yOf(0.5 + p.band)} />
              <line x1={GX - 2.5} y1={yOf(0.5 - p.band)} x2={GX + GW + 2.5} y2={yOf(0.5 - p.band)} />
            </g>
          </g>
          <line ref={levelLineRef} x1={GX} x2={GX + GW} y1={G_BOTTOM} y2={G_BOTTOM} stroke={INK} strokeWidth="1" />
          <rect x={GX} y={G_TOP} width={GW} height={G_BOTTOM - G_TOP} fill="none" stroke={INK} strokeWidth="0.8" />
          <g stroke={INK} strokeOpacity="0.45" strokeWidth="0.4">
            {ticks.map((t, i) => (
              <line key={i} x1={GX + GW} y1={yOf(t)} x2={GX + GW + (i % 5 === 0 ? 3.5 : 2)} y2={yOf(t)} />
            ))}
          </g>
          <g fontSize="3.6" fill={INK_MUTED} className="font-mono">
            <text x={GX + GW + 5} y={yOf(1) + 1.3}>
              F
            </text>
            <text x={GX + GW + 5} y={yOf(0.5) + 1.3}>
              ½
            </text>
            <text x={GX + GW + 5} y={yOf(0) + 1.3}>
              E
            </text>
          </g>
        </svg>
        <span ref={levelRef} className="tabular pointer-events-none absolute right-2.5 top-2 font-mono text-xs text-ink-muted" />
      </div>
      <p ref={lineRef} className="mt-3 h-4 text-center font-mono text-xs uppercase tracking-[0.04em] text-ink-muted" aria-live="polite">
        Hold to pump
      </p>
      <div className="mt-2 h-1 overflow-hidden rounded-sm bg-cloud-200" title="Time left">
        <div ref={timeRef} className="h-full origin-left bg-ink/40" />
      </div>
    </div>
  );
}
