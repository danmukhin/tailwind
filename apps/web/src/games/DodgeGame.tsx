import type { RarityTier } from '@tw/shared';
import gsap from 'gsap';
import { useEffect, useRef } from 'react';
import { DANGER, INK, SKY_100, planePath } from '../lib/format.ts';
import { gameLoop, gameSfx } from '../lib/gameSound.ts';
import type { MiniGameProps } from './index.ts';
import { gamePace, wobbleRules } from '../lib/gamePace.ts';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Dodge, by rarity. speed: how fast the sky comes at you (viewBox units a second; the panel is
 * 100). every: seconds between obstacles. seconds: how long to get through. drones: the share of
 * obstacles that are drones, which are smaller but wander sideways. pairs: the chance an obstacle
 * comes with a second one beside it (always with room to fly between).
 */
export const DODGE: Record<RarityTier, { speed: number; every: number; seconds: number; drones: number; pairs: number }> = {
  common: { speed: 42, every: 0.78, seconds: 11, drones: 0.15, pairs: 0.1 },
  uncommon: { speed: 44, every: 0.73, seconds: 12, drones: 0.3, pairs: 0.2 },
  rare: { speed: 48, every: 0.67, seconds: 13, drones: 0.4, pairs: 0.3 },
  epic: { speed: 52, every: 0.61, seconds: 14, drones: 0.5, pairs: 0.36 },
  legendary: { speed: 56, every: 0.56, seconds: 15, drones: 0.55, pairs: 0.45 },
};
/** Wobbled (Record perk): two rarities harder (lib/gamePace.ts), plus more obstacles in pairs. */
export const dodgeRules = (tier: RarityTier, wobbled?: boolean) => wobbleRules(DODGE, tier, wobbled, (r) => ({ pairs: Math.min(0.8, r.pairs + 0.15) }));

export function dodgeSummary(tier: RarityTier, wobbled?: boolean): string {
  const p = dodgeRules(tier, wobbled);
  const what = p.drones ? 'balloons and drones' : 'balloons';
  return `${p.seconds} s of ${what}${p.pairs ? ', sometimes side by side' : ''}.`;
}

/** Your plane: where it flies on screen, and its hit radius (a bit smaller than it looks). */
const PY = 80;
const HIT = 3.2;
/** How closely the plane follows your finger (per second), and arrow-key speed (units a second). */
const FOLLOW = 11;
const KEY_SPEED = 80;
/** Seconds you can't be hit again after a hit. */
const SAFE_S = 1.2;
const SLOTS = 10;
const BALLOON_R = 7;
const DRONE_R = 4.2;

const BALLOON_COLORS = ['#E5484D', '#E3B505', '#0F7A68', '#3E63DD'];
/**
 * Near misses (the user, 2026-12-14: "Your wake rocks things you pass close to"). Passing within
 * NEAR of a hit rocks the thing in your wake: a balloon sways from its envelope like a pendulum, a
 * drone wobbles fast. Only looks; nothing about the rules changes.
 */
const NEAR = 4.5;
const SWAY_S = 0.9;

interface Thing {
  on: boolean;
  drone: boolean;
  x: number;
  y: number;
  r: number;
  /** Drones wander: base x, how far, and the phase of the wander. */
  bx: number;
  amp: number;
  ph: number;
  /** Gone past the plane (or hit it), so its whoosh has played. */
  passed: boolean;
  /** Seconds since your wake rocked it, and which way (1: tips right). */
  swayT: number;
  swayDir: number;
}

/**
 * Dodge. Top-down: your plane flies up the screen and the sky comes at it. Drag anywhere (the plane
 * follows your finger left and right) or hold ← →, and fly around the hot-air balloons and drones
 * until the meter fills. Clipping one is a miss; the plane blinks and can't be hit for a moment.
 */
export function DodgeGame({ tier, wobbled, plane, onMiss, onWin }: MiniGameProps) {
  const p = dodgeRules(tier, wobbled);
  const path = planePath(plane?.typeCode);

  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const planeRef = useRef<SVGGElement>(null);
  const planeFillRef = useRef<SVGPathElement>(null);
  const slotRefs = useRef<(SVGGElement | null)[]>([]);
  const cloudRefs = useRef<(SVGGElement | null)[]>([]);
  const meterRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const stateRef = useRef({
    x: 50,
    target: 50,
    pointing: false,
    keys: { left: false, right: false },
    done: false,
  });
  const cb = useRef({ onMiss, onWin });
  cb.current = { onMiss, onWin };

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const g = stateRef.current;
    g.done = false;
    const things: Thing[] = Array.from({ length: SLOTS }, () => ({ on: false, drone: false, x: 0, y: -20, r: 0, bx: 0, amp: 0, ph: 0, passed: false, swayT: 99, swayDir: 1 }));
    const clouds = [0, 1, 2].map((i) => ({ x: 15 + Math.random() * 70, y: i * 40 - 10 }));
    let t = 0;
    let nextAt = 0.8;
    let safe = 0;
    const speed = p.speed * (reduce ? 0.85 : 1);
    // Your plane's engine, a little louder while it banks.
    const engine = gameLoop('engine', 0.5);

    const say = (text: string, color = INK) => {
      if (!statusRef.current) return;
      statusRef.current.textContent = text;
      statusRef.current.style.color = color;
    };
    say('Fly around them');

    const spawn = (x: number, drone: boolean) => {
      const s = things.find((k) => !k.on);
      if (!s) return;
      s.on = true;
      s.drone = drone;
      s.r = drone ? DRONE_R : BALLOON_R;
      s.bx = x;
      s.x = x;
      s.y = -s.r - 2;
      s.amp = drone ? 6 + Math.random() * 6 : 0;
      s.ph = Math.random() * Math.PI * 2;
      s.passed = false;
      s.swayT = 99;
      const el = slotRefs.current[things.indexOf(s)];
      if (el) {
        el.style.display = '';
        el.children[0]?.removeAttribute('transform');
        el.children[1]?.removeAttribute('transform');
        (el.children[0] as SVGGElement).style.display = drone ? 'none' : '';
        (el.children[1] as SVGGElement).style.display = drone ? '' : 'none';
        el.querySelector('[data-envelope]')?.setAttribute('fill', BALLOON_COLORS[Math.floor(Math.random() * BALLOON_COLORS.length)]!);
      }
    };

    const tick = (_time: number, deltaMs: number) => {
      if (g.done) return;
      const dt = Math.min(0.05, deltaMs / 1000) * gamePace();
      t += dt;

      // Steer: arrow keys move the target; a held finger sets it. The plane eases towards it.
      const keys = (g.keys.right ? 1 : 0) - (g.keys.left ? 1 : 0);
      if (keys) g.target = clamp(g.target + keys * KEY_SPEED * dt, 8, 92);
      const before = g.x;
      g.x += (g.target - g.x) * Math.min(1, dt * FOLLOW);
      const bank = clamp(((g.x - before) / Math.max(dt, 0.001)) * 0.35, -25, 25);
      planeRef.current?.setAttribute('transform', `translate(${g.x.toFixed(2)} ${PY}) rotate(${bank.toFixed(1)}) scale(0.62) translate(-12 -12)`);
      engine.set((Math.abs(bank) / 25) * 0.6);

      // New obstacles, often in your path so you have to move. None in the last stretch.
      if (t >= nextAt && t < p.seconds - 1.4) {
        nextAt = t + p.every * (0.85 + Math.random() * 0.3);
        const aimed = Math.random() < 0.5;
        const x = aimed ? clamp(g.x + (Math.random() - 0.5) * 16, 10, 90) : 10 + Math.random() * 80;
        spawn(x, Math.random() < p.drones);
        if (Math.random() < p.pairs) {
          // A second one beside it, far enough apart to fly between.
          const side = x > 50 ? -1 : 1;
          spawn(clamp(x + side * (34 + Math.random() * 10), 8, 92), Math.random() < p.drones);
        }
      }

      if (safe > 0) {
        safe -= dt;
        planeRef.current?.setAttribute('opacity', safe > 0 && Math.floor(safe * 8) % 2 ? '0.35' : '1');
        if (safe <= 0) {
          planeFillRef.current?.setAttribute('fill', INK);
          say('Fly around them');
        }
      }

      things.forEach((k, i) => {
        if (!k.on) return;
        k.y += speed * dt;
        if (k.drone) k.x = clamp(k.bx + Math.sin(t * 2.2 + k.ph) * k.amp, 6, 94);
        const el = slotRefs.current[i];
        if (k.y > 100 + k.r + 4) {
          k.on = false;
          if (el) el.style.display = 'none';
          return;
        }
        el?.setAttribute('transform', `translate(${k.x.toFixed(2)} ${k.y.toFixed(2)})`);
        if (safe <= 0 && Math.hypot(k.x - g.x, k.y - PY) < k.r + HIT) {
          safe = SAFE_S;
          k.passed = true;
          // A balloon pops; a drone clonks.
          if (k.drone) gameSfx.thud(0.2);
          else gameSfx.pop(0.8);
          planeFillRef.current?.setAttribute('fill', DANGER);
          say(k.drone ? 'Hit a drone' : 'Hit a balloon', DANGER);
          if (!reduce) gsap.fromTo(rootRef.current, { x: 0 }, { keyframes: { x: [-7, 6, -4, 2, 0] }, duration: 0.3, ease: 'none' });
          cb.current.onMiss();
        } else if (!k.passed && k.y >= PY) {
          // It rushes past: louder the closer it was.
          k.passed = true;
          const d = Math.abs(k.x - g.x);
          if (d < 25) gameSfx.whoosh(k.drone ? 0.22 : 0.32, 0.03 + 0.12 * (1 - d / 25));
          // A close shave: your wake rocks it, away from you.
          if (!reduce && Math.hypot(k.x - g.x, k.y - PY) < k.r + HIT + NEAR) {
            k.swayT = 0;
            k.swayDir = k.x >= g.x ? 1 : -1;
          }
        }
        if (k.swayT < SWAY_S) {
          k.swayT += dt;
          const part = el?.children[k.drone ? 1 : 0];
          if (k.swayT >= SWAY_S) part?.removeAttribute('transform');
          else {
            // A balloon swings slow and wide about its envelope (the basket swings out); a drone
            // shudders quick and small. Both die away.
            const a = k.drone
              ? Math.sin(k.swayT * 30) * 20 * Math.exp(-k.swayT * 6)
              : Math.sin(k.swayT * 11) * 16 * Math.exp(-k.swayT * 3.2);
            part?.setAttribute('transform', `rotate(${(a * k.swayDir).toFixed(1)})`);
          }
        }
      });

      // Clouds drift past slower than the obstacles, for a sense of speed. They're harmless.
      clouds.forEach((c, i) => {
        c.y += speed * 0.45 * dt;
        if (c.y > 120) {
          c.y = -20;
          c.x = 15 + Math.random() * 70;
        }
        cloudRefs.current[i]?.setAttribute('transform', `translate(${c.x.toFixed(2)} ${c.y.toFixed(2)})`);
      });

      if (meterRef.current) meterRef.current.style.transform = `scaleX(${clamp(t / p.seconds, 0, 1)})`;
      if (t >= p.seconds) {
        g.done = true;
        engine.stop();
        planeRef.current?.setAttribute('opacity', '1');
        planeFillRef.current?.setAttribute('fill', INK);
        say('Clear skies', '#0C6354');
        cb.current.onWin();
      }
    };
    gsap.ticker.add(tick);
    const root = rootRef.current;
    return () => {
      gsap.ticker.remove(tick);
      if (root) gsap.killTweensOf(root);
      engine.stop();
    };
  }, [p]);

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

  /** The finger's x in the game's units. */
  const aimAt = (clientX: number, clientY: number) => {
    const m = svgRef.current?.getScreenCTM();
    if (!m) return;
    const pt = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    stateRef.current.target = clamp(pt.x, 8, 92);
  };

  return (
    <div ref={rootRef} className="flex size-full flex-col p-4">
      <div
        role="group"
        tabIndex={0}
        aria-label="Dodge. Drag left and right, or hold the left and right arrow keys, to fly around the balloons and drones."
        className="relative min-h-0 flex-1 cursor-pointer touch-none select-none overflow-hidden rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
        style={{ background: SKY_100 }}
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          aimAt(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && aimAt(e.clientX, e.clientY)}
      >
        <svg ref={svgRef} viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" aria-hidden>
          {/* Clouds: soft white puffs, only scenery */}
          {[0, 1, 2].map((i) => (
            <g key={i} ref={(el) => void (cloudRefs.current[i] = el)} transform="translate(-50 -50)" fill="#FFFFFF">
              <ellipse cx="0" cy="0" rx="11" ry="4.5" />
              <ellipse cx="-5" cy="-2.5" rx="5.5" ry="4" />
              <ellipse cx="4" cy="-3" rx="6" ry="4.5" />
            </g>
          ))}
          {/* Obstacles: each slot holds a balloon and a drone, and shows one of them */}
          {Array.from({ length: SLOTS }, (_, i) => (
            <g key={i} ref={(el) => void (slotRefs.current[i] = el)} style={{ display: 'none' }}>
              <g>
                <line x1="-3.2" y1="5" x2="-1.4" y2="9.2" stroke={INK} strokeWidth="0.35" />
                <line x1="3.2" y1="5" x2="1.4" y2="9.2" stroke={INK} strokeWidth="0.35" />
                <circle data-envelope r={BALLOON_R} fill={BALLOON_COLORS[0]} stroke={INK} strokeWidth="0.5" />
                <path d={`M0 ${-BALLOON_R}V${BALLOON_R}M${-BALLOON_R * 0.55} ${-BALLOON_R * 0.83}Q-2.6 0 ${-BALLOON_R * 0.55} ${BALLOON_R * 0.83}M${BALLOON_R * 0.55} ${-BALLOON_R * 0.83}Q2.6 0 ${BALLOON_R * 0.55} ${BALLOON_R * 0.83}`} fill="none" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="0.6" />
                <rect x="-1.6" y="9" width="3.2" height="2.4" rx="0.4" fill="#8A5A2B" stroke={INK} strokeWidth="0.35" />
              </g>
              <g stroke={INK} strokeWidth="0.6">
                <line x1="-2.6" y1="-2.6" x2="2.6" y2="2.6" />
                <line x1="2.6" y1="-2.6" x2="-2.6" y2="2.6" />
                {[
                  [-2.8, -2.8],
                  [2.8, -2.8],
                  [-2.8, 2.8],
                  [2.8, 2.8],
                ].map(([cx, cy]) => (
                  <circle key={`${cx},${cy}`} cx={cx} cy={cy} r="1.6" fill="#FFFFFF" />
                ))}
                <rect x="-1.2" y="-1.2" width="2.4" height="2.4" fill={INK} />
              </g>
            </g>
          ))}
          <g ref={planeRef} transform={`translate(50 ${PY}) scale(0.62) translate(-12 -12)`}>
            <path ref={planeFillRef} d={path} fill={INK} />
          </g>
        </svg>
        <p ref={statusRef} className="pointer-events-none absolute left-2 top-1.5 font-mono text-xs uppercase tracking-wide" aria-live="polite" />
      </div>

      <div className="mt-3">
        <p className="text-xs font-medium text-ink-muted">Through the traffic</p>
        <div className="mt-1 h-2.5 overflow-hidden rounded-sm bg-cloud-200">
          <div ref={meterRef} className="h-full origin-left bg-jade-dark" style={{ transform: 'scaleX(0)' }} />
        </div>
      </div>
    </div>
  );
}
