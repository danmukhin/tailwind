import gsap from 'gsap';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useReducedMotion } from '../lib/motion.ts';

/** How many cards either side of the front one are drawn. */
const SIDE = 4;

/** The stage's perspective, px (also in its class below). */
const PERSPECTIVE = 1100;
/** How far the side cards are turned toward the front one, degrees. */
const TURN = 50;

/**
 * Where a card `a` places out from the front sits (before centring): the first step out is a big
 * one, clear of the front card and well back into the page; the ones after it stack closer.
 * Fractions in between, so dragging moves smoothly.
 */
function place(a: number, w: number) {
  const first = Math.min(a, 1);
  const rest = Math.max(0, a - 1);
  return { x: first * w * 1.12 + rest * w * 0.5, z: -(first * 320 + rest * 200) };
}

/** How far the row reaches out on one side as you see it, with `n` cards that way (up to three show). */
function reach(n: number, w: number) {
  const a = Math.max(0, Math.min(n, 3));
  const { x, z } = place(a, w);
  // The card's outer edge: turned toward the front card, it swings out and toward you.
  const t = (Math.min(a, 1) * TURN * Math.PI) / 180;
  const edgeX = x + (w / 2) * Math.cos(t);
  const edgeZ = z + (w / 2) * Math.sin(t);
  return (edgeX * PERSPECTIVE) / (PERSPECTIVE - edgeZ); // further back looks smaller and closer in
}

/**
 * Trading cards in a row going into the page (decided 2026-12-09, deeper 2026-12-10): the card
 * you're on stands flat and clear at the front; the others are angled toward it and set back behind
 * it on either side, each further into the page and a little dimmer, spaced so the first ones clear
 * the front card. Spin it by dragging (it keeps going a little after you let go and
 * settles on a card), with a two-finger swipe on a trackpad (or Shift + mouse wheel), with the
 * arrows, or with ← and →. Tap a side card to bring it round; tap the
 * front one to turn it over. Only the cards near the front are drawn.
 */
export function CardCarousel({
  count,
  index,
  onIndex,
  onFrontTap,
  renderCard,
  label,
}: {
  count: number;
  /** The card at the front. */
  index: number;
  onIndex: (i: number) => void;
  /** Tapping (or Enter on) the front card. */
  onFrontTap: () => void;
  renderCard: (i: number, front: boolean) => ReactNode;
  label: string;
}) {
  const reduce = useReducedMotion();
  const stageRef = useRef<HTMLDivElement>(null);
  const slots = useRef(new Map<number, HTMLDivElement>());
  const pos = useRef(index); // where the turntable is, in cards (fractional while it moves)
  const tween = useRef<gsap.core.Tween | null>(null);
  const [near, setNear] = useState(index); // the card nearest the front: which ones get drawn
  const [spacing, setSpacing] = useState(200);
  const drag = useRef<{ x: number; start: number; moved: boolean; lastX: number; lastT: number; v: number } | null>(null);
  const dragged = useRef(false);

  // Card spacing follows the stage's width, so phones show less of the side cards.
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSpacing(Math.max(120, Math.min(240, el.clientWidth * 0.27))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const layout = () => {
    const w = slots.current.values().next().value?.offsetWidth || 300;
    // Centre what you can see, not just the front card: on the first card the ones trailing off to
    // the right pull the whole row left, a lone card sits in the middle, and it all shifts smoothly
    // as the row turns.
    // Phones: no shift at all, the front card dead centre with its neighbours peeking either side.
    const stageW = stageRef.current?.clientWidth ?? w;
    const room = stageW < 560 ? 0 : Math.max(0, (stageW - w) / 2 - 4);
    const shift = Math.max(-room, Math.min(room, (reach(pos.current, w) - reach(count - 1 - pos.current, w)) / 2));
    for (const [i, el] of slots.current) {
      const d = i - pos.current;
      const a = Math.abs(d);
      const side = Math.sign(d);
      const { x: out, z } = place(a, w);
      const x = side * out + shift;
      const turn = -side * Math.min(a, 1) * TURN;
      el.style.transform = `translateX(calc(-50% + ${x.toFixed(1)}px)) translateZ(${z.toFixed(1)}px) rotateY(${turn.toFixed(1)}deg)`;
      el.style.opacity = String(Math.max(0, Math.min(1, SIDE - 0.6 - a)));
      // Further back is darker: a navy layer over the card (opacity is cheap to animate; a
      // brightness filter repainted every card on every frame).
      const dim = el.querySelector<HTMLElement>('[data-dim]');
      if (dim) dim.style.opacity = Math.min(0.45, a * 0.16).toFixed(3);
      el.style.zIndex = String(100 - Math.round(a * 10));
    }
    const n = Math.round(pos.current);
    setNear((cur) => (cur === n ? cur : n));
  };
  useLayoutEffect(layout);

  const spinTo = (i: number) => {
    const to = Math.max(0, Math.min(count - 1, i));
    tween.current?.kill();
    if (reduce) {
      pos.current = to;
      layout();
    } else {
      const box = { p: pos.current };
      tween.current = gsap.to(box, { p: to, duration: 0.55, ease: 'power3.out', onUpdate: () => ((pos.current = box.p), layout()) });
    }
    if (to !== index) onIndex(to);
  };

  // Moved from outside (the strip under it, a new sort): spin there.
  useEffect(() => {
    if (!drag.current && Math.round(pos.current) !== index) spinTo(index);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    tween.current?.kill();
    drag.current = { x: e.clientX, start: pos.current, moved: false, lastX: e.clientX, lastT: performance.now(), v: 0 };
    dragged.current = false;
  };
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const dx = e.clientX - d.x;
      if (Math.abs(dx) > 6) d.moved = dragged.current = true;
      if (!d.moved) return;
      const now = performance.now();
      d.v = (e.clientX - d.lastX) / Math.max(1, now - d.lastT); // px per ms
      d.lastX = e.clientX;
      d.lastT = now;
      // A little give past the first and last card.
      let p = d.start - dx / spacing;
      if (p < 0) p = p * 0.3;
      if (p > count - 1) p = count - 1 + (p - (count - 1)) * 0.3;
      pos.current = p;
      layout();
    };
    const up = () => {
      const d = drag.current;
      drag.current = null;
      if (!d?.moved) return;
      // Fling: carry on in the direction of the throw, then settle on a card.
      spinTo(Math.round(pos.current - (d.v * 260) / spacing));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  });

  // Two-finger swipes on a trackpad arrive as sideways wheel scrolling: they turn the table like a
  // drag, and it settles on a card once they stop. Up-and-down scrolling still moves the page.
  // Passive, so the browser never waits on us to scroll (the page's `overscroll-x-none` stops a
  // sideways swipe from going Back instead); the cards move at most once a frame. Bound once,
  // reading the latest values through a ref, so a re-render mid-swipe can't drop the settle.
  const live = useRef({ layout, spinTo, count, spacing });
  live.current = { layout, spinTo, count, spacing };
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    let settle = 0;
    let frame = 0;
    let pending = 0;
    const onWheel = (e: WheelEvent) => {
      const dx = e.deltaX || (e.shiftKey ? e.deltaY : 0);
      if (Math.abs(dx) <= Math.abs(e.shiftKey ? 0 : e.deltaY)) return;
      pending += e.deltaMode === 1 ? dx * 16 : dx; // some mice scroll in lines
      tween.current?.kill();
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          const { layout: draw, count: n, spacing: gap } = live.current;
          pos.current = Math.max(-0.3, Math.min(n - 1 + 0.3, pos.current + pending / gap));
          pending = 0;
          draw();
        });
      window.clearTimeout(settle);
      settle = window.setTimeout(() => live.current.spinTo(Math.round(pos.current)), 140);
    };
    el.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      el.removeEventListener('wheel', onWheel);
      window.clearTimeout(settle);
      cancelAnimationFrame(frame);
    };
  }, []);

  const from = Math.max(0, near - SIDE);
  const to = Math.min(count - 1, near + SIDE);
  const shown = Array.from({ length: to - from + 1 }, (_, k) => from + k);

  return (
    <div className="relative">
      <div
        ref={stageRef}
        role="group"
        aria-roledescription="carousel"
        aria-label={label}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') (e.preventDefault(), spinTo(index - 1));
          else if (e.key === 'ArrowRight') (e.preventDefault(), spinTo(index + 1));
          else if (e.key === 'Enter' || e.key === ' ') (e.preventDefault(), onFrontTap());
        }}
        className="relative mx-auto h-[392px] w-full touch-pan-y select-none overflow-hidden overscroll-x-none [perspective:1100px] [perspective-origin:50%_45%] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-jade-dark sm:h-[448px]"
      >
        {shown.map((i) => (
          <div
            key={i}
            ref={(el) => {
              if (el) slots.current.set(i, el);
              else slots.current.delete(i);
            }}
            aria-hidden={i !== index}
            onClick={() => {
              if (dragged.current) return;
              if (i === index) onFrontTap();
              else spinTo(i);
            }}
            className={`absolute left-1/2 top-2 w-[268px] cursor-pointer will-change-transform [transform-style:preserve-3d] sm:w-[306px]`}
          >
            {renderCard(i, i === index)}
            <div data-dim aria-hidden className="pointer-events-none absolute inset-0 rounded-[15px] bg-[#0B1226] opacity-0 [transform:translateZ(1px)]" />
          </div>
        ))}
      </div>

      {/* One joined strip, like the order switch above it: previous, where you are, next. */}
      <div className="mt-3 flex justify-center">
        <div className="inline-flex rounded-[3px] font-mono text-xs uppercase tracking-[0.04em] ring-1 ring-inset ring-ink">
          <button type="button" onClick={() => spinTo(index - 1)} disabled={index === 0} className={NAV}>
            <ChevronLeft size={16} strokeWidth={2} aria-hidden /> Prev
          </button>
          <span className="flex h-9 min-w-[6.5rem] items-center justify-center border-x border-ink bg-paper px-3 tabular-nums text-ink" aria-live="polite">
            {index + 1} / {count}
          </span>
          <button type="button" onClick={() => spinTo(index + 1)} disabled={index === count - 1} className={NAV}>
            Next <ChevronRight size={16} strokeWidth={2} aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}

const NAV =
  'inline-flex h-9 select-none items-center gap-1 bg-paper px-3 text-ink transition-colors duration-100 first:rounded-l-[3px] last:rounded-r-[3px] hover:bg-cloud-100 active:bg-cloud-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-jade disabled:pointer-events-none disabled:text-ink-faint';
