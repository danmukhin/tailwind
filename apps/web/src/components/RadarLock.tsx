import { useGSAP } from '@gsap/react';
import { CATCH_RADIUS_KM, type NearbyAircraft } from '@tw/shared';
import gsap from 'gsap';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { catchPlane } from '../lib/catches.ts';
import { AERO, INK, MAGENTA, PLANE_PATH, TIER_HEX } from '../lib/format.ts';
import {
  CLEAN_BONUS,
  DRIFT_SECONDS,
  judgeTap,
  LOCK_RULES,
  MAX_MISSES,
  polar,
  SPEEDUP,
  wedgePath,
} from '../lib/radarLock.ts';
import { useSpot } from '../lib/spot.tsx';
import { RarityMark } from './RarityMark.tsx';

gsap.registerPlugin(useGSAP);

type Phase = 'intro' | 'playing' | 'won' | 'lost';

interface RadarLockProps {
  plane: NearbyAircraft;
  onClose: () => void;
  onCaught: (xp: number) => void;
}

const R = 92; // radar radius in SVG units
const TRAIL_DEG = 36;
const PROMPT = 'Tap when the sweep is inside the magenta zone.';

/**
 * Catch mini-game. GSAP tweens plain objects for the sweep angle and the zone drift;
 * a tap reads both and judges hit / early / late. Difficulty comes from LOCK_RULES by rarity.
 */
export function RadarLock({ plane, onClose, onCaught }: RadarLockProps) {
  const { spot } = useSpot();
  const rules = LOCK_RULES[plane.tier];
  const reduceMotion = useRef(window.matchMedia('(prefers-reduced-motion: reduce)').matches).current;
  const startSeconds = rules.sweepSeconds * (reduceMotion ? 1.4 : 1);

  const [phase, setPhase] = useState<Phase>('intro');
  const [locks, setLocks] = useState(0);
  const [misses, setMisses] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [message, setMessage] = useState(PROMPT);
  const [earnedXp, setEarnedXp] = useState(0);

  const rootRef = useRef<HTMLDivElement>(null);
  const radarRef = useRef<SVGSVGElement>(null);
  const sweepRef = useRef<SVGGElement>(null);
  const zoneRef = useRef<SVGGElement>(null);
  const zoneFillRef = useRef<SVGPathElement>(null);
  const bracketsRef = useRef<SVGGElement>(null);
  const lockRingRef = useRef<SVGRectElement>(null);
  const xpRef = useRef<HTMLSpanElement>(null);

  // Mutable game state read inside GSAP callbacks (no re-render per frame).
  const game = useRef({
    sweep: { deg: 0 },
    drift: { deg: 0 },
    sweepTween: null as gsap.core.Tween | null,
    driftTween: null as gsap.core.Tween | null,
    dir: 1 as 1 | -1,
    seconds: startSeconds,
    locks: 0,
    misses: 0,
    busy: false,
  });

  const rangeKm = Math.max(CATCH_RADIUS_KM * 1.6, plane.distanceKm * 1.5);
  const target = polar((plane.distanceKm / rangeKm) * R, plane.bearingDeg);
  // Zone is drawn around north and rotated into place, so drift is just extra rotation.
  const zonePath = wedgePath(R, -rules.zoneDeg / 2, rules.zoneDeg / 2);
  const trail = dir === 1 ? wedgePath(R, -TRAIL_DEG, 0) : wedgePath(R, 0, TRAIL_DEG);
  const tierColor = plane.tier === 'common' ? INK : TIER_HEX[plane.tier];

  const zoneCenter = () => plane.bearingDeg + game.current.drift.deg;
  const placeZone = () => zoneRef.current?.setAttribute('transform', `rotate(${zoneCenter().toFixed(2)})`);

  const { contextSafe } = useGSAP(
    () => {
      placeZone();
      const tl = gsap.timeline({
        defaults: { ease: 'power2.out', duration: reduceMotion ? 0.01 : 0.3 },
        onComplete: () => {
          setPhase('playing');
          startSweep();
          startDrift();
        },
      });
      tl.from('[data-anim=backdrop]', { opacity: 0 })
        .from('[data-anim=panel]', { y: 20, opacity: 0 }, '<0.05')
        .from('[data-anim=ring]', { scale: 0, svgOrigin: '0 0', stagger: 0.05 }, '-=0.1')
        .from('[data-anim=target]', { scale: 0, transformOrigin: '50% 50%', ease: 'back.out(3)' }, '-=0.1')
        .from(zoneRef.current, { opacity: 0 }, '<');

      return () => {
        game.current.sweepTween?.kill();
        game.current.driftTween?.kill();
      };
    },
    { scope: rootRef },
  );

  /** (Re)start the sweep in the current direction and speed. */
  const startSweep = contextSafe(() => {
    const g = game.current;
    g.sweepTween?.kill();
    g.sweepTween = gsap.to(g.sweep, {
      deg: `+=${360 * g.dir}`,
      duration: g.seconds,
      ease: 'none',
      repeat: -1,
      onUpdate: () => {
        const deg = ((g.sweep.deg % 360) + 360) % 360;
        sweepRef.current?.setAttribute('transform', `rotate(${deg.toFixed(2)})`);
        const inside = judgeTap(deg, zoneCenter(), rules.zoneDeg, g.dir) === 'hit';
        zoneFillRef.current?.setAttribute('fill-opacity', inside ? '0.45' : '0.15');
      },
    });
  });

  /** Epic and Legendary: the zone swings back and forth around the plane. */
  const startDrift = contextSafe(() => {
    const g = game.current;
    if (!rules.driftDeg || reduceMotion) return;
    g.driftTween?.kill();
    g.driftTween = gsap.fromTo(
      g.drift,
      { deg: -rules.driftDeg },
      { deg: rules.driftDeg, duration: DRIFT_SECONDS, ease: 'sine.inOut', yoyo: true, repeat: -1, onUpdate: placeZone },
    );
  });

  const onTap = contextSafe(() => {
    const g = game.current;
    if (phase !== 'playing' || g.busy) return;
    const deg = ((g.sweep.deg % 360) + 360) % 360;
    const result = judgeTap(deg, zoneCenter(), rules.zoneDeg, g.dir);

    if (result === 'hit') {
      g.locks += 1;
      setLocks(g.locks);
      gsap.fromTo(
        lockRingRef.current,
        { scale: 2.4, opacity: 1, transformOrigin: '50% 50%' },
        { scale: 1, opacity: 0, duration: reduceMotion ? 0.01 : 0.4, ease: 'power3.in' },
      );
      if (g.locks >= rules.locks) return win();

      const left = rules.locks - g.locks;
      setMessage(`Locked. ${left} more. The sweep reverses.`);
      g.busy = true;
      g.sweepTween?.pause();
      gsap.delayedCall(0.35, () => {
        g.busy = false;
        g.dir = g.dir === 1 ? -1 : 1;
        g.seconds *= SPEEDUP;
        setDir(g.dir);
        startSweep();
      });
      return;
    }

    g.misses += 1;
    setMisses(g.misses);
    if (!reduceMotion) {
      gsap.fromTo(radarRef.current, { x: 0 }, { keyframes: { x: [-8, 7, -5, 3, 0] }, duration: 0.3, ease: 'none' });
    }
    if (g.misses >= MAX_MISSES) return lose();
    setMessage(result === 'early' ? 'Early. Wait for the sweep to reach the zone.' : 'Late. Try on the next pass.');
  });

  const win = contextSafe(() => {
    const g = game.current;
    g.sweepTween?.kill();
    g.driftTween?.kill();
    const xp = Math.round(plane.xp * (g.misses === 0 ? CLEAN_BONUS : 1));
    setEarnedXp(xp);
    catchPlane(plane, spot.isRemote, xp);
    setMessage('Locked on.');

    gsap
      .timeline({
        defaults: { ease: 'power3.out', duration: reduceMotion ? 0.01 : 0.4 },
        onComplete: () => setPhase('won'),
      })
      .to([sweepRef.current, zoneRef.current], { opacity: 0, duration: 0.2 })
      .fromTo(bracketsRef.current, { scale: 2.6, opacity: 0, transformOrigin: '50% 50%' }, { scale: 1, opacity: 1 }, '<');
  });

  const lose = contextSafe(() => {
    game.current.sweepTween?.kill();
    game.current.driftTween?.kill();
    setPhase('lost');
    setMessage('Lost contact. The plane is still in range.');
  });

  const retry = contextSafe(() => {
    const g = game.current;
    Object.assign(g, { locks: 0, misses: 0, dir: 1, busy: false, seconds: startSeconds });
    g.sweep.deg = 0;
    setLocks(0);
    setMisses(0);
    setDir(1);
    setMessage(PROMPT);
    setPhase('playing');
    startSweep();
    startDrift();
  });

  // Result: XP counts up, then the strip shows the catch.
  useGSAP(
    () => {
      if (phase !== 'won') return;
      gsap.from('[data-anim=result]', { y: 12, opacity: 0, duration: 0.3, ease: 'power2.out' });
      const counter = { v: 0 };
      gsap.to(counter, {
        v: earnedXp,
        duration: reduceMotion ? 0.01 : 0.8,
        ease: 'power2.out',
        onUpdate: () => {
          if (xpRef.current) xpRef.current.textContent = `+${Math.round(counter.v)} XP`;
        },
        onComplete: () => {
          if (xpRef.current) xpRef.current.textContent = `+${earnedXp} XP`;
          onCaught(earnedXp);
        },
      });
    },
    { scope: rootRef, dependencies: [phase] },
  );

  // Keyboard: Space/Enter to lock, Escape to close.
  const tapRef = useRef(onTap);
  tapRef.current = onTap;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        tapRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div ref={rootRef} className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal aria-label={`Catch ${plane.callsign}`}>
      <div data-anim="backdrop" className="absolute inset-0 bg-black/55" onClick={onClose} />

      <div data-anim="panel" className="relative w-full max-w-[440px] border-2 border-ink bg-paper">
        <div className="flex items-start justify-between gap-4 border-b-2 border-ink bg-white px-4 py-3">
          <div className="min-w-0">
            <p className="font-mono text-[15px] font-semibold">{plane.callsign}</p>
            <p className="truncate text-ink-2">
              {plane.airlineName ?? plane.airlineIcao} {plane.typeCode ? plane.typeName : ''}
            </p>
          </div>
          <button onClick={onClose} className="px-2 py-1 text-sm font-semibold underline-offset-2 hover:underline">
            Close
          </button>
        </div>

        <div className="flex items-baseline justify-between gap-3 px-4 pt-3 text-sm">
          <RarityMark tier={plane.tier} />
          <span className="text-right text-ink-2">{rules.summary}</span>
        </div>

        <svg
          ref={radarRef}
          viewBox="-100 -100 200 200"
          className="mx-auto mt-2 block w-full max-w-[380px] cursor-crosshair touch-manipulation select-none px-4"
          onPointerDown={(e) => {
            e.preventDefault();
            onTap();
          }}
          role="button"
          aria-label="Radar. Tap when the sweep is inside the magenta zone."
        >
          <circle data-anim="ring" r={R} fill="#FFFFFF" stroke={AERO} strokeWidth="1.2" />
          <circle data-anim="ring" r={R * 0.66} fill="none" stroke={AERO} strokeWidth="0.6" />
          <circle data-anim="ring" r={R * 0.33} fill="none" stroke={AERO} strokeWidth="0.6" />
          <text x="0" y={-R + 9} textAnchor="middle" fill={AERO} fontSize="7" fontWeight="700">
            N
          </text>

          <g ref={zoneRef}>
            <path ref={zoneFillRef} d={zonePath} fill={MAGENTA} fillOpacity="0.15" stroke={MAGENTA} strokeWidth="0.8" />
          </g>

          <g ref={sweepRef}>
            <path d={trail} fill={INK} fillOpacity="0.07" />
            <line x1="0" y1="0" x2="0" y2={-R} stroke={INK} strokeWidth="1.6" />
          </g>

          <g transform={`translate(${target.x.toFixed(2)} ${target.y.toFixed(2)})`}>
            <rect ref={lockRingRef} x="-7" y="-7" width="14" height="14" fill="none" stroke={MAGENTA} strokeWidth="1.5" opacity="0" />
            <g data-anim="target">
              <path d={PLANE_PATH} transform={`rotate(${plane.trackDeg ?? 0}) translate(-6 -6) scale(0.5)`} fill={tierColor} />
            </g>
            <g ref={bracketsRef} opacity="0" stroke={MAGENTA} strokeWidth="1.8" fill="none">
              <path d="M-13 -7 V-13 H-7" />
              <path d="M7 -13 H13 V-7" />
              <path d="M13 7 V13 H7" />
              <path d="M-7 13 H-13 V7" />
            </g>
          </g>

          <circle r="2.6" fill={INK} />
        </svg>

        {phase === 'won' ? (
          <div data-anim="result" className="mt-2 border-t-2 border-ink bg-white px-4 py-4">
            <p className="display text-3xl font-extrabold">Caught</p>
            <p className="mt-1">
              <span ref={xpRef} className="tabular font-semibold">
                +0 XP
              </span>
              {misses === 0 && <span className="text-ink-2">, including the no-miss bonus</span>}
            </p>
            <button onClick={onClose} className="mt-4 w-full bg-ink py-3 font-semibold text-white hover:bg-ink-2">
              Back to the scope
            </button>
          </div>
        ) : (
          <div className="mt-2 border-t-2 border-ink bg-white px-4 py-4">
            <div className="flex items-center justify-between text-sm">
              <Tally label="Locks" count={rules.locks} filled={locks} color={MAGENTA} />
              <Tally label="Misses" count={MAX_MISSES} filled={misses} color={INK} />
            </div>
            <p className="mt-3 min-h-[1.5rem]" aria-live="polite">
              {message}
            </p>
            {phase === 'lost' ? (
              <button onClick={retry} className="mt-3 w-full bg-magenta py-3 font-semibold text-white hover:bg-magenta-dark">
                Try again
              </button>
            ) : (
              <button
                onClick={onTap}
                disabled={phase !== 'playing'}
                className="mt-3 w-full bg-magenta py-3 font-semibold text-white transition-colors hover:bg-magenta-dark disabled:opacity-50"
              >
                Lock on <span className="font-normal opacity-80">(Space)</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

function Tally({ label, count, filled, color }: { label: string; count: number; filled: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      {label}
      <span className="flex gap-1">
        {Array.from({ length: count }, (_, i) => (
          <span
            key={i}
            className="size-3.5 border-2 transition-colors"
            style={{ borderColor: color, backgroundColor: i < filled ? color : 'transparent' }}
          />
        ))}
      </span>
    </div>
  );
}
