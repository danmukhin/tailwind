import { rankFor } from '@tw/shared';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { RarityMark } from '../components/RarityMark.tsx';
import { useLeaderboard } from '../lib/api.ts';
import { pilotId, savePilotName, usePilotName } from '../lib/pilot.ts';

export function LeaderboardPage() {
  const [period, setPeriod] = useState<'week' | 'all'>('week');
  const me = pilotId();
  const board = useLeaderboard(period, me);
  const entries = board.data?.entries ?? [];
  const you = board.data?.you ?? null;
  const youInTop = entries.some((e) => e.pilotId === me);

  const option = (active: boolean) =>
    `rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${active ? 'bg-white text-ink shadow-soft' : 'text-ink-muted hover:text-ink'}`;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto grid max-w-5xl gap-8 px-4 pb-16 pt-6 lg:grid-cols-[1fr_300px] lg:px-8">
        <section>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-4xl font-semibold tracking-tight">Leaderboard</h1>
              <p className="mt-1 text-ink-muted">Pilots ranked by XP from catches the server has verified.</p>
            </div>
            <div role="group" aria-label="Time period" className="inline-flex gap-1 rounded-lg bg-cloud-100 p-1">
              <button className={option(period === 'week')} onClick={() => setPeriod('week')} aria-pressed={period === 'week'}>
                Last 7 days
              </button>
              <button className={option(period === 'all')} onClick={() => setPeriod('all')} aria-pressed={period === 'all'}>
                All time
              </button>
            </div>
          </div>

          {board.isError && <p className="mt-6 rounded-card bg-white px-5 py-4 text-ink-muted">Can't reach the leaderboard right now.</p>}

          {board.data && entries.length === 0 && (
            <p className="mt-6 rounded-card bg-white px-5 py-6 text-ink-muted">
              No verified catches {period === 'week' ? 'in the last 7 days' : 'yet'}. Catch a plane on the{' '}
              <Link to="/" className="font-medium text-ink underline underline-offset-2">
                scope
              </Link>{' '}
              to take first place.
            </p>
          )}

          {entries.length > 0 && (
            <ol className="mt-6 flex flex-col gap-1.5">
              {entries.map((e) => (
                <Row key={e.pilotId} entry={e} isYou={e.pilotId === me} />
              ))}
              {you && !youInTop && (
                <>
                  <li className="px-4 py-1 text-center text-ink-faint" aria-hidden>
                    ⋯
                  </li>
                  <Row entry={you} isYou />
                </>
              )}
            </ol>
          )}
        </section>

        <aside className="flex flex-col gap-4">
          <NameCard />
          <section className="rounded-card bg-white px-5 py-4 text-sm text-ink-muted">
            <h2 className="text-base font-semibold text-ink">How it's scored</h2>
            <p className="mt-2">
              Each catch is checked by the server: the plane must be live, airborne and within 15 km of where you're spotting from.
              XP follows the same rules as the scope, including half XP near airports and less for repeats.
            </p>
            <p className="mt-2">Catches from before the leaderboard existed stay in your hangar but don't count here.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}

function Row({ entry, isYou }: { entry: import('@tw/shared').LeaderboardEntry; isYou: boolean }) {
  const medal = ['#EDA100', '#8B96B0', '#C98A5A'][entry.rank - 1];
  return (
    <li className={`flex items-center gap-4 rounded-card px-4 py-3 ${isYou ? 'bg-coral-soft' : 'bg-white'}`}>
      <span
        className="tabular flex size-8 shrink-0 items-center justify-center rounded-lg font-display font-semibold"
        style={{ backgroundColor: medal ? `${medal}55` : '#E8EDFA', color: '#1E2A4A' }}
      >
        {entry.rank}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">
          {entry.displayName}
          {isYou && <span className="font-normal text-ink-muted"> (you)</span>}
        </p>
        <p className="text-xs text-ink-muted">
          {rankFor(entry.xp).rank.title}, {entry.catches} {entry.catches === 1 ? 'catch' : 'catches'}
        </p>
      </div>
      {entry.bestTier && <RarityMark tier={entry.bestTier} className="hidden sm:inline-flex" />}
      <span className="tabular w-20 text-right font-display text-lg font-semibold">{entry.xp.toLocaleString()} XP</span>
    </li>
  );
}

function NameCard() {
  const name = usePilotName();
  const [draft, setDraft] = useState(name);
  const [status, setStatus] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setStatus('Saving…');
    const err = await savePilotName(draft);
    setStatus(err ?? 'Saved.');
  };

  return (
    <form onSubmit={onSubmit} className="rounded-card bg-white px-5 py-4">
      <label htmlFor="pilot-name" className="text-base font-semibold">
        Your pilot name
      </label>
      <p className="mt-1 text-sm text-ink-muted">Shown to other pilots on the leaderboard.</p>
      <div className="mt-3 flex gap-2">
        <input
          id="pilot-name"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={24}
          className="min-w-0 flex-1 rounded-lg bg-cloud px-3 py-2 outline-none ring-1 ring-cloud-200 focus:ring-2 focus:ring-coral"
        />
        <button type="submit" className="rounded-lg bg-coral px-4 py-2 font-medium text-ink hover:bg-coral-dark hover:text-white">
          Save
        </button>
      </div>
      {status && (
        <p className="mt-2 text-sm text-ink-muted" aria-live="polite">
          {status}
        </p>
      )}
    </form>
  );
}
