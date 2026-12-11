import { Info } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HELP, type HelpTopic } from '../lib/help.ts';

const WIDTH = 288;
const EDGE = 8;

/**
 * A small ⓘ next to a mechanic. Click it for a two-or-three-sentence explanation; click
 * anywhere else or press Escape to close. The note is drawn at the page level (fixed, kept inside
 * the window), so a scrolling panel around the ⓘ can't cut it off.
 */
export function InfoTip({ topic, align = 'left' }: { topic: HelpTopic; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const noteRef = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const id = useId();
  const { title, text } = HELP[topic];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) =>
      !ref.current?.contains(e.target as Node) && !noteRef.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Under the ⓘ, lined up with it on the chosen side, nudged back inside the window; above it if
  // there's no room below. Follows the ⓘ when its panel or the page scrolls.
  useLayoutEffect(() => {
    if (!open) return setPos(null);
    const place = () => {
      const r = ref.current?.getBoundingClientRect();
      if (!r) return;
      const h = noteRef.current?.offsetHeight ?? 120;
      let left = align === 'right' ? r.right - WIDTH : r.left;
      left = Math.min(Math.max(EDGE, left), window.innerWidth - WIDTH - EDGE);
      let top = r.bottom + 4;
      if (top + h > window.innerHeight - EDGE && r.top - 4 - h > EDGE) top = r.top - 4 - h;
      setPos({ left, top });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, align]);

  return (
    <span ref={ref} className="relative inline-flex align-middle">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={id}
        aria-label={`What is this? ${title}`}
        className={`inline-flex size-6 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink ${
          open ? 'bg-ink text-white' : 'text-ink-faint hover:bg-cloud-100 hover:text-ink'
        }`}
      >
        <Info size={15} strokeWidth={2.25} aria-hidden />
      </button>
      {open &&
        createPortal(
          <span
            ref={noteRef}
            id={id}
            role="note"
            style={{ left: pos?.left ?? -9999, top: pos?.top ?? 0, width: WIDTH }}
            className="fixed z-[60] block rounded-card bg-white p-3 text-left font-sans text-sm font-normal normal-case tracking-normal text-ink shadow-float"
          >
            <span className="block font-semibold">{title}</span>
            <span className="mt-1 block text-ink-muted">{text}</span>
          </span>,
          document.body,
        )}
    </span>
  );
}
