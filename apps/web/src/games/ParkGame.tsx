import { planeShapeFor, type PlaneShape, type RarityTier } from '@tw/shared';
import gsap from 'gsap';
import { useEffect, useRef, useState } from 'react';
import { DANGER, INK, INK_MUTED, JADE, SKY_100, SKY_200, planePath } from '../lib/format.ts';
import { gameLoop, gameSfx } from '../lib/gameSound.ts';
import { useReducedMotion } from '../lib/motion.ts';
import type { MiniGameProps } from './index.ts';

/**
 * Park it, by rarity. band: half the depth of the stop zone (viewBox units; the nose rolls about
 * 42 to reach the stop line). brake: how hard it slows once you let go (units/s², so lower means a
 * heavier plane that coasts further: at full speed it coasts SPEED² / 2·brake). drift: from epic
 * up, how fast it wanders off the lead-in line at full speed (units/s; you steer at STEER).
 */
export const PARK: Record<RarityTier, { band: number; brake: number; drift: number }> = {
  common: { band: 5.05, brake: 13.75, drift: 0 },
  uncommon: { band: 4.7, brake: 12.5, drift: 0 },
  rare: { band: 4.1, brake: 10.5, drift: 0 },
  epic: { band: 3.5, brake: 9.2, drift: 2.8 },
  legendary: { band: 3, brake: 7.8, drift: 3.8 },
};

const SUMMARY: Record<RarityTier, string> = {
  common: 'Stops quickly, and a wide stop zone.',
  uncommon: 'Rolls a little further, and a wide stop zone.',
  rare: 'Coasts further, and a narrower stop zone.',
  epic: 'Heavy, drifts off the line, and a narrow stop zone.',
  legendary: 'Very heavy, drifts off the line, and a tight stop zone.',
};

export function parkSummary(tier: RarityTier): string {
  return SUMMARY[tier];
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Taxi-line yellow (the lead-in line). */
const LINE_YELLOW = '#E3B505';
// Geometry (viewBox 0 0 100 100). The plane rolls up the screen, nose first.
const START = 72;
const STOP_Y = 30;
const SCALE = 1.3;
/** Full rolling speed (units/s) and how fast it gets there. */
const SPEED = 16;
const ACCEL = 12;
/** Sideways steering (units/s) and how far off the line counts as a miss. */
const STEER = 10;
const OFF = 6;
/** Where the nose sits in each silhouette's 24x24 box. */
const NOSE: Record<PlaneShape, number> = { narrowbody: 1.5, widebody: 1.25, jumbo: 1, rearEngine: 2, turboprop: 2.5 };
/** The marshaller: where they stand, and arm and baton lengths. */
const MX = 76;
const MY = 20;
const ARM = 4.5;
const BATON = 3.5;

function toSvg(svg: SVGSVGElement | null, clientX: number, clientY: number) {
  const m = svg?.getScreenCTM();
  return m ? new DOMPoint(clientX, clientY).matrixTransform(m.inverse()) : null;
}

/**
 * Park it. Top-down at the gate: the plane rolls up the yellow lead-in line towards the stop zone.
 * Hold (pointer, Space or ↑) to roll, let go to brake. It coasts a little before it stops, more on
 * heavier planes, so let go early. Nose inside the zone when it stops: parked. Past the zone is an
 * overshoot (a miss, and it backs up to the start). Stopping short is fine: hold again to creep on.
 * From epic up it drifts sideways while rolling; steer back with ← → or by dragging sideways.
 * The marshaller waves you on, and crosses the batons once the nose is in the zone.
 */
export function ParkGame({ tier, plane, onMiss, onWin }: MiniGameProps) {
  const p = PARK[tier];
  const reduced = useReducedMotion();
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  const shape = planeShapeFor(plane?.typeCode);
  const path = planePath(plane?.typeCode);
  const noseOff = NOSE[shape];
  const label = (plane?.typeCode ?? 'STOP').toUpperCase().slice(0, 4);

  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const planeRef = useRef<SVGGElement>(null);
  const planePathRef = useRef<SVGPathElement>(null);
  const bandRef = useRef<SVGRectElement>(null);
  const armsRef = useRef<SVGPathElement>(null);
  const batonsRef = useRef<SVGPathElement>(null);
  const speedRef = useRef<HTMLSpanElement>(null);
  const lineRef = useRef<HTMLParagraphElement>(null);

  const [g] = useState(() => ({
    nose: START,
    v: 0,
    x: 0,
    driftDir: Math.random() < 0.5 ? -1 : 1,
    t: 0,
    arm: 170,
    /** Rolled since the last stop (so a stop gets judged once). */
    moved: false,
    /** Backing up to the start after a miss. */
    back: false,
    hold: { key: false, ptr: false },
    keys: { left: false, right: false },
    ptrX: 0,
    speedText: '',
    /** Last frame's rolling and in-zone, so their sounds play once when they change. */
    wasRolling: false,
    wasInZone: false,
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
    // The engines: idle at the gate, spooling up while you hold to roll.
    const engine = gameLoop('engine', 0.6);
    const shake = () => {
      if (!reducedRef.current) gsap.fromTo(rootRef.current, { x: 0 }, { keyframes: { x: [-7, 6, -4, 2, 0] }, duration: 0.3, ease: 'none' });
    };
    const miss = (why: string) => {
      shake();
      say(why, DANGER);
      g.v = 0;
      g.moved = false;
      g.back = true;
      cb.current.onMiss();
    };

    const draw = () => {
      const inZone = Math.abs(g.nose - STOP_Y) <= p.band;
      // The marshaller crosses the batons: a little click as the nose enters the zone.
      if (inZone && !g.wasInZone && !g.back && !g.done) gameSfx.tap(1.1);
      g.wasInZone = inZone && !g.back;
      planeRef.current?.setAttribute('transform', `translate(${(50 + g.x).toFixed(2)} ${g.nose.toFixed(2)}) scale(${SCALE}) translate(-12 -${noseOff})`);
      planePathRef.current?.setAttribute('fill', g.back || Math.abs(g.x) > OFF * 0.65 ? DANGER : INK);
      bandRef.current?.setAttribute('fill-opacity', inZone && !g.back ? '0.32' : '0.14');

      // Marshaller: arms up to start, waving you on while you roll, batons crossed in the zone.
      const target = inZone || g.nose < STOP_Y ? 205 : g.moved && !reducedRef.current ? 135 + 22 * Math.sin(g.t * 7) : g.moved ? 140 : 170;
      g.arm = g.done ? 205 : g.arm + (target - g.arm) * Math.min(1, 0.2 + (reducedRef.current ? 1 : 0));
      const a = (g.arm * Math.PI) / 180;
      const sx = Math.sin(a);
      const cy = Math.cos(a);
      const f = (n: number) => n.toFixed(2);
      const arms = [-1, 1]
        .map((s) => `M${f(MX + s)} ${MY - 4.5}L${f(MX + s + s * ARM * sx)} ${f(MY - 4.5 + ARM * cy)}`)
        .join('');
      const batons = [-1, 1]
        .map((s) => `M${f(MX + s + s * ARM * sx)} ${f(MY - 4.5 + ARM * cy)}L${f(MX + s + s * (ARM + BATON) * sx)} ${f(MY - 4.5 + (ARM + BATON) * cy)}`)
        .join('');
      armsRef.current?.setAttribute('d', arms);
      batonsRef.current?.setAttribute('d', batons);
      batonsRef.current?.setAttribute('stroke', inZone || g.done ? JADE : INK);

      const kt = Math.round(g.v * 0.6);
      const text = g.v <= 0 ? 'Stopped' : `${kt} kt`;
      if (text !== g.speedText && speedRef.current) {
        g.speedText = text;
        speedRef.current.textContent = text;
      }
    };

    const tick = (_time: number, deltaMs: number) => {
      if (g.done) return;
      const dt = Math.min(0.05, deltaMs / 1000);
      g.t += dt;

      if (g.back) {
        g.wasRolling = false;
        engine.set(0.05);
        // Back up to the start, straightening out on the way.
        g.nose = reducedRef.current ? START : Math.min(START, g.nose + 50 * dt);
        g.x *= Math.max(0, 1 - dt * 6);
        if (g.nose >= START) {
          g.back = false;
          g.x = 0;
          g.driftDir = Math.random() < 0.5 ? -1 : 1;
          say('Hold to roll', INK_MUTED);
        }
        draw();
        return;
      }

      const rolling = g.hold.key || g.hold.ptr;
      if (rolling) {
        g.v = Math.min(SPEED, g.v + ACCEL * dt);
        if (!g.moved) say('Let go to brake', INK_MUTED);
        g.moved = true;
      } else {
        g.v = Math.max(0, g.v - p.brake * dt);
      }
      // Let go while moving: a hiss of brakes.
      if (g.wasRolling && !rolling && g.v > 2) gameSfx.whoosh(0.3, 0.07);
      g.wasRolling = rolling;
      engine.set(rolling ? 0.35 + 0.35 * (g.v / SPEED) : 0);
      g.nose -= g.v * dt;
      if (p.drift) g.x += g.driftDir * p.drift * (0.75 + 0.25 * Math.sin(g.t * 1.7)) * (g.v / SPEED) * dt;
      g.x += ((g.keys.right ? 1 : 0) - (g.keys.left ? 1 : 0)) * STEER * dt;

      if (Math.abs(g.x) > OFF) miss('Off the line');
      else if (g.nose < STOP_Y - p.band) miss('Overshot');
      else if (!rolling && g.v === 0 && g.moved) {
        g.moved = false;
        const off = Math.abs(g.nose - STOP_Y);
        if (off <= p.band) {
          g.done = true;
          engine.stop();
          say(off <= p.band * 0.3 ? 'Perfect stop' : 'Parked', JADE);
          if (!reducedRef.current) gsap.fromTo(bandRef.current, { opacity: 0.4 }, { opacity: 1, duration: 0.12, yoyo: true, repeat: 3 });
          cb.current.onWin();
        } else {
          say('Short. Roll on', INK_MUTED);
          // Stopped short: a soft settle on the gear.
          gameSfx.thud(0.2);
        }
      }
      draw();
    };
    draw();
    gsap.ticker.add(tick);
    const els = [rootRef.current, bandRef.current].filter((el): el is HTMLDivElement | SVGRectElement => el !== null);
    return () => {
      gsap.ticker.remove(tick);
      gsap.killTweensOf(els);
      engine.stop();
    };
  }, [p, g, noseOff]);

  // Keyboard: hold Space or ↑ to roll, ← → to steer.
  useEffect(() => {
    const set = (e: KeyboardEvent, on: boolean) => {
      if (e.key === ' ' || e.key === 'ArrowUp') {
        e.preventDefault();
        g.hold.key = on;
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        if (on) e.preventDefault();
        g.keys[e.key === 'ArrowLeft' ? 'left' : 'right'] = on;
      }
    };
    const down = (e: KeyboardEvent) => set(e, true);
    const up = (e: KeyboardEvent) => set(e, false);
    const blur = () => {
      g.hold.key = false;
      g.hold.ptr = false;
      g.keys.left = false;
      g.keys.right = false;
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
  const bandTop = STOP_Y - p.band;

  return (
    <div ref={rootRef} className="flex size-full flex-col p-4">
      <div
        role="button"
        tabIndex={0}
        aria-label={`Gate. Hold Space or press and hold to roll forward, let go to brake.${p.drift ? ' Steer with the left and right arrow keys, or drag sideways.' : ''}`}
        className="relative min-h-0 flex-1 cursor-pointer touch-none select-none overflow-hidden rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
        style={{ background: SKY_100 }}
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          g.hold.ptr = true;
          g.ptrX = toSvg(svgRef.current, e.clientX, e.clientY)?.x ?? 0;
        }}
        onPointerMove={(e) => {
          if (!g.hold.ptr || !p.drift || g.back || g.done) return;
          const x = toSvg(svgRef.current, e.clientX, e.clientY)?.x;
          if (x === undefined) return;
          g.x = clamp(g.x + x - g.ptrX, -OFF - 1, OFF + 1);
          g.ptrX = x;
        }}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <svg ref={svgRef} viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden>
          {/* The terminal, a parked jet bridge, and the gate number */}
          <rect x="-60" y="-60" width="220" height="70" fill={SKY_200} />
          <line x1="-60" y1="10" x2="160" y2="10" stroke={INK} strokeWidth="0.5" />
          <rect x="22" y="10" width="7" height="12" fill={SKY_100} stroke={INK} strokeWidth="0.4" />
          <text x="50" y="6.6" textAnchor="middle" fontSize="3.6" fill={INK_MUTED} className="font-mono" letterSpacing="0.3">
            GATE 14
          </text>
          {/* Lead-in line */}
          <line x1="50" y1="160" x2="50" y2="12" stroke={LINE_YELLOW} strokeWidth="1.2" />
          {/* Stop zone, with the stop line in the middle and the type it's for */}
          <rect ref={bandRef} x="37" y={bandTop} width="26" height={p.band * 2} fill={JADE} fillOpacity="0.14" />
          <g stroke={JADE} strokeWidth="0.4">
            <line x1="37" y1={bandTop} x2="63" y2={bandTop} />
            <line x1="37" y1={STOP_Y + p.band} x2="63" y2={STOP_Y + p.band} />
          </g>
          <line x1="37" y1={STOP_Y} x2="63" y2={STOP_Y} stroke={JADE} strokeWidth="0.9" />
          <text x="35.5" y={STOP_Y + 1.2} textAnchor="end" fontSize="3.2" fill={INK_MUTED} className="font-mono">
            {label}
          </text>
          {/* Marshaller */}
          <g stroke={INK} strokeWidth="0.8" strokeLinecap="round" fill="none">
            <circle cx={MX} cy={MY - 7.6} r="1.8" fill={INK} stroke="none" />
            <path d={`M${MX} ${MY - 5.6}V${MY + 2}M${MX} ${MY + 2}L${MX - 2} ${MY + 7}M${MX} ${MY + 2}L${MX + 2} ${MY + 7}M${MX - 1} ${MY - 4.5}H${MX + 1}`} />
            <path ref={armsRef} />
            <path ref={batonsRef} strokeWidth="1.4" />
          </g>
          <g ref={planeRef}>
            <path ref={planePathRef} d={path} fill={INK} fillRule="nonzero" />
          </g>
        </svg>
        <span ref={speedRef} className="tabular pointer-events-none absolute left-2.5 top-2 font-mono text-xs text-ink-muted" />
      </div>
      <p ref={lineRef} className="mt-3 h-4 text-center font-mono text-xs uppercase tracking-[0.04em] text-ink-muted" aria-live="polite">
        Hold to roll
      </p>
    </div>
  );
}
