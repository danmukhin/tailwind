import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import { useId, useRef, useState, type ReactNode } from 'react';

gsap.registerPlugin(useGSAP);

interface AccordionProps {
  title: string;
  icon: LucideIcon;
  /** Short line shown on the right while collapsed, so the closed state is still useful. */
  summary?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}

/** A card whose body slides open (GSAP height tween) when you click the header. */
export function Accordion({ title, icon: Icon, summary, defaultOpen = false, children }: AccordionProps) {
  const [open, setOpen] = useState(defaultOpen);
  const bodyRef = useRef<HTMLDivElement>(null);
  const chevronRef = useRef<SVGSVGElement>(null);
  const first = useRef(true);
  const id = useId();

  useGSAP(
    () => {
      const el = bodyRef.current;
      if (!el) return;
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (first.current) {
        first.current = false;
        gsap.set(el, { height: open ? 'auto' : 0 });
        gsap.set(chevronRef.current, { rotation: open ? 180 : 0 });
        return;
      }
      const d = reduce ? 0 : 0.4;
      gsap.to(chevronRef.current, { rotation: open ? 180 : 0, duration: d, ease: 'power2.out' });
      if (open) {
        gsap.fromTo(el, { height: 0 }, { height: 'auto', duration: d, ease: 'power3.out' });
        gsap.from(el.querySelectorAll('[data-reveal]'), { y: 12, opacity: 0, duration: d, stagger: 0.05, ease: 'power2.out', delay: d * 0.25 });
      } else {
        gsap.to(el, { height: 0, duration: d * 0.75, ease: 'power2.inOut' });
      }
    },
    { dependencies: [open] },
  );

  return (
    <section className="rounded-card bg-white">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={id}
        className="flex w-full items-center gap-4 rounded-card px-5 py-4 text-left transition-colors hover:bg-cloud/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-dark"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-cloud-100 text-ink">
          <Icon size={20} strokeWidth={2.25} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-lg font-semibold">{title}</span>
          {summary && <span className="block truncate text-sm text-ink-muted">{summary}</span>}
        </span>
        <ChevronDown ref={chevronRef} size={20} className="shrink-0 text-ink-muted" aria-hidden />
      </button>
      <div ref={bodyRef} id={id} className="overflow-hidden" style={{ height: defaultOpen ? 'auto' : 0 }} aria-hidden={!open}>
        <div className="px-5 pb-5 pt-1">{children}</div>
      </div>
    </section>
  );
}
