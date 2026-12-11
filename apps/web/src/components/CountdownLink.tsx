import { useEffect, useRef, useState, type RefObject } from 'react';
import { INK } from '../lib/format.ts';

const CORNER = 8;

/**
 * Desktop only: a thin dashed leader line from the countdown's plane on the scope (its ring) to
 * its callsign tag under the flip clock, so you can see which plane the countdown means. Follows
 * the plane as it moves. Draws inside `container`, which must be `position: relative`.
 */
export function CountdownLink({ container }: { container: RefObject<HTMLElement | null> }) {
  const pathRef = useRef<SVGPathElement>(null);
  const startRef = useRef<SVGCircleElement>(null);
  const endRef = useRef<SVGCircleElement>(null);
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1024px)').matches);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  useEffect(() => {
    if (!wide) return;
    let frame = 0;
    const hide = () => {
      pathRef.current?.setAttribute('d', '');
      startRef.current?.setAttribute('r', '0');
      endRef.current?.setAttribute('r', '0');
    };
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const box = container.current;
      const path = pathRef.current;
      if (!box || !path) return;
      const ring = box.querySelector('[data-radar-selected]');
      const tag = box.querySelector('[data-countdown-tag]');
      if (!ring || !tag) return hide();
      const o = box.getBoundingClientRect();
      const s = ring.getBoundingClientRect();
      const t = tag.getBoundingClientRect();
      const sx = s.right - o.left;
      const sy = s.top + s.height / 2 - o.top;
      const ex = t.left - o.left - 6;
      const ey = t.top + t.height / 2 - o.top;
      if (ex - sx < 24) return hide();
      // Out to a bend just before the tag, then across: a chart-style elbow with soft corners.
      const mx = Math.max(sx + CORNER * 2, ex - 32);
      const dy = ey - sy;
      const r = Math.min(CORNER, Math.abs(dy) / 2);
      const dir = Math.sign(dy);
      const d =
        Math.abs(dy) < 2
          ? `M${sx} ${sy} H${ex}`
          : `M${sx} ${sy} H${mx - r} Q${mx} ${sy} ${mx} ${sy + dir * r} V${ey - dir * r} Q${mx} ${ey} ${mx + r} ${ey} H${ex}`;
      path.setAttribute('d', d);
      startRef.current?.setAttribute('cx', String(sx));
      startRef.current?.setAttribute('cy', String(sy));
      startRef.current?.setAttribute('r', '2.5');
      endRef.current?.setAttribute('cx', String(ex));
      endRef.current?.setAttribute('cy', String(ey));
      endRef.current?.setAttribute('r', '2.5');
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [wide, container]);

  if (!wide) return null;
  return (
    <svg className="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden>
      <path ref={pathRef} fill="none" stroke={INK} strokeOpacity="0.45" strokeWidth="1.2" strokeDasharray="4 3" strokeLinecap="round" />
      <circle ref={startRef} r="0" fill={INK} />
      <circle ref={endRef} r="0" fill={INK} />
    </svg>
  );
}
