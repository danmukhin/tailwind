import gsap from 'gsap';
import { useEffect, useRef, useState } from 'react';
import { gameSfx } from '../lib/gameSound.ts';
import { JADE, INK, PLANE_PATH, SCOPE_BG, SCOPE_LINE, SKY_200 } from '../lib/format.ts';
import { DRIFT_SECONDS, judgeTap, lockRules, polar, SPEEDUP, wedgePath } from '../lib/radarLock.ts';
import type { MiniGameProps } from './index.ts';
import { gamePace } from '../lib/gamePace.ts';

const R = 92;
const TRAIL_DEG = 36;

/**
 * Radar lock on its own, for practice: the same rules as in a real catch (`lockRules`). Tap (or
 * press Space) while the sweep is inside the green zone; after each lock the sweep reverses and
 * speeds up a little.
 */
export function RadarGame({ tier, wobbled, onMiss, onWin }: MiniGameProps) {
  const rules = lockRules(tier, wobbled);
  // A new layout every game, like a real catch: the sweep starts at least 90° from the target and
  // turns either way.
  const [target] = useState(() => {
    const bearing = Math.random() * 360;
    return { bearing, dist: 0.45 + Math.random() * 0.35, sweepStart: (bearing + 90 + Math.random() * 180) % 360, dir: (Math.random() < 0.5 ? 1 : -1) as 1 | -1 };
  });
  const [locks, setLocks] = useState(0);
  const [dir, setDir] = useState<1 | -1>(target.dir);
  const svgRef = useRef<SVGSVGElement>(null);
  const sweepRef = useRef<SVGGElement>(null);
  const zoneRef = useRef<SVGGElement>(null);
  const fillRef = useRef<SVGPathElement>(null);
  const ringRef = useRef<SVGRectElement>(null);
  const g = useRef({ sweep: { deg: target.sweepStart }, drift: { deg: 0 }, dir: target.dir, seconds: rules.sweepSeconds, locks: 0, busy: false, done: false, inZone: false });
  const tweens = useRef<gsap.core.Tween[]>([]);
  const cb = useRef({ onMiss, onWin });
  cb.current = { onMiss, onWin };

  const center = () => target.bearing + g.current.drift.deg;

  const start = () => {
    const s = g.current;
    tweens.current[0]?.kill();
    tweens.current[0] = gsap.to(s.sweep, {
      deg: `+=${360 * s.dir}`,
      duration: s.seconds / gamePace(),
      ease: 'none',
      repeat: -1,
      onUpdate: () => {
        const deg = ((s.sweep.deg % 360) + 360) % 360;
        const inZone = judgeTap(deg, center(), rules.zoneDeg, s.dir) === 'hit';
        sweepRef.current?.setAttribute('transform', `rotate(${deg.toFixed(2)})`);
        fillRef.current?.setAttribute('fill-opacity', inZone ? '0.5' : '0.14');
        // A soft blip as the zone lights up, once per pass.
        if (inZone && !s.inZone) gameSfx.beep(1320, 0.05, 0.04);
        s.inZone = inZone;
      },
    });
  };

  useEffect(() => {
    zoneRef.current?.setAttribute('transform', `rotate(${center().toFixed(2)})`);
    start();
    if (rules.driftDeg) {
      tweens.current[1] = gsap.fromTo(
        g.current.drift,
        { deg: -rules.driftDeg },
        {
          deg: rules.driftDeg,
          duration: DRIFT_SECONDS / gamePace(),
          ease: 'sine.inOut',
          yoyo: true,
          repeat: -1,
          onUpdate: () => zoneRef.current?.setAttribute('transform', `rotate(${center().toFixed(2)})`),
        },
      );
    }
    return () => tweens.current.forEach((t) => t?.kill());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tap = () => {
    const s = g.current;
    if (s.busy || s.done) return;
    const deg = ((s.sweep.deg % 360) + 360) % 360;
    if (judgeTap(deg, center(), rules.zoneDeg, s.dir) === 'hit') {
      s.locks += 1;
      setLocks(s.locks);
      // The host plays the win sound on the last lock; the ones before climb.
      if (s.locks < rules.locks) gameSfx.hit(s.locks * 2);
      gsap.fromTo(ringRef.current, { scale: 2.4, opacity: 1, transformOrigin: '50% 50%' }, { scale: 1, opacity: 0, duration: 0.4, ease: 'power3.in' });
      if (s.locks >= rules.locks) {
        s.done = true;
        tweens.current.forEach((t) => t?.kill());
        cb.current.onWin();
        return;
      }
      s.busy = true;
      tweens.current[0]?.pause();
      gsap.delayedCall(0.35, () => {
        s.busy = false;
        s.dir = s.dir === 1 ? -1 : 1;
        s.seconds *= SPEEDUP;
        setDir(s.dir);
        start();
      });
      return;
    }
    gsap.fromTo(svgRef.current, { x: 0 }, { keyframes: { x: [-8, 7, -5, 3, 0] }, duration: 0.3, ease: 'none' });
    cb.current.onMiss();
  };

  const tapRef = useRef(tap);
  tapRef.current = tap;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ') {
        e.preventDefault();
        tapRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const pos = polar(target.dist * R, target.bearing);
  return (
    <div className="flex size-full flex-col p-3">
      <svg
        ref={svgRef}
        viewBox="-100 -100 200 200"
        className="min-h-0 w-full flex-1 cursor-crosshair touch-manipulation select-none"
        onPointerDown={(e) => {
          e.preventDefault();
          tap();
        }}
        role="button"
        aria-label="Radar. Tap or press Space when the sweep is inside the green zone."
      >
        <circle r={R} fill={SCOPE_BG} stroke={SCOPE_LINE} strokeWidth="1" />
        <circle r={R * 0.66} fill="none" stroke={SCOPE_LINE} strokeWidth="0.6" />
        <circle r={R * 0.33} fill="none" stroke={SCOPE_LINE} strokeWidth="0.6" />
        <g ref={zoneRef}>
          <path ref={fillRef} d={wedgePath(R, -rules.zoneDeg / 2, rules.zoneDeg / 2)} fill={JADE} fillOpacity="0.14" stroke={JADE} strokeOpacity="0.7" strokeWidth="0.7" />
        </g>
        <g ref={sweepRef} transform={`rotate(${target.sweepStart.toFixed(2)})`}>
          <path d={dir === 1 ? wedgePath(R, -TRAIL_DEG, 0) : wedgePath(R, 0, TRAIL_DEG)} fill={INK} fillOpacity="0.07" />
          <line x1="0" y1="0" x2="0" y2={-R} stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
        </g>
        <g transform={`translate(${pos.x.toFixed(2)} ${pos.y.toFixed(2)})`}>
          <rect ref={ringRef} x="-7" y="-7" width="14" height="14" rx="2" fill="none" stroke={JADE} strokeWidth="1.4" opacity="0" />
          <path d={PLANE_PATH} transform="translate(-6 -6) scale(0.5)" fill={INK} />
        </g>
        <circle r="2.4" fill={INK} />
      </svg>
      <p className="mt-1 text-center text-sm text-ink-muted">
        Locks {locks} of {rules.locks}. Tap the scope<span className="hidden [@media(hover:hover)_and_(pointer:fine)]:inline"> or press Space</span>.
      </p>
    </div>
  );
}
