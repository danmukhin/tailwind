import { useEffect, useRef, useState, type RefObject } from 'react';
import { INK } from '../lib/format.ts';

const CORNER = 8;

/**
 * Desktop only: a thin leader line from the target's tag on the scope to the same tag on the
 * plane card, like a callout on a chart. Follows the plane as it moves. Draws inside `container`,
 * which must be `position: relative`.
 */
export function TargetLink({ container, targetKey }: { container: RefObject<HTMLElement | null>; targetKey: string | null }) {
  const pathRef = useRef<SVGPathElement>(null);
  const startRef = useRef<SVGCircleElement>(null);
  const endRef = useRef<SVGCircleElement>(null);
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  // Out of the way by default: shown for a moment after picking a plane, and while you hover the
  // scope or the card.
  const [flash, setFlash] = useState(true);
  const [hover, setHover] = useState(false);
  useEffect(() => {
    setFlash(true);
    const t = setTimeout(() => setFlash(false), 2500);
    return () => clearTimeout(t);
  }, [targetKey]);
  useEffect(() => {
    const box = container.current;
    if (!box) return;
    const over = (e: PointerEvent) => setHover(Boolean((e.target as Element | null)?.closest?.('[data-link-hover]')));
    const out = () => setHover(false);
    box.addEventListener('pointerover', over);
    box.addEventListener('pointerleave', out);
    return () => {
      box.removeEventListener('pointerover', over);
      box.removeEventListener('pointerleave', out);
    };
  }, [container]);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  useEffect(() => {
    if (!wide) return;
    let frame = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const box = container.current;
      const path = pathRef.current;
      if (!box || !path) return;
      const ring = box.querySelector('[data-radar-selected]');
      const tag = box.querySelector('[data-radar-tag]');
      const card = box.querySelector('[data-target-tag]');
      if (!ring || !card) {
        path.setAttribute('d', '');
        startRef.current?.setAttribute('r', '0');
        endRef.current?.setAttribute('r', '0');
        return;
      }
      const o = box.getBoundingClientRect();
      const fromTag = tag?.getAttribute('data-radar-tag') === 'right';
      const s = (fromTag ? tag! : ring).getBoundingClientRect();
      const c = card.getBoundingClientRect();
      // End at the start of the card's tag row (the selected tag may sit further along it), so the
      // line runs down the gap between the scope and the card instead of across the card.
      const row = (card.parentElement ?? card).getBoundingClientRect();
      const sx = s.right - o.left;
      const sy = s.top + s.height / 2 - o.top;
      const ex = row.left - o.left - 6;
      const ey = c.top + c.height / 2 - o.top;
      if (ex - sx < 24) {
        path.setAttribute('d', '');
        return;
      }
      // Out to a bend just before the card, then across: a chart-style elbow with soft corners.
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
    <svg
      className={`pointer-events-none absolute inset-0 size-full overflow-visible transition-opacity duration-300 ${flash || hover ? 'opacity-100' : 'opacity-0'}`}
      aria-hidden
    >
      <path ref={pathRef} fill="none" stroke={INK} strokeOpacity="0.45" strokeWidth="1.2" strokeDasharray="4 3" strokeLinecap="round" />
      <circle ref={startRef} r="0" fill={INK} />
      <circle ref={endRef} r="0" fill={INK} />
    </svg>
  );
}
