import { useGSAP } from '@gsap/react';
import { CATCH_RADIUS_KM, type CatchXp, type NearbyAircraft } from '@tw/shared';
import gsap from 'gsap';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { catchPlane } from '../lib/catches.ts';
import { CORAL, INK, PLANE_PATH, SKY_200, TIER_HEX } from '../lib/format.ts';
import { submitCatch } from '../lib/pilot.ts';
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
  /** XP on offer after fair-catch rules; the no-miss bonus multiplies this. */
  reward: CatchXp;
  onClose: () => void;
  onCaught: (xp: number) => void;
}

const R = 92; // radar radius in SVG units
const TRAIL_DEG = 36;
const PROMPT = 'Tap when the sweep is inside the coral zone.';

/**
 * Catch mini-game. GSAP tweens plain objects for the sweep angle and the zone drift;
 * a tap reads both and judges hit / early / late. Difficulty comes from LOCK_RULES by rarity.
 */
export function RadarLock({ plane, reward, onClose, onCaught }: RadarLockProps) {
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
  const [sync, setSync] = useState<'pending' | 'counted' | string>('pending');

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
  const tierColor = TIER_HEX[plane.tier];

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
        zoneFillRef.current?.setAttribute('fill-opacity', inside ? '0.5' : '0.14');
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
    const xp = Math.round(reward.xp * (g.misses === 0 ? CLEAN_BONUS : 1));
    setEarnedXp(xp);
    catchPlane(plane, spot.isRemote, xp);
    void submitCatch({ hex: plane.hex, lat: spot.lat, lon: spot.lon, isRemote: spot.isRemote, xp }).then((r) =>
      setSync(r.ok ? 'counted' : (r.error ?? 'Not counted on the leaderboard.')),
    );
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
      <div data-anim="backdrop" className="absolute inset-0 bg-ink/30 backdrop-blur-sm" onClick={onClose} />

      <div data-anim="panel" className="relative w-full max-w-[420px] overflow-hidden rounded-xl bg-white">
        <div className="flex items-start justify-between gap-4 px-5 pt-5">
          <div className="min-w-0">
            <RarityMark tier={plane.tier} />
            <h2 className="mt-1 truncate text-xl font-semibold">
              {plane.airlineName ?? plane.callsign} {plane.typeCode ? plane.typeName : ''}
            </h2>
            <p className="mt-0.5 text-sm text-ink-muted">{rules.summary}</p>
          </div>
          <button onClick={onClose} className="rounded-md px-2 py-1 text-sm text-ink-muted hover:bg-cloud-100 hover:text-ink">
            Close
          </button>
        </div>

        <svg
          ref={radarRef}
          viewBox="-100 -100 200 200"
          className="mx-auto mt-3 block w-full max-w-[360px] cursor-crosshair touch-manipulation select-none px-5"
          onPointerDown={(e) => {
            e.preventDefault();
            onTap();
          }}
          role="button"
          aria-label="Radar. Tap when the sweep is inside the coral zone."
        >
          <circle data-anim="ring" r={R} fill="#FFFFFF" />
          <circle data-anim="ring" r={R} fill="none" stroke={SKY_200} strokeWidth="1" />
          <circle data-anim="ring" r={R * 0.66} fill="none" stroke={SKY_200} strokeWidth="0.6" />
          <circle data-anim="ring" r={R * 0.33} fill="none" stroke={SKY_200} strokeWidth="0.6" />

          <g ref={zoneRef}>
            <path ref={zoneFillRef} d={zonePath} fill={CORAL} fillOpacity="0.14" stroke={CORAL} strokeOpacity="0.7" strokeWidth="0.7" />
          </g>

          <g ref={sweepRef}>
            <path d={trail} fill={INK} fillOpacity="0.07" />
            <line x1="0" y1="0" x2="0" y2={-R} stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
          </g>

          <g transform={`translate(${target.x.toFixed(2)} ${target.y.toFixed(2)})`}>
            <rect ref={lockRingRef} x="-7" y="-7" width="14" height="14" rx="2" fill="none" stroke={CORAL} strokeWidth="1.4" opacity="0" />
            <g data-anim="target">
              <path
                d={PLANE_PATH}
                transform={`rotate(${plane.trackDeg ?? 0}) translate(-6 -6) scale(0.5)`}
                fill={tierColor}
                style={{ filter: `drop-shadow(0 0 3px ${tierColor})` }}
              />
            </g>
            <g ref={bracketsRef} opacity="0" stroke={CORAL} strokeWidth="1.6" fill="none" strokeLinecap="round">
              <path d="M-13 -7 V-13 H-7" />
              <path d="M7 -13 H13 V-7" />
              <path d="M13 7 V13 H7" />
              <path d="M-7 13 H-13 V7" />
            </g>
          </g>

          <circle r="2.4" fill={INK} />
        </svg>

        {phase === 'won' ? (
          <div data-anim="result" className="px-5 pb-5 pt-3">
            <p className="text-2xl font-semibold">Caught</p>
            <p className="mt-1 text-ink-muted">
              <span ref={xpRef} className="tabular font-display font-semibold text-coral-dark">
                +0 XP
              </span>
              {misses === 0 && <span>, with the no-miss bonus</span>}
            </p>
            <p className="mt-1 text-sm text-ink-muted">
              {sync === 'pending' ? 'Sending to the leaderboard…' : sync === 'counted' ? 'Counted on the leaderboard.' : sync}
            </p>
            <button onClick={onClose} className="mt-4 w-full rounded-md bg-cloud-100 py-3 font-medium hover:bg-cloud-100">
              Back to the scope
            </button>
          </div>
        ) : (
          <div className="px-5 pb-5 pt-3">
            <div className="flex items-center justify-between text-sm text-ink-muted">
              <Tally label="Locks" count={rules.locks} filled={locks} color={CORAL} />
              <Tally label="Misses" count={MAX_MISSES} filled={misses} color={INK} />
            </div>
            <p className="mt-3 min-h-[1.5rem] text-ink" aria-live="polite">
              {message}
            </p>
            {phase === 'lost' ? (
              <button onClick={retry} className="mt-3 w-full rounded-md bg-coral py-3 font-display font-semibold text-ink hover:bg-coral-dark">
                Try again
              </button>
            ) : (
              <button
                onClick={onTap}
                disabled={phase !== 'playing'}
                className="mt-3 w-full rounded-md bg-coral py-3 font-display font-semibold text-ink transition-colors hover:bg-coral-dark disabled:opacity-40"
              >
                Lock on <span className="font-sans font-normal opacity-70">(Space)</span>
              </button>
            )}
            <p className="mt-2 text-center text-xs text-ink-faint">
              Worth {reward.xp} XP, or {Math.round(reward.xp * CLEAN_BONUS)} XP with no misses
            </p>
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
            className="size-3 rounded-sm border transition-colors"
            style={{ borderColor: color, backgroundColor: i < filled ? color : 'transparent' }}
          />
        ))}
      </span>
    </div>
  );
}
