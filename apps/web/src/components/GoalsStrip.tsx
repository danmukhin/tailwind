import { BOOST_KINDS, BOOSTS, BOUNTY_XP, FEATURED_SET_XP, RUSH_HOUR_XP, type BoostKind } from '@tw/shared';
import { Clock, Crown, LayoutGrid, Magnet, Timer, Wind, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { setById, useActivateBoost, useActiveBoost, useBounties, useNow, useProgress } from '../lib/goals.tsx';
import { Button } from './Button.tsx';
import { InfoTip } from './InfoTip.tsx';

const BOOST_ICON: Record<BoostKind, LucideIcon> = { lure: Magnet, tailwind: Wind, 'quick-settle': Timer };

const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const mins = (ms: number) => `${Math.max(1, Math.ceil(ms / 60_000))} min`;

/**
 * Today on the Radar page: the events that make catches worth more right now, and the boosts
 * you hold. One ruled band, read left to right.
 */
export function GoalsStrip() {
  const progress = useProgress().data;
  if (!progress) return null;
  return (
    <section aria-label="Today" className="mt-5 grid gap-y-4 border-y border-cloud-200 py-4">
      <div data-tour="events">
        <h2 className="flex items-center gap-1 font-sans text-sm font-medium tracking-normal text-ink-muted">
          Today <InfoTip topic="events" />
        </h2>
        <Events />
      </div>
      <div data-tour="boosts" className="border-t border-cloud-200 pt-4">
        <h2 className="flex items-center gap-1 font-sans text-sm font-medium tracking-normal text-ink-muted">
          Your boosts <InfoTip topic="boosts" />
        </h2>
        <Boosts counts={progress.boosts} />
      </div>
    </section>
  );
}

function Events() {
  const { events } = useProgress().data!;
  const bounties = useBounties().data ?? [];
  const now = useNow(15_000);
  const rush = events.rushHour;
  const set = setById(events.featuredSetId);
  const daysLeft = Math.max(1, Math.ceil((events.featuredEndsAt - now) / 86_400_000));
  const rushOn = rush != null && now >= rush.start && now < rush.end;
  const near = bounties[0];

  return (
    <ul className="mt-2 grid gap-x-8 gap-y-3 sm:grid-cols-3">
      {rush && (
        <Item icon={Clock} live={rushOn} title={rushOn ? 'Rush hour now' : now < rush.start ? 'Rush hour today' : 'Rush hour is over'}>
          {rushOn
            ? `×${RUSH_HOUR_XP} XP on every catch, ${mins(rush.end - now)} left`
            : now < rush.start
              ? `${clock(rush.start)} to ${clock(rush.end)}: every catch ×${RUSH_HOUR_XP} XP`
              : 'A new one tomorrow.'}
        </Item>
      )}
      <Item icon={LayoutGrid} title={`${set.name} week`} to="/profile#collection">
        Its planes are worth ×{FEATURED_SET_XP} XP. {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left.
      </Item>
      <Item icon={Crown} live={bounties.length > 0} title={bounties.length ? `${bounties.length} ${bounties.length === 1 ? 'bounty' : 'bounties'} in your area` : 'No bounties right now'} to={near ? `/map?plane=${near.hex}` : undefined}>
        {near
          ? `${near.airlineName ?? near.callsign} ${near.typeName}, ${near.etaS === 0 ? 'in your zone now' : near.etaS != null ? `reaches your zone in ${mins(near.etaS * 1000)}` : `${near.distanceKm} km away`}. ×${BOUNTY_XP} XP.`
          : `Legendary planes are worth ×${BOUNTY_XP} XP while they're around.`}
      </Item>
    </ul>
  );
}

function Item({ icon: Icon, title, children, live, to }: { icon: LucideIcon; title: string; children: React.ReactNode; live?: boolean; to?: string }) {
  const head = (
    <span className="flex items-center gap-1.5 font-display text-lg font-semibold leading-tight">
      <Icon size={17} strokeWidth={2.25} className={live ? 'text-coral-dark' : 'text-ink-muted'} aria-hidden />
      {title}
      {live && <span className="size-1.5 rounded-full bg-coral-dark motion-safe:animate-pulse" aria-hidden />}
    </span>
  );
  return (
    <li className="min-w-0">
      {to ? (
        <Link to={to} className="group block">
          <span className="group-hover:underline group-hover:decoration-cloud-300 group-hover:underline-offset-4">{head}</span>
          <span className="mt-0.5 block text-sm text-ink-muted">{children}</span>
        </Link>
      ) : (
        <>
          {head}
          <span className="mt-0.5 block text-sm text-ink-muted">{children}</span>
        </>
      )}
    </li>
  );
}

function Boosts({ counts }: { counts: Record<BoostKind, number> }) {
  const { activate, busy } = useActivateBoost();
  const [error, setError] = useState<string | null>(null);
  return (
    <div>
      <ul className="mt-2 grid gap-x-8 gap-y-3 sm:grid-cols-3">
        {BOOST_KINDS.map((k) => (
          <BoostItem
            key={k}
            kind={k}
            count={counts[k]}
            busy={busy === k}
            onUse={async () => {
              setError(null);
              setError(await activate(k));
            }}
          />
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-sm text-ink">
          {error}
        </p>
      )}
    </div>
  );
}

function BoostItem({ kind, count, busy, onUse }: { kind: BoostKind; count: number; busy: boolean; onUse: () => void }) {
  const Icon = BOOST_ICON[kind];
  const running = useActiveBoost(kind);
  const now = useNow(15_000);
  return (
    <li className="flex items-center gap-2" title={BOOSTS[kind].effect}>
      <Icon size={18} strokeWidth={2} className={running ? 'text-coral-dark' : count ? 'text-ink' : 'text-ink-faint'} aria-hidden />
      <span className={`leading-tight ${count || running ? '' : 'text-ink-faint'}`}>
        <span className="block font-medium">
          {BOOSTS[kind].name} <span className="tabular text-ink-muted">×{count}</span>
        </span>
        <span className="block text-xs text-ink-muted">{running ? `Running, ${mins(running - now)} left` : BOOSTS[kind].effect}</span>
      </span>
      {!running && count > 0 && (
        <Button size="sm" variant="secondary" onClick={onUse} loading={busy} className="ml-1">
          Use
        </Button>
      )}
    </li>
  );
}
