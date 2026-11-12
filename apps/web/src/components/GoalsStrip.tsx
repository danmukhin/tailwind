import { BOOST_KINDS, BOOSTS, BOUNTY_XP, RUSH_HOUR_XP, type BoostKind } from '@tw/shared';
import { Clock, Crown, Magnet, Timer, Wind, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useActivateBoost, useBounties, useNow, useProgress } from '../lib/goals.tsx';
import { Button } from './Button.tsx';
import { InfoTip } from './InfoTip.tsx';

const BOOST_ICON: Record<BoostKind, LucideIcon> = { lure: Magnet, tailwind: Wind, 'quick-settle': Timer };
const mins = (ms: number) => `${Math.max(1, Math.ceil(ms / 60_000))} min`;

/**
 * One line at the top of the Radar page, only about right now: an event that's on (rush hour,
 * a bounty heading your way), a boost that's running, and boosts you could use. When nothing is
 * going on, it isn't shown at all. The full picture lives in Profile.
 */
export function GoalsStrip() {
  const progress = useProgress().data;
  const bounties = useBounties().data ?? [];
  const now = useNow(15_000);
  const { activate, busy } = useActivateBoost();
  const [error, setError] = useState<string | null>(null);
  if (!progress) return null;

  const rush = progress.events.rushHour;
  const rushOn = rush != null && now >= rush.start && now < rush.end;
  // Only bounties you can actually get: inside or heading into one of your zones.
  const bounty = bounties.find((b) => b.etaS != null);
  const held = BOOST_KINDS.filter((k) => progress.boosts[k] > 0);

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
  for (const a of progress.active) {
    const left = new Date(a.endsAt).getTime() - now;
    if (left <= 0) continue;
    items.push(
      <Now key={`run-${a.kind}`} icon={BOOST_ICON[a.kind]} hot>
        <b className="font-semibold">{BOOSTS[a.kind].name} on</b> for {mins(left)}.
      </Now>,
    );
  }
  if (held.length) {
    items.push(
      <Now key="held" icon={BOOST_ICON[held[0]!]}>
        <span className="mr-1">Use a boost:</span>
        {held.map((k) => (
          <Button
            key={k}
            size="sm"
            variant="secondary"
            loading={busy === k}
            title={BOOSTS[k].effect}
            onClick={async () => {
              setError(null);
              setError(await activate(k));
            }}
            className="ml-1"
          >
            {BOOSTS[k].name}
            {progress.boosts[k] > 1 && <span className="tabular text-ink-muted">×{progress.boosts[k]}</span>}
          </Button>
        ))}
      </Now>,
    );
  }

  if (items.length === 0) return null;
  return (
    <div data-tour="events" className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-[15px]">
      {items}
      <InfoTip topic="events" />
      {error && (
        <p role="alert" className="basis-full text-sm">
          {error}
        </p>
      )}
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
