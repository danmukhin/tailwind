import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useReducedMotion } from '../lib/motion.ts';
import type { TourStep } from '../lib/tours.ts';
import { Button } from './Button.tsx';

gsap.registerPlugin(useGSAP);

/** Space kept between the spotlight and its element, the pop-up and the spotlight, and the screen edge. */
const PAD = 6;
const GAP = 12;
const EDGE = 12;

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

const find = (target: string) => document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
const visible = (el: HTMLElement | null): el is HTMLElement => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};

/** The part of the screen that can show this element: the viewport cut down by every scrolling parent. */
function viewFor(el: HTMLElement) {
  let top = 0;
  let left = 0;
  let bottom = window.innerHeight;
  let right = window.innerWidth;
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const cs = getComputedStyle(p);
    if (cs.overflowY === 'visible' && cs.overflowX === 'visible') continue;
    const r = p.getBoundingClientRect();
    top = Math.max(top, r.top);
    left = Math.max(left, r.left);
    bottom = Math.min(bottom, r.bottom);
    right = Math.min(right, r.right);
  }
  return { top, left, bottom, right };
}

/** True when most of the element is on screen (not scrolled away under the header, say). */
function inView(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  const v = viewFor(el);
  const shown = Math.min(r.bottom, v.bottom) - Math.max(r.top, v.top);
  return shown >= Math.min(r.height, v.bottom - v.top) * 0.85;
}

/** The element's box plus padding, clipped to what can be seen of it. */
function spotlightBox(el: HTMLElement): Box {
  const r = el.getBoundingClientRect();
  const v = viewFor(el);
  const top = Math.max(v.top + 2, r.top - PAD);
  const left = Math.max(v.left + 2, r.left - PAD);
  const bottom = Math.min(v.bottom - 2, r.bottom + PAD);
  const right = Math.min(v.right - 2, r.right + PAD);
  return { top, left, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
}

/** Put the pop-up beside the spotlight without covering it: below, above, right, left, else over it. */
function placePopup(s: Box, w: number, h: number) {
  const p = placeBeside(s, w, h);
  // Whatever happens (an element still scrolling into view), stay fully on screen.
  return {
    top: Math.min(Math.max(EDGE, p.top), window.innerHeight - h - EDGE),
    left: Math.min(Math.max(EDGE, p.left), window.innerWidth - w - EDGE),
  };
}

function placeBeside(s: Box, w: number, h: number) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const clampX = (x: number) => Math.min(Math.max(EDGE, x), vw - w - EDGE);
  const clampY = (y: number) => Math.min(Math.max(EDGE, y), vh - h - EDGE);
  const cx = s.left + s.width / 2 - w / 2;
  const cy = s.top + s.height / 2 - h / 2;
  if (vh - (s.top + s.height) >= h + GAP + EDGE) return { top: s.top + s.height + GAP, left: clampX(cx) };
  if (s.top >= h + GAP + EDGE) return { top: s.top - h - GAP, left: clampX(cx) };
  if (vw - (s.left + s.width) >= w + GAP + EDGE) return { top: clampY(cy), left: s.left + s.width + GAP };
  if (s.left >= w + GAP + EDGE) return { top: clampY(cy), left: s.left - w - GAP };
  // The element fills the screen (the map, a tall scope): sit at the bottom edge, over it.
  return { top: vh - h - EDGE - (vw < 768 ? 64 : 0), left: clampX(cx) };
}

const same = (a: Box | null, b: Box | null) =>
  !!a && !!b && Math.abs(a.top - b.top) < 0.5 && Math.abs(a.left - b.left) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5;

/**
 * A walkthrough over the real interface: the rest of the screen dims, a spotlight frames the
 * element being explained, and a small pop-up sits next to it with Back / Next / Skip and the step
 * count. Steps whose element isn't on the page right now are left out.
 */
export function TourOverlay({
  steps: all,
  label,
  onClose,
}: {
  steps: TourStep[];
  /** The page's name, shown opposite the step count ("RADAR"). */
  label: string;
  onClose: (how: 'done' | 'skipped') => void;
}) {
  // Which steps have their element on the page; rechecked as the page fills in.
  const available = () => all.filter((s) => visible(find(s.target)));
  const [steps, setSteps] = useState(available);
  const [currentTarget, setCurrentTarget] = useState(() => steps[0]?.target);
  const i = Math.max(0, steps.findIndex((s) => s.target === currentTarget));
  const [box, setBox] = useState<Box | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const step = steps[i];
  const last = i === steps.length - 1;

  // Toasts wait while the tour runs, so nothing pops up inside the spotlight.
  useEffect(() => {
    document.body.dataset.touring = '1';
    return () => {
      delete document.body.dataset.touring;
    };
  }, []);
  useEffect(() => {
    if (steps.length === 0) onClose('done');
  }, [steps.length, onClose]);
  useEffect(() => {
    const timer = setInterval(() => {
      const next = available();
      setSteps((prev) => (prev.map((s) => s.target).join() === next.map((s) => s.target).join() ? prev : next));
    }, 400);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all]);

  // Bring the element into view, then follow it while the page scrolls, resizes or reflows.
  useEffect(() => {
    if (!step) return;
    const el = find(step.target);
    if (el && !inView(el)) el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    const update = () => {
      const node = find(step.target);
      const next = visible(node) ? spotlightBox(node) : null;
      setBox((prev) => (same(prev, next) ? prev : next));
    };
    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    const timer = setInterval(update, 250);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
      clearInterval(timer);
    };
  }, [step?.target, reduce]);

  // Glide between steps, but appear in place on the first one (not from the corner).
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!pos || settled) return;
    const t = setTimeout(() => setSettled(true), 60);
    return () => clearTimeout(t);
  }, [pos, settled]);

  // Position the pop-up once its size is known.
  useLayoutEffect(() => {
    const pop = popRef.current;
    if (!box || !pop) return;
    setPos(placePopup(box, pop.offsetWidth, pop.offsetHeight));
  }, [box, i]);

  // Each step: the pop-up eases in, and Next takes the focus.
  useGSAP(
    () => {
      nextRef.current?.focus({ preventScroll: true });
      if (reduce) return;
      gsap.fromTo(popRef.current, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.22, ease: 'power2.out' });
    },
    { scope: rootRef, dependencies: [i] },
  );
  useGSAP(() => {
    if (!reduce) gsap.from('[data-tour-dim]', { opacity: 0, duration: 0.25, ease: 'power1.out' });
  }, { scope: rootRef });

  const next = () => (last ? onClose('done') : setCurrentTarget(steps[i + 1]!.target));
  const back = () => i > 0 && setCurrentTarget(steps[i - 1]!.target);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose('skipped');
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!step) return null;
  const hole = box ?? { top: 0, left: 0, width: 0, height: 0 };
  const motion = reduce || !settled ? '' : 'transition-all duration-300 ease-out';

  return createPortal(
    <div ref={rootRef} className="pointer-events-none fixed inset-0 z-[70]">
      {/* Clicks outside the spotlight are caught; inside it, only interactive steps let them through. */}
      <div className="pointer-events-auto fixed inset-x-0 top-0" style={{ height: hole.top }} />
      <div className="pointer-events-auto fixed inset-x-0 bottom-0" style={{ top: hole.top + hole.height }} />
      <div className="pointer-events-auto fixed left-0" style={{ top: hole.top, height: hole.height, width: hole.left }} />
      <div className="pointer-events-auto fixed right-0" style={{ top: hole.top, height: hole.height, left: hole.left + hole.width }} />
      {!step.interactive && <div className="pointer-events-auto fixed" style={hole} />}

      {/* The dim with a hole in it, and a jade frame around the element */}
      <div
        data-tour-dim
        aria-hidden
        className={`pointer-events-none fixed rounded-[4px] ring-2 ring-ink ${motion}`}
        style={{ ...hole, boxShadow: '0 0 0 9999px rgba(30, 42, 74, 0.5)' }}
      />

      <div
        ref={popRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        // A flat sign like the rest of the app: hairline ink border, no shadow.
        className={`pointer-events-auto fixed w-[min(320px,calc(100vw-24px))] rounded-[3px] border border-ink bg-white px-4 pb-3.5 pt-3 ${reduce || !settled ? '' : 'transition-[top,left] duration-300 ease-out'}`}
        style={{ top: pos?.top ?? -9999, left: pos?.left ?? 0 }}
      >
        <div className="flex items-center justify-between gap-3 font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">
          <p className="tabular" aria-live="polite">
            Step {i + 1} of {steps.length}
          </p>
          <span aria-hidden>{label}</span>
        </div>
        <h2 id="tour-title" className="mt-1.5 font-display text-xl font-semibold leading-tight">
          {step.title}
        </h2>
        <p id="tour-body" className="mt-1 text-[15px] leading-snug text-ink-muted">
          {step.body}
        </p>
        <div className="mt-3.5 flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={() => onClose('skipped')} className="-ml-2">
            Skip
          </Button>
          <div className="flex gap-2">
            {i > 0 && (
              <Button variant="secondary" size="sm" onClick={back}>
                Back
              </Button>
            )}
            <Button ref={nextRef} size="sm" onClick={next}>
              {last ? 'Done' : 'Next'}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
