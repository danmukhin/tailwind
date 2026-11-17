import { RANKS, type LeaderboardEntry, type LeaderboardRecord, type LeaderboardResponse } from '@tw/shared';
import { Crown, Layers, Plane, Radar, Trophy, UserPlus, Zap, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Avatar } from '../components/Avatar.tsx';
import { Button, buttonClass, Segmented } from '../components/Button.tsx';
import { InviteDialog } from '../components/InviteDialog.tsx';
import { RarityMark } from '../components/RarityMark.tsx';
import { useLeaderboard } from '../lib/api.ts';
import { pilotId, usePilotName } from '../lib/pilot.ts';
import { usePageTour } from '../lib/tour.tsx';
import { LEADERBOARD_TOUR } from '../lib/tours.ts';

const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
const title = (level: number) => RANKS[level - 1]?.title ?? '';

/**
 * The leaderboard: a podium for the top three, where you stand and who's next to pass, every pilot
 * with their best catch, and the period's records.
 */
export function LeaderboardPage() {
  const [period, setPeriod] = useState<'week' | 'all'>('week');
  const [inviting, setInviting] = useState(false);
  const me = pilotId();
  const board = useLeaderboard(period, me);
  const data = board.data;
  const entries = data?.entries ?? [];
  const you = data?.you ?? null;
  const youInTop = entries.some((e) => e.pilotId === me);
  const leaderXp = entries[0]?.xp ?? 0;
  usePageTour('leaderboard', LEADERBOARD_TOUR, data != null);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto grid max-w-5xl gap-x-16 gap-y-12 px-4 pb-20 pt-10 lg:grid-cols-[minmax(0,1fr)_260px] lg:px-8">
        <section>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h1 className="text-5xl leading-none">Leaderboard</h1>
            <Button variant="secondary" icon={UserPlus} onClick={() => setInviting(true)}>
              Invite friends
            </Button>
          </div>
          {inviting && <InviteDialog onClose={() => setInviting(false)} />}
          <div data-tour="board-period" className="mt-5">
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

          {data && entries.length === 0 && (
            <div className="mt-8 border-t border-cloud-200 pt-6">
              <p className="text-ink-muted">No verified catches {period === 'week' ? 'in the last 7 days' : 'yet'}. Catch a plane to take first place.</p>
              <Link to="/radar" className={buttonClass('primary', 'md', 'mt-4 inline-flex')}>
                <Radar size={18} strokeWidth={2} aria-hidden /> Go to the radar
              </Link>
            </div>
          )}

          {entries.length > 0 && (
            <>
              <Podium entries={entries.slice(0, 3)} me={me} onInvite={() => setInviting(true)} />
              <Standing data={data!} />

              <ol data-tour="board-list" className="mt-8 border-t border-cloud-200">
                {entries.map((e) => (
                  <Row key={e.pilotId} entry={e} isYou={e.pilotId === me} leaderXp={leaderXp} />
                ))}
                {you && !youInTop && (
                  <>
                    <li className="border-b border-cloud-200 py-2 pl-12 text-ink-faint" aria-hidden>
                      …
                    </li>
                    <Row entry={you} isYou leaderXp={leaderXp} />
                  </>
                )}
              </ol>
            </>
          )}
        </section>

        <aside className="flex flex-col gap-10 lg:pt-16">
          {data && entries.length > 0 && <Records records={data.records} period={period} me={me} />}
          <YouAre />
        </aside>
      </div>
    </div>
  );
}

/** First, second and third on steps of different heights; first in the middle. */
function Podium({ entries, me, onInvite }: { entries: LeaderboardEntry[]; me: string; onInvite: () => void }) {
  const order = [entries[1], entries[0], entries[2]];
  const height = ['h-16', 'h-24', 'h-10'];
  return (
    <div className="mt-8 grid grid-cols-3 items-end gap-3 sm:gap-6">
      {order.map((e, i) =>
        e ? (
          <div key={e.pilotId} className="flex min-w-0 flex-col items-center text-center">
            {e.rank === 1 && <Crown size={22} strokeWidth={2.25} className="mb-1 text-coral-dark" aria-label="Leader" />}
            <Avatar src={e.avatar} seed={e.pilotId} size={e.rank === 1 ? 72 : 56} className={e.pilotId === me ? 'ring-2 ring-coral ring-offset-2 ring-offset-cloud' : ''} />
            <p className="mt-2 w-full truncate font-semibold">{e.displayName}</p>
            <p className="tabular text-sm text-ink-muted">{e.xp.toLocaleString()} XP</p>
            <div className={`mt-2 flex w-full items-start justify-center rounded-t-md pt-1.5 ${height[i]} ${e.rank === 1 ? 'bg-ink text-white' : 'bg-cloud-200 text-ink'}`}>
              <span className="font-display text-2xl font-semibold leading-none">{e.rank}</span>
            </div>
          </div>
        ) : (
          <button
            key={`empty-${i}`}
            type="button"
            onClick={onInvite}
            className="group flex flex-col items-center text-center text-ink-faint focus-visible:outline-none"
          >
            <span className="flex size-14 items-center justify-center rounded-full border-2 border-dashed border-cloud-300 group-hover:border-ink-faint">
              <UserPlus size={20} aria-hidden />
            </span>
            <span className="mt-2 text-sm group-hover:text-ink">Invite a friend</span>
            <span className={`mt-2 w-full rounded-t-md border-2 border-b-0 border-dashed border-cloud-300 ${height[i]}`} aria-hidden />
          </button>
        ),
      )}
    </div>
  );
}

/** One line on where you are and what it takes to move up. */
function Standing({ data }: { data: LeaderboardResponse }) {
  const you = data.you;
  if (!you) {
    return <p className="mt-6 border-l-2 border-coral pl-3">You're not on the board {data.period === 'week' ? 'this week' : 'yet'}. One catch puts you on it.</p>;
  }
  const second = data.entries[1];
  return (
    <p className="mt-6 border-l-2 border-coral pl-3">
      You're <span className="font-semibold">{ordinal(you.rank)}</span>
      {data.above ? (
        <>
          . <span className="tabular font-semibold">{data.above.gap.toLocaleString()} XP</span> more passes {data.above.displayName}.
        </>
      ) : second ? (
        <>
          , ahead of {second.displayName} by <span className="tabular font-semibold">{(you.xp - second.xp).toLocaleString()} XP</span>.
        </>
      ) : (
        <>, and the only pilot so far. Invite friends to race you.</>
      )}
    </p>
  );
}

function Row({ entry, isYou, leaderXp }: { entry: LeaderboardEntry; isYou: boolean; leaderXp: number }) {
  return (
    <li className={`relative grid grid-cols-[2.5rem_auto_minmax(0,1fr)_auto] items-center gap-x-3 border-b border-cloud-200 py-3 pr-1 ${isYou ? 'bg-white/70' : ''}`}>
      {isYou && <span className="absolute inset-y-0 left-0 w-[3px] bg-coral" aria-hidden />}
      <span className={`tabular text-right font-display text-2xl font-semibold leading-none ${entry.rank <= 3 ? 'text-ink' : 'text-ink-faint'}`}>{entry.rank}</span>
      <Avatar src={entry.avatar} seed={entry.pilotId} size={40} />
      <div className="min-w-0">
        <p className="truncate font-semibold">
          {entry.displayName}
          {isYou && <span className="font-normal text-ink-muted"> (you)</span>}
        </p>
        <p className="truncate text-sm text-ink-muted">
          Level {entry.level} {title(entry.level)}, {entry.catches} {entry.catches === 1 ? 'catch' : 'catches'}, {entry.types} {entry.types === 1 ? 'type' : 'types'}
        </p>
        {entry.best && (
          <p className="mt-0.5 flex min-w-0 items-center gap-2 text-sm">
            <span className="truncate">
              Best: {entry.best.airlineName ? `${entry.best.airlineName} ` : ''}
              {entry.best.typeName}
            </span>
            <RarityMark tier={entry.best.tier} className="shrink-0" />
          </p>
        )}
        {/* XP against the leader */}
        <div className="mt-1.5 h-1 max-w-xs overflow-hidden rounded-sm bg-cloud-200" aria-hidden>
          <div className={`h-full ${isYou ? 'bg-coral' : 'bg-ink/60'}`} style={{ width: `${leaderXp ? Math.max(3, (entry.xp / leaderXp) * 100) : 0}%` }} />
        </div>
      </div>
      <span className="tabular text-right">
        <span className="font-display text-xl font-semibold">{entry.xp.toLocaleString()}</span>
        <span className="text-ink-muted"> XP</span>
      </span>
    </li>
  );
}

function Records({ records, period, me }: { records: LeaderboardResponse['records']; period: 'week' | 'all'; me: string }) {
  const items: { icon: LucideIcon; label: string; r: LeaderboardRecord | null }[] = [
    { icon: Trophy, label: 'Rarest catch', r: records.rarest },
    { icon: Zap, label: 'Biggest single catch', r: records.biggest },
    { icon: Plane, label: 'Most catches', r: records.mostCatches },
    { icon: Layers, label: 'Most aircraft types', r: records.mostTypes },
  ];
  return (
    <section>
      <h2 className="text-xl">{period === 'week' ? 'This week’s records' : 'All-time records'}</h2>
      <ul className="mt-3 grid gap-4">
        {items.map(({ icon: Icon, label, r }) =>
          r ? (
            <li key={label} className="flex gap-2.5">
              <Icon size={18} strokeWidth={2} className="mt-0.5 shrink-0 text-coral-dark" aria-hidden />
              <div className="min-w-0">
                <p className="text-sm text-ink-muted">{label}</p>
                <p className="font-semibold leading-tight">{r.value}</p>
                <p className="text-sm text-ink-muted">
                  {r.pilotId === me ? 'You' : r.displayName}
                  {r.detail && label !== 'Rarest catch' ? `, ${r.detail}` : ''}
                </p>
              </div>
            </li>
          ) : null,
        )}
      </ul>
    </section>
  );
}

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
