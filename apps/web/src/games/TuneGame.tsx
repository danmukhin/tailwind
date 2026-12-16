import gsap from 'gsap';
import { useEffect, useRef } from 'react';
import { gameLoop, gameSfx } from '../lib/gameSound.ts';
import { tuneRules, TUNE_LIMIT_S, type MiniGameProps } from './index.ts';
import { gamePace } from '../lib/gamePace.ts';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const POINTS = 64;

/**
 * Tune in. A jade band drifts along the dial; keep the needle inside it and the lock meter
 * fills. Drift out and it drains. The waveform above goes from static to a clean signal the
 * closer you are. A miss: the meter drains to empty after you'd got going, or time runs out.
 */
export function TuneGame({ tier, wobbled, onMiss, onWin }: MiniGameProps) {
  const p = tuneRules(tier, wobbled);
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const bandRef = useRef<HTMLDivElement>(null);
  const needleRef = useRef<HTMLDivElement>(null);
  const meterRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLDivElement>(null);
  const waveRef = useRef<SVGPathElement>(null);
  const stateRef = useRef({ needle: 0.15, keys: 0, t: 0, phase: Math.random() * Math.PI * 2, meter: 0, armed: false, elapsed: 0, done: false, dragging: false, chimes: 0 });
  const cb = useRef({ onMiss, onWin });
  cb.current = { onMiss, onWin };

  useEffect(() => {
    const shake = () => gsap.fromTo(rootRef.current, { x: 0 }, { keyframes: { x: [-7, 6, -4, 2, 0] }, duration: 0.3, ease: 'none' });
    // Like a radio: static that fades away as you tune in, following the waveform.
    const staticLoop = gameLoop('hiss', 0.5);
    const stopSound = () => staticLoop.stop();
    const tick = (_time: number, deltaMs: number) => {
      const g = stateRef.current;
      if (g.done) return;
      const dt = Math.min(0.05, deltaMs / 1000) * gamePace();
      g.t += dt;
      g.elapsed += dt;
      g.needle = clamp(g.needle + g.keys * 0.9 * dt, 0, 1);
      // Two sines make the drift feel alive without being random jitter.
      const center = clamp(0.5 + 0.3 * Math.sin(g.t * p.speed + g.phase) + 0.1 * Math.sin(g.t * p.speed * 2.3 + 1), p.band / 2, 1 - p.band / 2);
      const dist = Math.abs(g.needle - center);
      const inBand = dist <= p.band / 2;
      // Drifting out drains the meter a little slower than holding fills it (eased 2026-12-11).
      g.meter = clamp(g.meter + (inBand ? dt / p.hold : -dt / (p.hold * 1.25)), 0, 1);
      if (g.meter >= 0.3) g.armed = true;
      // A rising note as the lock passes a quarter, half and three quarters. Drifting back well
      // below a mark lets it chime again, so hovering on the line doesn't chatter.
      if (g.chimes < 3 && g.meter >= (g.chimes + 1) * 0.25) {
        g.chimes += 1;
        gameSfx.hit(g.chimes * 2);
      } else if (g.chimes > 0 && g.meter < g.chimes * 0.25 - 0.12) g.chimes -= 1;
      staticLoop.set(clamp(dist / 0.3, 0, 1) * 0.7);
      if (g.armed && g.meter === 0) {
        g.armed = false;
        shake();
        cb.current.onMiss();
      }
      if (g.elapsed >= TUNE_LIMIT_S) {
        g.elapsed = 0;
        g.meter = 0;
        g.armed = false;
        shake();
        cb.current.onMiss();
      }
      if (g.meter >= 1) {
        g.done = true;
        stopSound();
        gsap.fromTo(meterRef.current, { opacity: 0.4 }, { opacity: 1, duration: 0.12, yoyo: true, repeat: 3 });
        cb.current.onWin();
      }

      // Draw.
      if (bandRef.current) {
        bandRef.current.style.left = `${(center - p.band / 2) * 100}%`;
        bandRef.current.style.width = `${p.band * 100}%`;
        bandRef.current.dataset.on = inBand ? '1' : '';
      }
      if (needleRef.current) needleRef.current.style.left = `${g.needle * 100}%`;
      if (meterRef.current) meterRef.current.style.transform = `scaleX(${g.meter})`;
      if (timeRef.current) timeRef.current.style.transform = `scaleX(${1 - g.elapsed / TUNE_LIMIT_S})`;
      if (waveRef.current) {
        const noise = clamp(dist / 0.3, 0, 1);
        let d = '';
        for (let i = 0; i <= POINTS; i++) {
          const x = (i / POINTS) * 200;
          const y = 30 + Math.sin(i * 0.45 + g.t * 9) * 13 * (1 - noise * 0.7) + (Math.random() - 0.5) * 26 * noise;
          d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
        }
        waveRef.current.setAttribute('d', d);
        waveRef.current.setAttribute('stroke-opacity', String(0.35 + 0.65 * (1 - noise)));
      }
    };
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      stopSound();
    };
  }, [p]);

  // Keyboard: hold ← → to move the needle.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        stateRef.current.keys = e.key === 'ArrowLeft' ? -1 : 1;
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') stateRef.current.keys = 0;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  const setFromPointer = (clientX: number) => {
    const r = trackRef.current?.getBoundingClientRect();
    if (r) stateRef.current.needle = clamp((clientX - r.left) / r.width, 0, 1);
  };

  return (
    <div ref={rootRef} className="flex size-full flex-col gap-4 p-4">
      <div className="flex min-h-0 flex-1 flex-col">
        <p className="text-xs font-medium text-ink-muted">Signal</p>
        <svg viewBox="0 0 200 60" preserveAspectRatio="none" className="mt-1 min-h-0 w-full flex-1 rounded-md bg-cloud-100" aria-hidden>
          <path ref={waveRef} fill="none" stroke="#1E2A4A" strokeWidth="1.6" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>

      <div>
        <p className="text-xs font-medium text-ink-muted">Dial</p>
        <div
          ref={trackRef}
          role="slider"
          tabIndex={0}
          aria-label="Tuning needle. Use the left and right arrow keys."
          aria-valuemin={0}
          aria-valuemax={100}
          className="relative mt-1 h-16 cursor-ew-resize touch-none select-none overflow-hidden rounded-md bg-cloud-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            stateRef.current.dragging = true;
            if (!stateRef.current.done) gameSfx.tap(0.8);
            setFromPointer(e.clientX);
          }}
          onPointerMove={(e) => stateRef.current.dragging && setFromPointer(e.clientX)}
          onPointerUp={() => (stateRef.current.dragging = false)}
        >
          {/* Dial ticks */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-3 justify-between px-1" aria-hidden>
            {Array.from({ length: 21 }, (_, i) => (
              <span key={i} className={`w-px bg-ink/25 ${i % 5 === 0 ? 'h-3' : 'h-1.5'}`} />
            ))}
          </div>
          <div
            ref={bandRef}
            className="absolute inset-y-0 border-x-2 border-jade bg-jade/20 transition-colors data-[on='1']:bg-jade/45"
            aria-hidden
          />
          <div ref={needleRef} className="absolute inset-y-0 w-[3px] -translate-x-1/2 bg-ink" aria-hidden>
            <span className="absolute -top-0 left-1/2 size-3 -translate-x-1/2 rounded-full bg-ink" />
          </div>
        </div>
      </div>

      <div>
        <p className="text-xs font-medium text-ink-muted">Lock</p>
        <div className="mt-1 h-2.5 overflow-hidden rounded-sm bg-cloud-200">
          <div ref={meterRef} className="h-full origin-left bg-jade-dark" style={{ transform: 'scaleX(0)' }} />
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-sm bg-cloud-200" title="Time left">
          <div ref={timeRef} className="h-full origin-left bg-ink/40" />
        </div>
      </div>
    </div>
  );
}
