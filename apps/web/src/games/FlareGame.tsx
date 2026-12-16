import type { RarityTier } from '@tw/shared';
import gsap from 'gsap';
import { useEffect, useRef } from 'react';
import { DANGER, INK, INK_FAINT, INK_MUTED, JADE, SKY_100, SKY_200 } from '../lib/format.ts';
import { gameLoop, gameSfx } from '../lib/gameSound.ts';
import { useReducedMotion } from '../lib/motion.ts';
import type { MiniGameProps } from './index.ts';
import { gamePace, wobbleRules } from '../lib/gamePace.ts';

/**
 * Flare, by rarity. slope: how steep the approach is (height lost per unit flown), zone: length
 * of the jade touchdown zone (panel is 100 wide), hard: the firmest touchdown that still counts
 * (sink, panel units per second; FPM per unit in the readout), gust: from rare up, the size of
 * the little lift and sink bumps near the ground, speed: approach speed (units per second).
 */
export const FLARE: Record<RarityTier, { slope: number; zone: number; hard: number; gust: number; speed: number }> = {
  common: { slope: 0.62, zone: 27, hard: 6, gust: 0, speed: 12.25 },
  uncommon: { slope: 0.65, zone: 25, hard: 5.75, gust: 0, speed: 12.5 },
  rare: { slope: 0.7, zone: 21.5, hard: 5.25, gust: 1.5, speed: 13 },
  epic: { slope: 0.75, zone: 19, hard: 5, gust: 2, speed: 13.5 },
  legendary: { slope: 0.8, zone: 16, hard: 4.75, gust: 2.5, speed: 14 },
};
/** Wobbled (Record perk): two rarities harder (lib/gamePace.ts), plus a touchdown zone 15% shorter. */
export const flareRules = (tier: RarityTier, wobbled?: boolean) => wobbleRules(FLARE, tier, wobbled, (r) => ({ zone: r.zone * 0.85 }));

/** Feet per minute shown per unit of sink (display only). */
const FPM = 60;
const fpm = (vs: number) => Math.round((vs * FPM) / 10) * 10;

export function flareSummary(tier: RarityTier, wobbled?: boolean): string {
  const p = flareRules(tier, wobbled);
  return `Touch down under ${fpm(p.hard)} fpm${p.gust ? ', with gusts near the ground' : ' in calm air'}.`;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// The scene, side on (viewBox 100 x 100): ground along the bottom, runway on the right.
const GROUND = 84;
const RWY_START = 26;
const RWY_END = 96;
const ZONE_CENTER = 62;
const START_X = 6;
/** Sink this soft or softer is a butter landing. */
const BUTTER = 2.7;
/** Holding the nose up: sink eases to this, plus STALL times the share of speed bled off. */
const HOLD_SINK = 0.4;
const STALL = 16;
/** Speed bled per second while the nose is up, down to 60% of the approach speed. */
const BLEED = 1.6;
/** Gusts only blow below this height. */
const GUST_H = 14;
/** The sink meter's right-hand end. */
const METER_MAX = 12;
const PLANE_SCALE = 0.7;
const PAUSE_S = 1;
/** A too-hard touchdown bounces back up for this long before it counts as a miss. */
const BOUNCE_S = 0.45;
/** Tyre smoke puffs at the main wheels: where each starts, relative to the wheels. */
const PUFFS = [
  { dx: -0.4, dy: -0.5 },
  { dx: 0.5, dy: -0.8 },
  { dx: -1.3, dy: -0.4 },
];

/** A side-view airliner, nose right, main wheels at the origin. Separate parts, one fill. */
const AIRLINER = [
  'M-10.5 -4.6L5 -4.6C7.6 -4.6 9.3 -3.7 9.6 -2.9C9.3 -2.2 8 -1.8 6 -1.8L-4.5 -1.8L-10.5 -4Z',
  'M-10.3 -4.4L-11.4 -9.2L-9.6 -9.2L-6.6 -4.6Z',
  'M-2.6 -2.5L3 -2.5L1.4 -1.5L-3.8 -1.5Z',
  'M0.6 -1.9L4 -1.9L4 -0.8L0.6 -0.8Z',
  'M-0.25 -1.8L0.25 -1.8L0.25 -0.6L-0.25 -0.6Z',
  'M6.15 -1.8L6.55 -1.8L6.55 -0.6L6.15 -0.6Z',
];

/**
 * Flare. Side on: the plane glides down the approach towards the runway on its own. Hold (press
 * anywhere, Space or ↑) to raise the nose: the sink rate eases off, but the plane bleeds speed and
 * holding too long lets it settle hard again. Touch down gently on the jade markers to win;
 * too hard, short or long of the markers, or floating off the end of the runway is a miss and the
 * approach starts again. Rarer planes come in steeper and faster, with a shorter zone, a stricter
 * limit and (from rare) gusts near the ground.
 */
export function FlareGame({ tier, wobbled, onMiss, onWin }: MiniGameProps) {
  const p = flareRules(tier, wobbled);
  const reduced = useReducedMotion();
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;

  const zoneStart = ZONE_CENTER - p.zone / 2;
  const zoneEnd = ZONE_CENTER + p.zone / 2;
  /** Where the approach would hit the ground with no flare at all: just inside the zone. */
  const aim = zoneStart + 2;
  const startH = p.slope * (aim - START_X);

  const rootRef = useRef<HTMLDivElement>(null);
  const planeRef = useRef<SVGGElement>(null);
  const zoneRef = useRef<SVGRectElement>(null);
  const markRef = useRef<HTMLParagraphElement>(null);
  const sinkRef = useRef<HTMLSpanElement>(null);
  const needleRef = useRef<HTMLDivElement>(null);
  const smokeRef = useRef<SVGGElement>(null);
  const stateRef = useRef({
    x: START_X,
    h: startH,
    vx: p.speed,
    vs: p.slope * p.speed,
    pitch: 1.5,
    gustT: 0,
    pause: 0,
    /** Seconds into a hard-landing bounce, or -1; and how high this one goes. */
    bounce: -1,
    bounceH: 0,
    ptr: false,
    key: false,
    sinkText: '',
    done: false,
  });
  const cb = useRef({ onMiss, onWin });
  cb.current = { onMiss, onWin };

  useEffect(() => {
    const g = stateRef.current;
    const glide = p.slope * p.speed;
    // The engines on approach: some thrust on the glide, back to idle as you flare.
    const engine = gameLoop('engine', 0.55);
    const restart = () => {
      g.x = START_X;
      g.h = startH;
      g.vx = p.speed;
      g.vs = glide;
      g.pitch = 1.5;
      g.gustT = 0.4;
      g.pause = 0;
      g.bounce = -1;
      planeRef.current?.setAttribute('fill', INK);
    };
    restart();

    /**
     * Main gear on the runway: a thud, firmer the harder it hit, and (the user, 2026-12-14) "tyres
     * puff smoke on every touchdown": a few grey puffs at the wheels that grow and fade where they
     * are, so they trail behind as the plane rolls on.
     */
    const touch = (vs: number) => {
      gameSfx.thud(clamp(0.6 + (0.4 * vs) / p.hard, 0.6, 1));
      if (reducedRef.current || !smokeRef.current) return;
      const big = clamp(vs / p.hard, 0.6, 1.6);
      Array.from(smokeRef.current.children).forEach((c, i) => {
        const puff = PUFFS[i];
        if (!puff) return;
        const cx = g.x + puff.dx;
        gsap.fromTo(
          c,
          { attr: { cx, cy: GROUND + puff.dy, r: 0.3 }, opacity: 0.55 },
          { attr: { cx: cx - 1.2 - i * 0.4, cy: GROUND + puff.dy - 0.9, r: (1.1 + i * 0.25) * big }, opacity: 0, duration: 0.6, ease: 'power2.out' },
        );
      });
    };

    const showMark = (text: string, color: string, stay = false) => {
      const el = markRef.current;
      if (!el) return;
      el.textContent = text;
      el.style.color = color;
      gsap.killTweensOf(el);
      gsap.set(el, { opacity: 1 });
      if (!stay) gsap.to(el, { opacity: 0, duration: 0.3, delay: 0.7 });
    };
    const miss = (why: string) => {
      if (!reducedRef.current) gsap.fromTo(rootRef.current, { x: 0 }, { keyframes: { x: [-7, 6, -4, 2, 0] }, duration: 0.3, ease: 'none' });
      planeRef.current?.setAttribute('fill', DANGER);
      showMark(why, DANGER);
      g.pause = PAUSE_S;
      cb.current.onMiss();
    };

    const draw = () => {
      planeRef.current?.setAttribute(
        'transform',
        `translate(${g.x.toFixed(2)} ${(GROUND - Math.max(0, g.h)).toFixed(2)}) rotate(${(-g.pitch).toFixed(1)}) scale(${PLANE_SCALE})`,
      );
      const sink = Math.max(0, g.vs);
      const soft = sink <= p.hard;
      const text = `${fpm(sink)} fpm`;
      if (text !== g.sinkText && sinkRef.current) {
        g.sinkText = text;
        sinkRef.current.textContent = text;
      }
      if (sinkRef.current) sinkRef.current.style.color = soft ? JADE : INK_MUTED;
      if (needleRef.current) {
        needleRef.current.style.left = `${(clamp(sink / METER_MAX, 0, 1) * 100).toFixed(1)}%`;
        needleRef.current.style.backgroundColor = soft ? JADE : INK;
      }
    };

    const tick = (_time: number, deltaMs: number) => {
      if (g.done) return;
      const dt = Math.min(0.05, deltaMs / 1000) * (reducedRef.current ? 0.85 : 1) * gamePace();
      if (g.pause > 0) {
        g.pause -= dt;
        if (g.pause <= 0) restart();
        engine.set(0);
        draw();
        return;
      }
      if (g.bounce >= 0) {
        // A hard landing bounces (the user, 2026-12-14): the plane springs back up off the runway,
        // nose up a little, rolling on, and comes down again before the miss. Nothing is judged
        // in the air, and the second touchdown is only a thud and a puff.
        g.bounce += dt;
        const t = g.bounce / BOUNCE_S;
        engine.set(0);
        g.x += g.vx * 0.5 * dt;
        if (t >= 1) {
          g.bounce = -1;
          g.h = 0;
          g.pitch = 1.5;
          touch(p.hard * 0.6);
          miss('Too hard');
        } else {
          g.h = g.bounceH * 4 * t * (1 - t);
          g.pitch = 1.5 + 3 * Math.sin(Math.PI * t);
        }
        draw();
        return;
      }
      const held = g.ptr || g.key;
      engine.set(held ? 0 : 0.2);

      // Near the ground the air gets bumpy on rarer planes: a little lift or a little drop.
      if (p.gust && g.h < GUST_H) {
        g.gustT -= dt;
        if (g.gustT <= 0) {
          g.gustT = 0.6 + Math.random() * 0.5;
          const up = Math.random() < 0.5;
          g.vs += (up ? -1 : 1) * p.gust * (0.6 + Math.random() * 0.4);
          showMark(up ? 'Gust: lift' : 'Gust: sink', INK_MUTED);
          gameSfx.whoosh(0.35, 0.1);
        }
      }

      // Nose up: sink eases off, speed bleeds, and as it slows the plane settles again.
      const target = held ? HOLD_SINK + (1 - g.vx / p.speed) * STALL : glide;
      g.vs += (target - g.vs) * Math.min(1, dt / (held ? 0.45 : 0.9));
      if (held) g.vx = Math.max(p.speed * 0.6, g.vx - BLEED * dt);
      g.pitch += ((held ? 7 : 1.5) - g.pitch) * Math.min(1, dt / 0.2);
      g.h -= g.vs * dt;
      g.x += g.vx * dt;

      if (g.h <= 0) {
        g.h = 0;
        touch(g.vs);
        if (g.vs > p.hard) {
          // Too hard: bounce first (the tick above), then the miss. Reduced motion skips the bounce.
          if (reducedRef.current) miss('Too hard');
          else {
            g.bounce = 0;
            g.bounceH = clamp(0.8 + (g.vs - p.hard) * 0.35, 0.8, 2.6);
          }
        } else if (g.x < zoneStart - 2) miss('Landed short');
        else if (g.x > zoneEnd + 2) miss('Landed long');
        else {
          g.done = true;
          engine.stop();
          g.pitch = 2;
          showMark(g.vs < BUTTER ? 'Butter!' : g.vs < p.hard * 0.65 ? 'Smooth!' : 'Firm, but down', JADE, true);
          gsap.fromTo(zoneRef.current, { opacity: 0.4 }, { opacity: 1, duration: 0.12, yoyo: true, repeat: 3 });
          cb.current.onWin();
        }
      } else if (g.x > RWY_END) {
        miss('Ran out of runway');
      }
      draw();
    };
    gsap.ticker.add(tick);
    const puffs = smokeRef.current ? Array.from(smokeRef.current.children) : [];
    const els = [markRef.current, zoneRef.current, rootRef.current, ...puffs].filter((el) => el !== null);
    return () => {
      gsap.ticker.remove(tick);
      gsap.killTweensOf(els);
      engine.stop();
    };
  }, [p, startH, zoneStart, zoneEnd]);

  // Keyboard: hold Space or ↑ to raise the nose.
  useEffect(() => {
    const isKey = (e: KeyboardEvent) => e.key === ' ' || e.key === 'ArrowUp';
    const down = (e: KeyboardEvent) => {
      if (!isKey(e)) return;
      e.preventDefault();
      stateRef.current.key = true;
    };
    const up = (e: KeyboardEvent) => {
      if (!isKey(e)) return;
      e.preventDefault();
      stateRef.current.key = false;
    };
    const blur = () => {
      stateRef.current.key = false;
      stateRef.current.ptr = false;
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

  const release = () => (stateRef.current.ptr = false);
  const dashes: number[] = [];
  for (let x = RWY_START + 4; x < RWY_END - 3; x += 7) dashes.push(x);

  return (
    <div ref={rootRef} className="flex size-full flex-col p-4">
      <div
        role="group"
        tabIndex={0}
        aria-label="Approach. Hold Space or the up arrow, or press and hold, to raise the nose."
        className="relative min-h-0 flex-1 cursor-pointer touch-none select-none rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          stateRef.current.ptr = true;
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
      >
        <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden>
          <rect x="0" y="0" width="100" height="100" rx="3" fill={SKY_100} />
          <path d={`M0 ${GROUND}H100V97a3 3 0 0 1-3 3H3a3 3 0 0 1-3-3Z`} fill={SKY_200} />
          <line x1="0" y1={GROUND} x2="100" y2={GROUND} stroke={INK} strokeOpacity="0.25" strokeWidth="0.4" />
          {/* The approach path, straight down to the aim point */}
          <line
            x1={START_X}
            y1={GROUND - startH}
            x2={aim}
            y2={GROUND}
            stroke={INK}
            strokeOpacity="0.25"
            strokeWidth="0.4"
            strokeDasharray="1.5 1.5"
          />
          <rect x={RWY_START} y={GROUND} width={RWY_END - RWY_START} height="2.6" fill={INK} />
          <rect ref={zoneRef} x={zoneStart} y={GROUND} width={p.zone} height="2.6" fill={JADE} />
          {dashes.map((x) => (
            <rect key={x} x={x} y={GROUND + 1} width="3" height="0.6" fill={SKY_100} />
          ))}
          {/* Threshold and end bars */}
          <rect x={RWY_START} y={GROUND - 1.2} width="0.6" height="1.2" fill={INK} />
          <rect x={RWY_END - 0.6} y={GROUND - 1.2} width="0.6" height="1.2" fill={INK} />
          {/* Tyre smoke, hidden until a touchdown puffs it */}
          <g ref={smokeRef} fill={INK_FAINT}>
            {PUFFS.map((_, i) => (
              <circle key={i} cx="0" cy={GROUND} r="0" opacity="0" />
            ))}
          </g>
          <g ref={planeRef} fill={INK}>
            {AIRLINER.map((d) => (
              <path key={d} d={d} />
            ))}
            <circle cx="0" cy="-0.55" r="0.55" />
            <circle cx="6.35" cy="-0.5" r="0.5" />
          </g>
        </svg>
        <p
          ref={markRef}
          className="pointer-events-none absolute inset-x-0 top-3 text-center font-mono text-xs uppercase tracking-[0.04em]"
          style={{ opacity: 0 }}
          aria-live="polite"
        />
      </div>

      <div className="mt-3">
        <p className="flex items-baseline justify-between text-xs font-medium text-ink-muted">
          <span>Sink rate</span>
          <span ref={sinkRef} className="tabular font-mono" />
        </p>
        <div className="relative mt-1 h-2.5 overflow-hidden rounded-sm bg-cloud-200">
          <div className="absolute inset-y-0 left-0 bg-jade/25" style={{ width: `${(p.hard / METER_MAX) * 100}%` }} />
          <div ref={needleRef} className="absolute inset-y-0 w-[3px] -translate-x-1/2 bg-ink" />
        </div>
      </div>
    </div>
  );
}
