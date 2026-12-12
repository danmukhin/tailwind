import gsap from 'gsap';
import { useEffect, useRef, useState } from 'react';
import { gameSfx } from '../lib/gameSound.ts';
import { WAYPOINTS, type MiniGameProps } from './index.ts';

interface Pt {
  x: number;
  y: number;
}

/** Random points inside the square, kept apart so each one is easy to hit. */
function layout(count: number): Pt[] {
  const pts: Pt[] = [];
  for (let tries = 0; pts.length < count && tries < 500; tries++) {
    const p = { x: 0.12 + Math.random() * 0.76, y: 0.12 + Math.random() * 0.76 };
    if (pts.every((q) => Math.hypot(q.x - p.x, q.y - p.y) > 0.22)) pts.push(p);
  }
  return pts;
}

/**
 * Waypoints. Numbered points scattered on a chart; tap them in order before the clock runs out.
 * A wrong tap is a miss. Running out of time is a miss too, and brings a fresh set of points.
 * From rare up the points drift, further on rarer planes.
 */
export function WaypointsGame({ tier, onMiss, onWin }: MiniGameProps) {
  const p = WAYPOINTS[tier];
  const [round, setRound] = useState(0);
  const [pts, setPts] = useState(() => layout(p.count));
  const [next, setNext] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const lineRef = useRef<SVGPolylineElement>(null);
  /** `ticks`: how many of the last-seconds warning ticks have played this round. */
  const clock = useRef({ elapsed: 0, t: 0, done: false, ticks: 0 });
  const cb = useRef({ onMiss, onWin });
  cb.current = { onMiss, onWin };
  const nextRef = useRef(next);
  nextRef.current = next;

  const shake = (el: Element | null) => el && gsap.fromTo(el, { x: 0 }, { keyframes: { x: [-6, 5, -3, 2, 0] }, duration: 0.28, ease: 'none' });

  useEffect(() => {
    clock.current.elapsed = 0;
    clock.current.ticks = 0;
    const tick = (_time: number, deltaMs: number) => {
      const c = clock.current;
      if (c.done) return;
      const dt = Math.min(0.05, deltaMs / 1000);
      c.elapsed += dt;
      c.t += dt;
      // A quiet clock tick for each of the last three seconds.
      const warn = Math.floor(c.elapsed - (p.seconds - 3));
      if (warn >= 0 && warn < 3 && warn >= c.ticks) {
        c.ticks = warn + 1;
        gameSfx.beep(1100, 0.04, 0.05);
      }
      if (timeRef.current) timeRef.current.style.transform = `scaleX(${Math.max(0, 1 - c.elapsed / p.seconds)})`;
      // Drift: each point circles gently around its spot.
      const pos = pts.map((q, i) => ({
        x: q.x + (p.drift ? Math.sin(c.t * 0.9 + i * 1.7) * p.drift : 0),
        y: q.y + (p.drift ? Math.cos(c.t * 0.8 + i * 2.3) * p.drift : 0),
      }));
      pos.forEach((q, i) => {
        const b = btnRefs.current[i];
        if (b) {
          b.style.left = `${q.x * 100}%`;
          b.style.top = `${q.y * 100}%`;
        }
      });
      lineRef.current?.setAttribute('points', pos.slice(0, nextRef.current).map((q) => `${q.x * 100},${q.y * 100}`).join(' '));
      if (c.elapsed >= p.seconds) {
        c.elapsed = 0;
        shake(rootRef.current);
        cb.current.onMiss();
        setPts(layout(p.count));
        setNext(0);
        setRound((r) => r + 1);
      }
    };
    gsap.ticker.add(tick);
    return () => gsap.ticker.remove(tick);
  }, [p, pts]);

  const tap = (i: number) => {
    if (clock.current.done) return;
    if (i < next) return; // already done
    if (i !== next) {
      shake(btnRefs.current[i] ?? null);
      cb.current.onMiss();
      return;
    }
    const n = next + 1;
    setNext(n);
    const hit = btnRefs.current[i];
    if (hit) gsap.fromTo(hit, { scale: 1.35 }, { scale: 1, duration: 0.3, ease: 'back.out(3)' });
    // Each waypoint a note higher; the host plays the win sound for the last one.
    if (n < pts.length) gameSfx.hit(i);
    if (n === pts.length) {
      clock.current.done = true;
      cb.current.onWin();
    }
  };

  return (
    <div ref={rootRef} className="flex size-full flex-col p-4">
      <div className="relative min-h-0 flex-1 rounded-md bg-cloud-100" style={{ backgroundImage: 'linear-gradient(#DCE3F5 1px, transparent 1px), linear-gradient(90deg, #DCE3F5 1px, transparent 1px)', backgroundSize: '12.5% 12.5%' }}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full" aria-hidden>
          <polyline ref={lineRef} fill="none" stroke="#1E2A4A" strokeWidth="0.8" strokeDasharray="2 1.5" vectorEffect="non-scaling-stroke" />
        </svg>
        {pts.map((q, i) => (
          <button
            key={`${round}-${i}`}
            ref={(el) => {
              btnRefs.current[i] = el;
            }}
            type="button"
            onClick={() => tap(i)}
            aria-label={`Waypoint ${i + 1}${i < next ? ', done' : ''}`}
            className={`tabular absolute flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full font-display text-lg font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink ${
              i < next ? 'bg-ink text-white' : 'bg-white text-ink ring-2 ring-inset ring-ink hover:bg-jade-soft'
            }`}
            style={{ left: `${q.x * 100}%`, top: `${q.y * 100}%` }}
          >
            {i + 1}
          </button>
        ))}
      </div>
      <div className="mt-3 h-1 overflow-hidden rounded-sm bg-cloud-200" aria-hidden>
        <div ref={timeRef} className="h-full origin-left bg-ink/40" />
      </div>
    </div>
  );
}
