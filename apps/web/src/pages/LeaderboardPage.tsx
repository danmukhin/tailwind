import { RANKS, RARITY_TIERS, type LeaderboardEntry, type LeaderboardResponse, type RarityTier } from '@tw/shared';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Avatar } from '../components/Avatar.tsx';
import { Button, buttonClass, Segmented } from '../components/Button.tsx';
import { InviteDialog } from '../components/InviteDialog.tsx';
import { useLeaderboard } from '../lib/api.ts';
import { TIER_HEX, TIER_INK, TIER_LABEL } from '../lib/format.ts';
import { useReducedMotion } from '../lib/motion.ts';
import { pilotId, usePilotName } from '../lib/pilot.ts';
import { usePageTour } from '../lib/tour.tsx';
import { LEADERBOARD_TOUR } from '../lib/tours.ts';

const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
const title = (level: number) => RANKS[level - 1]?.title ?? '';

/**
 * The leaderboard as an airport departures board (chosen 2026-12-11): split-flap position and XP,
 * each pilot's best catch, a status column like a flight's ("Leads", "+330 to pass maya"), and the
 * period's records as notices with three-letter codes.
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
  usePageTour('leaderboard', LEADERBOARD_TOUR, data != null);

  return (
    <div className="h-full overflow-y-auto">
      <div className="page grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_260px]">
        <section>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h1 className="text-5xl leading-none">Leaderboard</h1>
            <Button variant="secondary" onClick={() => setInviting(true)}>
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
              <Link to="/" className={buttonClass('primary', 'md', 'mt-4 inline-flex')}>
                Go to the radar
              </Link>
            </div>
          )}

          {entries.length > 0 && (
            <>
              <Standing data={data!} />

              <div data-tour="board-list" className="mt-6">
                <div className={`${COLS} border-b border-ink pb-2 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted`} aria-hidden>
                  <span>Pos</span>
                  <span>Pilot</span>
                  <span className="hidden sm:block">Best catch</span>
                  <span className="text-right">XP</span>
                  <span className="hidden sm:block">Status</span>
                </div>
                <ol>
                  {entries.map((e, i) => (
                    <Row key={e.pilotId} entry={e} isYou={e.pilotId === me} status={statusFor(e, entries[i - 1], e.pilotId === me ? data!.above : null)} />
                  ))}
                  {you && !youInTop && (
                    <>
                      <li className="border-b border-cloud-200 py-2 pl-3 font-mono text-ink-faint" aria-hidden>
                        …
                      </li>
                      <Row entry={you} isYou status={statusFor(you, undefined, data!.above)} />
                    </>
                  )}
                </ol>
              </div>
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

/** One line on where you are and what it takes to move up. */
function Standing({ data }: { data: LeaderboardResponse }) {
  const you = data.you;
  if (!you) {
    return <p className="mt-6">You're not on the board {data.period === 'week' ? 'this week' : 'yet'}. One catch puts you on it.</p>;
  }
  const second = data.entries[1];
  return (
    <p className="mt-6">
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

/** The board's columns: position, pilot, best catch, XP, status (best catch and status fold away on phones). */
const COLS = 'grid grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-x-3 sm:grid-cols-[60px_minmax(0,0.9fr)_minmax(0,1.3fr)_auto_128px] sm:gap-x-4';

type Status = { text: string; tone: 'lead' | 'you' | 'other' };

/** A flight-style status: the leader leads, you see what passes the next pilot, others how far behind they are. */
function statusFor(e: LeaderboardEntry, prev: LeaderboardEntry | undefined, above: LeaderboardResponse['above']): Status {
  if (e.rank === 1) return { text: 'Leads', tone: 'lead' };
  if (above) return { text: `+${above.gap.toLocaleString()} to pass ${above.displayName}`, tone: 'you' };
  if (!prev) return { text: '', tone: 'other' };
  const gap = prev.xp - e.xp;
  return { text: gap === 0 ? 'Tied' : `${gap.toLocaleString()} behind`, tone: 'other' };
}

const STATUS_TONE: Record<Status['tone'], string> = { lead: 'text-ink', you: 'text-jade', other: 'text-ink-faint' };

function Row({ entry, isYou, status }: { entry: LeaderboardEntry; isYou: boolean; status: Status }) {
  const statusEl = status.text ? <span className={`font-mono text-xs uppercase tracking-[0.05em] ${STATUS_TONE[status.tone]}`}>{status.text}</span> : null;
  return (
    <li className={`${COLS} border-b border-cloud-200 py-3 ${isYou ? 'bg-white' : ''}`}>
      <Flap text={String(entry.rank).padStart(2, '0')} dim={entry.rank > 3} label={`${ordinal(entry.rank)} place`} />
      <div className="flex min-w-0 items-center gap-2.5">
        <Avatar src={entry.avatar} seed={entry.pilotId} size={28} />
        <div className="min-w-0">
          <p className="truncate font-semibold leading-tight">
            {entry.displayName}
            {isYou && <span className="font-normal text-ink-muted"> (you)</span>}
          </p>
          <p className="truncate text-sm text-ink-muted">
            Lvl {entry.level} {title(entry.level)}
          </p>
          {/* Phones: the status sits under the name */}
          {statusEl && <p className="mt-0.5 sm:hidden">{statusEl}</p>}
        </div>
      </div>
      <div className="hidden min-w-0 items-center gap-2 sm:flex">
        {entry.best ? (
          <>
            <TierTag tier={entry.best.tier} />
            <span className="truncate text-[15px]">
              {entry.best.airlineName ? `${entry.best.airlineName} ` : ''}
              {entry.best.typeName}
            </span>
          </>
        ) : (
          <span className="text-ink-faint">None yet</span>
        )}
      </div>
      <Flap text={entry.xp.toLocaleString()} small label={`${entry.xp.toLocaleString()} XP`} className="justify-self-end" />
      <span className="hidden sm:block">{statusEl}</span>
    </li>
  );
}

const DIGITS = '0123456789';

/**
 * Split-flap cells, like a departures board: each character in its own dark cell with the hinge
 * line across it. When the text changes the cells flick through a few characters and settle left
 * to right. Commas sit between cells.
 */
function Flap({ text, small = false, dim = false, label, className = '' }: { text: string; small?: boolean; dim?: boolean; label: string; className?: string }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(text);
  useEffect(() => {
    if (reduced) {
      setShown(text);
      return;
    }
    let step = 0;
    const steps = 6 + text.length * 2;
    const t = window.setInterval(() => {
      step++;
      if (step >= steps) {
        setShown(text);
        clearInterval(t);
        return;
      }
      setShown(
        [...text]
          .map((ch, i) => (DIGITS.includes(ch) && step < 6 + i * 2 ? DIGITS[Math.floor(Math.random() * 10)] : ch))
          .join(''),
      );
    }, 40);
    return () => clearInterval(t);
  }, [text, reduced]);

  const cell = small ? 'h-[21px] w-[14px] text-[13px]' : 'h-7 w-[19px] text-[17px]';
  return (
    <span role="img" aria-label={label} className={`inline-flex items-center gap-[2px] font-mono ${className}`}>
      {[...shown].map((ch, i) =>
        ch === ',' ? (
          <span key={i} className="-mx-px self-end text-xs text-ink-muted" aria-hidden>
            ,
          </span>
        ) : (
          <span
            key={i}
            aria-hidden
            className={`relative inline-flex items-center justify-center rounded-[2px] ${cell} ${dim ? 'bg-cloud-300 text-ink' : 'bg-ink text-white'}`}
          >
            {ch}
            <span className={`absolute inset-x-0 top-1/2 h-px ${dim ? 'bg-cloud/60' : 'bg-cloud/25'}`} />
          </span>
        ),
      )}
    </span>
  );
}

/** The rarity in the app's outlined tag style (as on callsigns). */
function TierTag({ tier }: { tier: RarityTier }) {
  return (
    <span
      className="inline-flex shrink-0 items-center whitespace-nowrap rounded-[3px] px-1.5 pb-px pt-0.5 font-mono text-[11px] uppercase leading-tight tracking-[0.04em]"
      style={{ color: TIER_INK[tier], boxShadow: `inset 0 0 0 1.5px ${TIER_HEX[tier]}` }}
    >
      {TIER_LABEL[tier]}
    </span>
  );
}

/** The period's records as board notices: a three-letter code where an icon used to be. */
function Records({ records, period, me }: { records: LeaderboardResponse['records']; period: 'week' | 'all'; me: string }) {
  const who = (r: { pilotId: string; displayName: string }) => (r.pilotId === me ? 'you' : r.displayName);
  const rarestTier = records.rarest && (RARITY_TIERS as readonly string[]).includes(records.rarest.detail) ? (records.rarest.detail as RarityTier) : null;
  const items = [
    records.rarest && { code: 'RAR', value: records.rarest.value, tag: rarestTier, note: `Rarest catch, by ${who(records.rarest)}` },
    records.biggest && { code: 'MAX', value: records.biggest.value, tag: null, note: `Biggest single catch, ${who(records.biggest)}${records.biggest.detail ? `, ${records.biggest.detail}` : ''}` },
    records.mostCatches && { code: 'CNT', value: records.mostCatches.value, tag: null, note: `Most catches, ${who(records.mostCatches)}` },
    records.mostTypes && { code: 'TYP', value: records.mostTypes.value, tag: null, note: `Most aircraft types, ${who(records.mostTypes)}` },
  ].filter((x) => x != null);
  return (
    <section>
      <h2 className="border-b border-ink pb-2 font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">Notices · {period === 'week' ? 'this week' : 'all time'}</h2>
      <ul>
        {items.map((it) => (
          <li key={it.code} className="grid grid-cols-[44px_minmax(0,1fr)] gap-2.5 border-b border-cloud-200 py-2.5">
            <span className="font-mono text-xs leading-5 tracking-[0.06em] text-ink-muted">{it.code}</span>
            <div className="min-w-0">
              <p className="font-display text-[17px] font-semibold leading-tight">
                {it.value} {it.tag && <TierTag tier={it.tag} />}
              </p>
              <p className="mt-0.5 text-sm text-ink-muted">{it.note}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function YouAre() {
  const name = usePilotName();
  return (
    <section data-tour="board-you">
      <h2 className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">Flying as</h2>
      <p className="mt-1 font-display text-[22px] font-semibold leading-tight">{name}</p>
      <Link to="/settings" className={buttonClass('secondary', 'sm', 'mt-3')}>
        Change name or photo
      </Link>
    </section>
  );
}
