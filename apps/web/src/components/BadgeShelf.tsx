import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { BookOpen, Crown, Factory, Flag, Gem, Hourglass, Lock, Medal, Package, Sparkles, Weight, type LucideIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { BADGES } from '../lib/badges.ts';
import type { LocalCatch } from '../lib/catches.ts';

gsap.registerPlugin(useGSAP);

const ICONS: Record<string, LucideIcon> = {
  first: Sparkles,
  log10: BookOpen,
  heavy: Weight,
  big3: Medal,
  cargo: Package,
  airlines5: Flag,
  rare: Gem,
  legend: Crown,
  vintage: Hourglass,
  fresh: Factory,
};

/** Round badges on one horizontally scrolling line. Tap one to see what it's for. */
export function BadgeShelf({ catches }: { catches: LocalCatch[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const items = BADGES.map((b) => ({ ...b, has: b.earned(catches), Icon: ICONS[b.id] ?? Sparkles }));
  const earned = items.filter((b) => b.has).length;
  const open = items.find((b) => b.id === openId) ?? null;

  useGSAP(
    () => {
      gsap.from('[data-badge]', { scale: 0.5, opacity: 0, duration: 0.45, stagger: 0.05, ease: 'back.out(2)' });
    },
    { scope: rootRef },
  );
  useGSAP(
    () => {
      if (open) gsap.from('[data-badge-detail]', { y: -6, opacity: 0, duration: 0.25, ease: 'power2.out' });
    },
    { scope: rootRef, dependencies: [openId] },
  );

  return (
    <section ref={rootRef}>
      <div className="flex items-baseline justify-between px-1">
        <h2 className="font-display text-lg font-semibold">Badges</h2>
        <p className="tabular text-sm text-ink-muted">
          {earned} of {items.length}
        </p>
      </div>

      <ul className="-mx-1 mt-3 flex snap-x gap-4 overflow-x-auto px-1 pb-3 pt-1 [scrollbar-width:thin]">
        {items.map((b) => {
          const active = b.id === openId;
          return (
            <li key={b.id} className="shrink-0 snap-start">
              <button
                type="button"
                data-badge
                onClick={() => setOpenId(active ? null : b.id)}
                aria-expanded={active}
                aria-label={`${b.title}${b.has ? ', earned' : ', locked'}`}
                className="group flex w-20 flex-col items-center gap-2 focus-visible:outline-none"
              >
                <span
                  className={`relative flex size-16 items-center justify-center rounded-full transition-transform duration-150 group-hover:scale-105 group-active:scale-95 group-focus-visible:ring-2 group-focus-visible:ring-coral-dark ${
                    b.has ? 'bg-coral-soft text-coral-dark ring-2 ring-coral' : 'bg-cloud-100 text-ink-faint'
                  } ${active ? 'ring-4 ring-ink/80' : ''}`}
                >
                  <b.Icon size={26} strokeWidth={2} aria-hidden />
                  {!b.has && (
                    <span className="absolute -bottom-0.5 -right-0.5 flex size-6 items-center justify-center rounded-full bg-white text-ink-faint">
                      <Lock size={13} strokeWidth={2.5} aria-hidden />
                    </span>
                  )}
                </span>
                <span className={`line-clamp-2 text-center text-xs font-medium ${b.has ? 'text-ink' : 'text-ink-faint'}`}>{b.title}</span>
              </button>
            </li>
          );
        })}
      </ul>

      {open && (
        <p data-badge-detail className="rounded-xl bg-white px-4 py-3 text-sm" aria-live="polite">
          <span className="font-semibold">{open.title}.</span> {open.description}{' '}
          <span className={open.has ? 'text-tier-uncommon-ink' : 'text-ink-muted'}>{open.has ? 'Earned.' : 'Not yet.'}</span>
        </p>
      )}
    </section>
  );
}
