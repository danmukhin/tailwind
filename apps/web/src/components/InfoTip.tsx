import { Info } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { HELP, type HelpTopic } from '../lib/help.ts';

/**
 * A small ⓘ next to a mechanic. Click it for a two-or-three-sentence explanation; click
 * anywhere else or press Escape to close.
 */
export function InfoTip({ topic, align = 'left' }: { topic: HelpTopic; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const id = useId();
  const { title, text } = HELP[topic];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <span ref={ref} className="relative inline-flex align-middle">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={id}
        aria-label={`What is this? ${title}`}
        className={`inline-flex size-6 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-dark ${
          open ? 'bg-ink text-white' : 'text-ink-faint hover:bg-cloud-100 hover:text-ink'
        }`}
      >
        <Info size={15} strokeWidth={2.25} aria-hidden />
      </button>
      {open && (
        <span
          id={id}
          role="note"
          className={`absolute top-7 z-50 w-72 rounded-card bg-white p-3 text-left font-sans text-sm font-normal normal-case tracking-normal text-ink shadow-float ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <span className="block font-semibold">{title}</span>
          <span className="mt-1 block text-ink-muted">{text}</span>
        </span>
      )}
    </span>
  );
}
