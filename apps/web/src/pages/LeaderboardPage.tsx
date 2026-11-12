import { rankFor, type LeaderboardEntry } from '@tw/shared';
import { Radar, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button, buttonClass, Segmented } from '../components/Button.tsx';
import { InviteDialog } from '../components/InviteDialog.tsx';
import { RarityMark } from '../components/RarityMark.tsx';
import { useLeaderboard } from '../lib/api.ts';
import { pilotId, usePilotName } from '../lib/pilot.ts';
import { usePageTour } from '../lib/tour.tsx';
import { LEADERBOARD_TOUR } from '../lib/tours.ts';

export function LeaderboardPage() {
  const [period, setPeriod] = useState<'week' | 'all'>('week');
  const [inviting, setInviting] = useState(false);
  const me = pilotId();
  const board = useLeaderboard(period, me);
  const entries = board.data?.entries ?? [];
  const you = board.data?.you ?? null;
  const youInTop = entries.some((e) => e.pilotId === me);
  usePageTour('leaderboard', LEADERBOARD_TOUR, board.data != null);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto grid max-w-5xl gap-x-16 gap-y-12 px-4 pb-20 pt-10 lg:grid-cols-[minmax(0,1fr)_260px] lg:px-8">
        <section>
          <h1 className="text-5xl leading-none">Leaderboard</h1>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-ink-muted">Pilots ranked by XP from catches the server has verified.</p>
            <Button variant="secondary" icon={UserPlus} onClick={() => setInviting(true)}>
              Invite friends
            </Button>
          </div>
          {inviting && <InviteDialog onClose={() => setInviting(false)} />}
          <div data-tour="board-period" className="mt-6">
            <Segmented
              label="Time period"
              value={period}
              onChange={setPeriod}
              options={[
                { value: 'week', label: 'Last 7 days' },
                { value: 'all', label: 'All time' },
              ]}
            />
          </div>

          {board.isError && <p className="mt-6 text-ink-muted">Can't reach the leaderboard right now.</p>}

          {board.data && entries.length === 0 && (
            <div className="mt-6 border-t border-cloud-200 pt-6">
              <p className="text-ink-muted">
                No verified catches {period === 'week' ? 'in the last 7 days' : 'yet'}. Catch a plane on the scope to take first place.
              </p>
              <Link to="/" className={buttonClass('primary', 'md', 'mt-4 inline-flex')}>
                <Radar size={18} strokeWidth={2} aria-hidden /> Go to the scope
              </Link>
            </div>
          )}

          {entries.length > 0 && (
            <ol data-tour="board-list" className="mt-4 border-t border-cloud-200">
              {entries.map((e) => (
                <Row key={e.pilotId} entry={e} isYou={e.pilotId === me} />
              ))}
              {you && !youInTop && (
                <>
                  <li className="border-b border-cloud-200 py-2 pl-12 text-ink-faint" aria-hidden>
                    …
                  </li>
                  <Row entry={you} isYou />
                </>
              )}
            </ol>
          )}
        </section>

        <aside className="flex flex-col gap-10 lg:pt-3">
          <YouAre />
        </aside>
      </div>
    </div>
  );
}

function Row({ entry, isYou }: { entry: LeaderboardEntry; isYou: boolean }) {
  return (
    <li className={`relative flex items-center gap-4 border-b border-cloud-200 py-3.5 ${isYou ? 'bg-white/70' : ''}`}>
      {isYou && <span className="absolute inset-y-0 left-0 w-[3px] bg-coral" aria-hidden />}
      <span
        className={`tabular w-10 shrink-0 text-right font-display text-2xl font-semibold leading-none ${entry.rank <= 3 ? 'text-ink' : 'text-ink-faint'}`}
      >
        {entry.rank}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">
          {entry.displayName}
          {isYou && <span className="font-normal text-ink-muted"> (you)</span>}
        </p>
        <p className="text-sm text-ink-muted">
          {rankFor(entry.xp).rank.title}, {entry.catches} {entry.catches === 1 ? 'catch' : 'catches'}
        </p>
      </div>
      {entry.bestTier && <RarityMark tier={entry.bestTier} className="hidden sm:inline-flex" />}
      <span className="tabular w-24 pr-1 text-right">
        <span className="font-display text-xl font-semibold">{entry.xp.toLocaleString()}</span>
        <span className="text-ink-muted"> XP</span>
      </span>
    </li>
  );
}

/** Who you appear as, and where to change it. */
function YouAre() {
  const name = usePilotName();
  return (
    <section data-tour="board-you">
      <h2 className="text-xl">You appear as</h2>
      <p className="mt-1 font-semibold">{name}</p>
      <Link to="/hangar#settings" className="mt-1 inline-block text-ink-muted underline decoration-cloud-300 underline-offset-4 hover:text-ink">
        Change your name or photo in Settings
      </Link>
    </section>
  );
}
