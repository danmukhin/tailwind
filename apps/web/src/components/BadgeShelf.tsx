import { BookOpen, Crown, Factory, Flag, Gem, Hourglass, Medal, Package, Sparkles, Weight, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { BADGES } from '../lib/badges.ts';
import { StateTag } from './StateTag.tsx';
import type { LocalCatch } from '../lib/catches.ts';

export const BADGE_ICONS: Record<string, LucideIcon> = {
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
  const items = BADGES.map((b) => ({ ...b, has: b.earned(catches), Icon: BADGE_ICONS[b.id] ?? Sparkles }));
  const earned = items.filter((b) => b.has).length;
  const open = items.find((b) => b.id === openId) ?? null;

  return (
    <section>
      <div className="flex items-baseline gap-3">
        <h2 className="text-2xl">Badges</h2>
        <p className="tabular text-ink-muted">
          {earned} of {items.length} earned
        </p>
      </div>

      <ul className="-mx-1 mt-4 flex snap-x gap-5 overflow-x-auto px-1 pb-3 pt-1 [scrollbar-width:thin]">
        {items.map((b) => {
          const active = b.id === openId;
          return (
            <li key={b.id} className="shrink-0 snap-start">
              <button
                type="button"
                onClick={() => setOpenId(active ? null : b.id)}
                aria-expanded={active}
                aria-label={`${b.title}${b.has ? ', earned' : ', locked'}`}
                className="group flex w-20 flex-col items-center gap-2 focus-visible:outline-none"
              >
                <span
                  className={`flex size-16 items-center justify-center rounded-full transition-colors duration-100 group-focus-visible:ring-2 group-focus-visible:ring-coral-dark ${
                    b.has ? 'bg-ink text-white' : 'border border-dashed border-cloud-300 text-ink-faint group-hover:border-ink-faint'
                  } ${active ? 'ring-2 ring-coral ring-offset-2 ring-offset-cloud' : ''}`}
                >
                  <b.Icon size={24} strokeWidth={1.75} aria-hidden />
                </span>
                <span className={`line-clamp-2 text-center text-xs font-medium ${b.has ? 'text-ink' : 'text-ink-faint'}`}>{b.title}</span>
              </button>
            </li>
          );
        })}
      </ul>

      {open && (
        <p className="max-w-xl border-l-2 border-ink pl-3" aria-live="polite">
          <span className="font-semibold">{open.title}.</span> {open.description}{' '}
          <span className={open.has ? 'text-tier-uncommon-ink' : 'text-ink-muted'}>{open.has ? 'Earned.' : 'Not yet.'}</span>
        </p>
      )}
    </section>
  );
}

/** All badges with what each needs: earned ones first, then the rest with their requirement. */
export function BadgeGrid({ catches }: { catches: LocalCatch[] }) {
  const items = BADGES.map((b) => ({ ...b, has: b.earned(catches), Icon: BADGE_ICONS[b.id] ?? Sparkles })).sort((a, b) => Number(b.has) - Number(a.has));
  const earned = items.filter((b) => b.has).length;
  return (
    <div>
      <p className="text-ink-muted">
        <span className="tabular font-display text-2xl font-semibold text-ink">{earned}</span> of {items.length} badges earned. Badges come from what you catch.
      </p>
      <ul className="mt-5 grid gap-x-10 gap-y-5 sm:grid-cols-2">
        {items.map((b) => (
          <li key={b.id} className="flex items-start gap-4">
            <span
              className={`flex size-14 shrink-0 items-center justify-center rounded-full ${
                b.has ? 'bg-ink text-white' : 'border border-dashed border-cloud-300 text-ink-faint'
              }`}
            >
              <b.Icon size={22} strokeWidth={1.75} aria-hidden />
            </span>
            <div className="min-w-0">
              <p className={`font-display text-lg font-semibold leading-tight ${b.has ? '' : 'text-ink-muted'}`}>{b.title}</p>
              {b.has ? <StateTag state="active">Earned</StateTag> : <StateTag state="locked">To earn: {b.description.replace(/\.$/, '').toLowerCase()}</StateTag>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
