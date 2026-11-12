import { BOOSTS, BOUNTY_XP, RUSH_HOUR_XP } from '@tw/shared';
import { Clock, Crown, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { useBounties, useNow, useProgress } from '../lib/goals.tsx';
import { BOOST_ICON } from './BoostsPanel.tsx';
import { InfoTip } from './InfoTip.tsx';

const mins = (ms: number) => `${Math.max(1, Math.ceil(ms / 60_000))} min`;

/**
 * One line at the top of the Radar page, only about right now: rush hour, or a bounty heading
 * into your zones. When neither is on, it isn't shown at all. Boosts live in the Hangar; the ones
 * running show beside the scope (ActiveBoosts).
 */
export function GoalsStrip() {
  const progress = useProgress().data;
  const bounties = useBounties().data ?? [];
  const now = useNow(15_000);
  if (!progress) return null;

  const rush = progress.events.rushHour;
  const rushOn = rush != null && now >= rush.start && now < rush.end;
  // Only bounties you can actually get: inside or heading into one of your zones.
  const bounty = bounties.find((b) => b.etaS != null);

  const items: React.ReactNode[] = [];
  if (rushOn) {
    items.push(
      <Now key="rush" icon={Clock} hot>
        <b className="font-semibold">Rush hour.</b> Every catch ×{RUSH_HOUR_XP} XP for {mins(rush!.end - now)}.
      </Now>,
    );
  }
  if (bounty) {
    items.push(
      <Now key="bounty" icon={Crown} hot>
        <Link to={`/map?plane=${bounty.hex}`} className="underline decoration-cloud-300 underline-offset-4 hover:decoration-ink">
          <b className="font-semibold">Bounty:</b> {bounty.airlineName ?? bounty.callsign} {bounty.typeName}
        </Link>{' '}
        {bounty.etaS === 0 ? 'is in your zone now' : `reaches your zone in ${mins(bounty.etaS! * 1000)}`}, ×{BOUNTY_XP} XP.
      </Now>,
    );
  }
  if (items.length === 0) return null;
  return (
    <div data-tour="events" className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px]">
      {items}
      <InfoTip topic="events" />
    </div>
  );
}

function Now({ icon: Icon, hot, children }: { icon: LucideIcon; hot?: boolean; children: React.ReactNode }) {
  return (
    <p className="flex items-center gap-1.5">
      <Icon size={17} strokeWidth={2.25} className={`shrink-0 ${hot ? 'text-coral-dark' : 'text-ink-muted'}`} aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/** Beside the scope: the boosts running right now, with time left. Nothing when none are on. */
export function ActiveBoosts() {
  const progress = useProgress().data;
  const now = useNow(15_000);
  const running = (progress?.active ?? []).filter((a) => new Date(a.endsAt).getTime() > now);
  if (!running.length) return null;
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      {running.map((a) => {
        const Icon = BOOST_ICON[a.kind];
        return (
          <span key={a.kind} className="inline-flex items-center gap-1 font-medium">
            <Icon size={15} strokeWidth={2.25} className="text-coral-dark" aria-hidden />
            {BOOSTS[a.kind].name} on, {mins(new Date(a.endsAt).getTime() - now)} left
          </span>
        );
      })}
      <Link to="/hangar#boosts" className="text-ink-muted underline decoration-cloud-300 underline-offset-4 hover:text-ink">
        Boosts
      </Link>
    </p>
  );
}
