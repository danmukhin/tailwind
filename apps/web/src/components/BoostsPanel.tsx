import {
  BOOST_KINDS,
  BOOST_MINUTES,
  BOOSTS,
  BOUNTY_XP,
  COLLECTION_SETS,
  FEATURED_SET_XP,
  MAX_BONUS_XP,
  RUSH_HOUR_XP,
  STREAK_BOOST_EVERY,
  type BoostKind,
} from '@tw/shared';
import { Clock, Crown, LayoutGrid, Magnet, Timer, Wind, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { setById, useActivateBoost, useActiveBoost, useNow, useProgress } from '../lib/goals.tsx';
import { Button } from './Button.tsx';
import { StateTag } from './StateTag.tsx';

export const BOOST_ICON: Record<BoostKind, LucideIcon> = { lure: Magnet, tailwind: Wind, 'quick-settle': Timer };

/** When to reach for each boost, in plain words. */
const WHEN: Record<BoostKind, string> = {
  lure: 'Before you go for a rare plane: better odds on the catch roll.',
  tailwind: 'When several planes are in your zones, or during rush hour: every catch is worth more.',
  'quick-settle': 'Right after you place or move a zone, so it catches now instead of in 5 minutes.',
};

const mins = (ms: number) => `${Math.max(1, Math.ceil(ms / 60_000))} min`;
const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/**
 * The one place to understand and use boosts: what each does, how many you have, how to earn
 * more, and the bonuses that make catches worth more right now.
 */
export function BoostsPanel() {
  const progress = useProgress().data;
  const { activate, busy } = useActivateBoost();
  const [error, setError] = useState<string | null>(null);
  const now = useNow(15_000);
  if (!progress) return <p className="text-ink-muted">Loading your boosts…</p>;

  const rush = progress.events.rushHour;
  const featured = setById(progress.events.featuredSetId);
  const daysLeft = Math.max(1, Math.ceil((progress.events.featuredEndsAt - now) / 86_400_000));
  const setsWithBoost = COLLECTION_SETS.filter((s) => !progress.sets.find((p) => p.id === s.id)?.complete).length;

  return (
    <div className="grid max-w-4xl gap-12">
      <section>
        <h2 className="text-2xl">Your boosts</h2>
        <p className="mt-1 max-w-2xl text-ink-muted">
          Boosts are one-off power-ups. Use one and it works right away; Lure and Tailwind last {BOOST_MINUTES} minutes, and
          only one of each can run at a time. They show on the Radar page while they're on.
        </p>
        <ul className="mt-5 border-t border-cloud-200">
          {BOOST_KINDS.map((k) => (
            <BoostRow
              key={k}
              kind={k}
              count={progress.boosts[k]}
              busy={busy === k}
              onUse={async () => {
                setError(null);
                setError(await activate(k));
              }}
            />
          ))}
        </ul>
        {error && (
          <p role="alert" className="mt-3">
            {error}
          </p>
        )}
      </section>

      <section>
        <h2 className="text-2xl">How to earn them</h2>
        <ul className="mt-3 grid gap-3 text-ink-muted">
          <li>
            <span className="font-medium text-ink">Complete a collection set.</span> Each pays bonus XP and a boost; {setsWithBoost} of{' '}
            {COLLECTION_SETS.length} sets still to finish.
          </li>
          <li>
            <span className="font-medium text-ink">Keep a streak.</span> Every {STREAK_BOOST_EVERY} days in a row with a catch earns a Tailwind.
          </li>
          <li>
            <span className="font-medium text-ink">Your first catch</span> comes with a Lure and a Tailwind to try.
          </li>
        </ul>
      </section>

      <section>
        <h2 className="text-2xl">Bonuses right now</h2>
        <p className="mt-1 text-ink-muted">These need nothing from you: they apply to every catch they cover. Together with a Tailwind they're capped at ×{MAX_BONUS_XP}.</p>
        <ul className="mt-4 grid gap-x-10 gap-y-5 sm:grid-cols-3">
          <Bonus icon={Clock} title="Rush hour" on={rush?.active ?? false}>
            {rush ? (rush.active ? `On now, until ${clock(rush.end)}.` : now < rush.start ? `Today ${clock(rush.start)} to ${clock(rush.end)}.` : 'Over for today; a new hour tomorrow.') : 'Set your home to get one.'}{' '}
            Every catch ×{RUSH_HOUR_XP} XP.
          </Bonus>
          <Bonus icon={LayoutGrid} title={`${featured.name} week`} on>
            Planes from this set are worth ×{FEATURED_SET_XP} XP for {daysLeft} more {daysLeft === 1 ? 'day' : 'days'}.
          </Bonus>
          <Bonus icon={Crown} title="Bounties">
            Legendary planes are worth ×{BOUNTY_XP} XP. The Radar page tells you when one is heading into your zones.
          </Bonus>
        </ul>
      </section>
    </div>
  );
}

function BoostRow({ kind, count, busy, onUse }: { kind: BoostKind; count: number; busy: boolean; onUse: () => void }) {
  const Icon = BOOST_ICON[kind];
  const running = useActiveBoost(kind);
  const now = useNow(15_000);
  return (
    <li className="grid gap-x-6 gap-y-2 border-b border-cloud-200 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="flex gap-3">
        <Icon size={22} strokeWidth={2} className={`mt-0.5 shrink-0 ${running ? 'text-coral-dark' : 'text-ink'}`} aria-hidden />
        <div>
          <p className="font-display text-xl font-semibold leading-tight">
            {BOOSTS[kind].name} <span className="tabular font-sans text-base font-normal text-ink-muted">you have {count}</span>
          </p>
          <p>{BOOSTS[kind].effect}.</p>
          <p className="text-sm text-ink-muted">{WHEN[kind]}</p>
        </div>
      </div>
      <div className="sm:text-right">
        {running ? (
          <StateTag state="active">On, {mins(running - now)} left</StateTag>
        ) : count > 0 ? (
          <Button variant="secondary" onClick={onUse} loading={busy}>
            Use {BOOSTS[kind].name}
          </Button>
        ) : (
          <StateTag state="locked">None yet</StateTag>
        )}
      </div>
    </li>
  );
}

function Bonus({ icon: Icon, title, on, children }: { icon: LucideIcon; title: string; on?: boolean; children: React.ReactNode }) {
  return (
    <li>
      <p className="flex items-center gap-1.5 font-display text-lg font-semibold leading-tight">
        <Icon size={17} strokeWidth={2.25} className={on ? 'text-coral-dark' : 'text-ink-muted'} aria-hidden />
        {title}
      </p>
      <p className="mt-0.5 text-sm text-ink-muted">{children}</p>
    </li>
  );
}
