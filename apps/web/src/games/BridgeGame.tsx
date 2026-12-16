import type { RarityTier } from '@tw/shared';
import gsap from 'gsap';
import { useEffect, useRef, useState } from 'react';
import { DANGER, INK, INK_MUTED, JADE, SKY_100, SKY_200 } from '../lib/format.ts';
import { gameLoop, gameSfx } from '../lib/gameSound.ts';
import { useReducedMotion } from '../lib/motion.ts';
import type { MiniGameProps } from './index.ts';
import { gamePace, wobbleRules } from '../lib/gamePace.ts';

/**
 * Jet bridge, by rarity. sweep: how fast the cab slides up and down beside the plane (viewBox
 * units a second). door: half the height of the door (the cab is 12 high, so a bigger door is
 * easier to line up with). roll: how fast the bridge rolls out to the plane. zone: how deep the
 * green stopping box in front of the door is.
 */
export const BRIDGE: Record<RarityTier, { sweep: number; door: number; roll: number; zone: number }> = {
  common: { sweep: 23.5, door: 9, roll: 17.5, zone: 4.4 },
  uncommon: { sweep: 25, door: 8.75, roll: 18.5, zone: 4.2 },
  rare: { sweep: 28.5, door: 8.25, roll: 21, zone: 3.7 },
  epic: { sweep: 32, door: 7.75, roll: 23, zone: 3.3 },
  legendary: { sweep: 35, door: 7.25, roll: 25, zone: 3 },
};
/** Wobbled (Record perk): two rarities harder (lib/gamePace.ts), plus a smaller door. */
export const bridgeRules = (tier: RarityTier, wobbled?: boolean) => wobbleRules(BRIDGE, tier, wobbled, (r) => ({ door: r.door - 0.35 }));

export function bridgeSummary(tier: RarityTier, wobbled?: boolean): string {
  const b = bridgeRules(tier, wobbled);
  const pace = b.sweep <= 23 ? 'A slow bridge' : b.sweep <= 30 ? 'A quicker bridge' : 'A fast bridge';
  const box = b.zone >= 4.5 ? 'a big stopping box' : b.zone >= 3.8 ? 'a smaller stopping box' : 'a small stopping box';
  return `${pace} and ${box}.`;
}

// Geometry (viewBox 0 0 100 100), top-down. Terminal on the left, the plane's nose on the right.
const PIVOT_X = 17;
const PIVOT_Y = 40;
/** The cab's front edge: pulled back, and touching the fuselage. */
const START = 36;
const WALL = 66;
const CAB_W = 6;
const CAB_HALF = 6;
/** How far up and down the cab sweeps, and the most the door sits off the middle. */
const REACH = 16;
const DOOR_SHIFT = 6;
/** A little forgiveness on lining up, beyond the door's edges. */
const SLACK = 1.5;
/** Pulling back after a miss, units a second. */
const BACK = 45;
/** The plane's main gear, in its drawing (door at y 32): it rocks about this when bumped. */
const GEAR_X = 79;
const GEAR_Y = 84;
/** How far the cab bounces back off the plane after a bump, before it pulls away. */
const RECOIL = 1.6;

type Phase = 'aim' | 'wait' | 'roll' | 'back' | 'done';

/**
 * Jet bridge, two taps. First the cab slides up and down beside the plane: tap when it's level with
 * the door (between the dashed lines). Then it rolls out towards the plane: tap to stop it in the
 * green box in front of the door. Stopping short leaves a gap; not stopping bumps the plane. Either
 * is a miss and it pulls back to roll again; a tap that isn't level with the door is a miss too,
 * and it keeps sliding.
 */
export function BridgeGame({ tier, wobbled, onMiss, onWin }: MiniGameProps) {
  const p = bridgeRules(tier, wobbled);
  const reduced = useReducedMotion();
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  const tol = p.door - CAB_HALF + SLACK;
  const [doorY] = useState(() => PIVOT_Y + (Math.random() * 2 - 1) * DOOR_SHIFT);

  const rootRef = useRef<HTMLDivElement>(null);
  const thunkRef = useRef<SVGGElement>(null);
  const doorRef = useRef<SVGRectElement>(null);
  const zoneRef = useRef<SVGRectElement>(null);
  const laneRef = useRef<SVGGElement>(null);
  const tunnelRef = useRef<SVGGElement>(null);
  const outerRef = useRef<SVGRectElement>(null);
  const innerRef = useRef<SVGRectElement>(null);
  const cabRef = useRef<SVGGElement>(null);
  const cabFrontRef = useRef<SVGLineElement>(null);
  const lineRef = useRef<HTMLParagraphElement>(null);
  const stepRef = useRef<HTMLSpanElement>(null);

  const [g] = useState(() => ({
    x: START,
    y: PIVOT_Y - REACH + Math.random() * REACH * 2,
    dir: Math.random() < 0.5 ? -1 : 1,
    phase: 'aim' as Phase,
    /** Seconds left in a 'wait', and what comes after it. */
    wait: 0,
    next: 'aim' as Phase,
    /** Seconds since the cab bumped the plane (it's bouncing back off it), or -1. */
    kick: -1,
  }));
  const tapRef = useRef(() => {});
  const cb = useRef({ onMiss, onWin });
  cb.current = { onMiss, onWin };

  useEffect(() => {
    // The bridge's motor: a low hum that works harder as the cab slides and rolls.
    const motor = gameLoop('engine', 0.5);
    const say = (text: string, color: string) => {
      const el = lineRef.current;
      if (!el) return;
      el.textContent = text;
      el.style.color = color;
    };
    const step = (n: 1 | 2) => {
      if (stepRef.current) stepRef.current.textContent = `Step ${n} of 2`;
      zoneRef.current?.setAttribute('fill-opacity', n === 2 ? '0.28' : '0.14');
      laneRef.current?.setAttribute('stroke-opacity', n === 1 ? '0.55' : '0.2');
    };
    const front = (color: string) => cabFrontRef.current?.setAttribute('stroke', color);
    const shake = () => {
      if (!reducedRef.current) gsap.fromTo(rootRef.current, { x: 0 }, { keyframes: { x: [-7, 6, -4, 2, 0] }, duration: 0.3, ease: 'none' });
    };
    const miss = (text: string) => {
      shake();
      front(DANGER);
      say(text, DANGER);
      cb.current.onMiss();
    };
    const wait = (s: number, next: Phase) => {
      g.phase = 'wait';
      g.wait = s;
      g.next = next;
    };
    /** Entering a phase: set the words and colours for it. */
    const begin = (ph: Phase) => {
      g.phase = ph;
      g.kick = -1;
      if (ph === 'aim') {
        front(INK);
        step(1);
        say('Tap when it lines up with the door', INK_MUTED);
      } else if (ph === 'roll') {
        front(INK);
        step(2);
        say('Tap to stop it in the green', INK_MUTED);
      }
    };

    const draw = () => {
      // The tunnel swings from the rotunda to the back of the cab; the cab stays square to the plane.
      const bx = g.x - CAB_W;
      const len = Math.hypot(bx - PIVOT_X, g.y - PIVOT_Y);
      const ang = (Math.atan2(g.y - PIVOT_Y, bx - PIVOT_X) * 180) / Math.PI;
      tunnelRef.current?.setAttribute('transform', `rotate(${ang.toFixed(2)} ${PIVOT_X} ${PIVOT_Y})`);
      outerRef.current?.setAttribute('width', Math.min(len, 13).toFixed(2));
      innerRef.current?.setAttribute('width', Math.max(0, len - 11).toFixed(2));
      cabRef.current?.setAttribute('transform', `translate(${g.x.toFixed(2)} ${g.y.toFixed(2)})`);
    };

    tapRef.current = () => {
      if (g.phase === 'aim') {
        if (Math.abs(g.y - doorY) <= tol) {
          // Lined up: snap level with the door and get ready to roll.
          g.y = doorY;
          draw();
          front(JADE);
          say('Lined up', JADE);
          gameSfx.hit(2);
          wait(0.45, 'roll');
        } else {
          miss(g.y < doorY ? 'Too high' : 'Too low');
          wait(0.6, 'aim');
        }
      } else if (g.phase === 'roll') {
        const gap = WALL - g.x;
        if (gap <= p.zone) {
          g.phase = 'done';
          motor.stop();
          // The cab docks against the fuselage.
          gameSfx.thud(0.45);
          front(JADE);
          doorRef.current?.setAttribute('stroke', JADE);
          say(gap < p.zone * 0.35 ? 'Perfect' : 'Docked', JADE);
          cb.current.onWin();
        } else {
          miss('Too short, mind the gap');
          wait(0.6, 'back');
        }
      }
    };

    const tick = (_time: number, deltaMs: number) => {
      if (g.phase === 'done') return;
      const dt = Math.min(0.05, deltaMs / 1000) * gamePace();
      const slow = reducedRef.current ? 0.85 : 1;

      if (g.phase === 'wait') {
        g.wait -= dt;
        if (g.kick >= 0) {
          // After a bump the cab springs back off the fuselage, overshoots a touch and settles a
          // little way off; the pull-back then starts from there.
          g.kick += dt;
          g.x = WALL - RECOIL * (1 - Math.exp(-g.kick * 14) * Math.cos(g.kick * 22));
        }
        if (g.wait <= 0) begin(g.next);
      } else if (g.phase === 'aim') {
        g.y += g.dir * p.sweep * slow * dt;
        if (g.y > PIVOT_Y + REACH) {
          g.y = PIVOT_Y + REACH;
          g.dir = -1;
        } else if (g.y < PIVOT_Y - REACH) {
          g.y = PIVOT_Y - REACH;
          g.dir = 1;
        }
      } else if (g.phase === 'roll') {
        g.x += p.roll * slow * dt;
        if (g.x >= WALL) {
          g.x = WALL;
          draw();
          if (!reducedRef.current) {
            gsap.fromTo(thunkRef.current, { x: 1.2 }, { x: 0, duration: 0.35, ease: 'power2.out' });
            // Bumping the plane rocks it (the user, 2026-12-14: "it rocks on its gear, and the cab
            // bounces back before pulling away"): the nose swings away from the cab and back,
            // pivoting on the main gear, smaller each time.
            gsap.set(thunkRef.current, { svgOrigin: `${GEAR_X} ${(doorY - 32 + GEAR_Y).toFixed(2)}` });
            gsap.fromTo(
              thunkRef.current,
              { rotation: 0 },
              { keyframes: { rotation: [1.5, -1, 0.5, -0.2, 0], easeEach: 'sine.inOut' }, duration: 0.6, ease: 'none' },
            );
          }
          gameSfx.thud(0.75);
          miss('Bumped the plane');
          wait(0.6, 'back');
          if (!reducedRef.current) g.kick = 0;
          return;
        }
      } else if (g.phase === 'back') {
        g.x -= BACK * dt;
        if (g.x <= START) {
          g.x = START;
          wait(0.3, 'roll');
        }
      }
      motor.set(g.phase === 'roll' ? 0.55 : g.phase === 'back' ? 0.45 : g.phase === 'aim' ? 0.12 : 0);
      draw();
    };

    begin('aim');
    draw();
    gsap.ticker.add(tick);
    const els = [rootRef.current, thunkRef.current].filter((el): el is HTMLDivElement | SVGGElement => el !== null);
    return () => {
      gsap.ticker.remove(tick);
      gsap.killTweensOf(els);
      motor.stop();
    };
  }, [p, g, tol, doorY]);

  // Keyboard: Space (or Enter) taps.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (!e.repeat) tapRef.current();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === ' ') e.preventDefault();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

    const windows = Array.from({ length: 9 }, (_, i) => 48 + i * 6);

  return (
    <div ref={rootRef} className="flex size-full flex-col p-4">
      <div
        role="button"
        tabIndex={0}
        aria-label="Jet bridge. Tap or press Space when the cab lines up with the door, then again to stop it in the green box."
        className="relative min-h-0 flex-1 cursor-pointer touch-none select-none overflow-hidden rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
        style={{ background: SKY_100 }}
        onPointerDown={(e) => {
          e.preventDefault();
          tapRef.current();
        }}
      >
        <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden>
          {/* Terminal */}
          <rect x="-60" y="-60" width="72" height="220" fill={SKY_200} />
          <line x1="12" y1="-60" x2="12" y2="160" stroke={INK} strokeWidth="0.5" />
          <g stroke={INK} strokeOpacity="0.25" strokeWidth="0.4">
            {[60, 68, 76, 84, 92].map((y) => (
              <line key={y} x1="4" y1={y} x2="12" y2={y} />
            ))}
          </g>
          {/* The stopping box on the apron in front of the door, and the door's edges carried across */}
          <rect ref={zoneRef} x={WALL - p.zone} y={doorY - CAB_HALF - 1} width={p.zone} height={CAB_HALF * 2 + 2} fill={JADE} fillOpacity="0.14" />
          <g ref={laneRef} stroke={INK} strokeOpacity="0.55" strokeWidth="0.4" strokeDasharray="1.2 1.2">
            <line x1={START - CAB_W - 2} y1={doorY - p.door} x2="64.6" y2={doorY - p.door} />
            <line x1={START - CAB_W - 2} y1={doorY + p.door} x2="64.6" y2={doorY + p.door} />
          </g>
          {/* The plane: nose, cockpit, cabin windows, a wing and engine. Drawn with its door at y 32, then moved to the door. */}
          <g ref={thunkRef}>
            <g transform={`translate(0 ${(doorY - 32).toFixed(2)})`}>
              <path
                d="M66 160V24C66 12.5 71.5 3 79 3C86.5 3 92 12.5 92 24V160Z"
                fill={SKY_200}
                stroke={INK}
                strokeWidth="0.6"
                strokeLinejoin="round"
              />
              <path d="M71.5 15.5L75 12.5H83L86.5 15.5" fill="none" stroke={INK} strokeWidth="0.9" strokeLinejoin="round" />
              <path d="M66 68L28 88V93L66 84Z" fill={SKY_200} stroke={INK} strokeWidth="0.6" strokeLinejoin="round" />
              <rect x="43" y="70" width="6" height="13" rx="1" fill={SKY_100} stroke={INK} strokeWidth="0.6" />
              <g fill={INK} fillOpacity="0.35">
                {windows.map((y) => (
                  <rect key={y} x="67.6" y={y} width="1.4" height="2.4" rx="0.5" />
                ))}
              </g>
            </g>
            <rect ref={doorRef} x="64.6" y={doorY - p.door} width="3.2" height={p.door * 2} fill={SKY_100} stroke={INK} strokeWidth="0.6" />
          </g>
          {/* Rotunda, tunnel (two telescoping sections) and wheels */}
          <rect x="11" y={PIVOT_Y - 3.5} width={PIVOT_X - 11} height="7" fill={SKY_100} stroke={INK} strokeWidth="0.5" />
          <g ref={tunnelRef}>
            <rect ref={innerRef} x={PIVOT_X + 11} y={PIVOT_Y - 3.6} height="7.2" fill={SKY_100} stroke={INK} strokeWidth="0.5" />
            <rect ref={outerRef} x={PIVOT_X} y={PIVOT_Y - 4.5} height="9" fill={SKY_100} stroke={INK} strokeWidth="0.5" />
          </g>
          <circle cx={PIVOT_X} cy={PIVOT_Y} r="4.6" fill={SKY_100} stroke={INK} strokeWidth="0.5" />
          {/* Cab: drawn around its front edge, which is what meets the plane */}
          <g ref={cabRef}>
            <rect x={-CAB_W} y={-CAB_HALF} width={CAB_W} height={CAB_HALF * 2} fill={SKY_100} stroke={INK} strokeWidth="0.6" />
            <rect x={-CAB_W - 3} y="4" width="2.4" height="3.2" fill={INK} />
            <line ref={cabFrontRef} x1="0" y1={-CAB_HALF} x2="0" y2={CAB_HALF} stroke={INK} strokeWidth="1.6" />
          </g>
        </svg>
        <span ref={stepRef} className="pointer-events-none absolute left-2.5 top-2 font-mono text-xs uppercase tracking-wide text-ink-muted" />
      </div>
      <p ref={lineRef} className="mt-3 h-4 text-center font-mono text-xs uppercase tracking-[0.04em] text-ink-muted" aria-live="polite" />
    </div>
  );
}
