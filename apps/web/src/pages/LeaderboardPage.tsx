import { PERK_NAME, PERK_OF, PERKS, RANKS, RARITY_TIERS, STREAK_BONUS, type RecordKey, type LeaderboardEntry, type LeaderboardPeriod, type LeaderboardResponse, type PerksResponse, type RarityTier, type TieBreak } from '@tw/shared';
import { RankWings } from '../components/RankWings.tsx';
import { Crosshair, Gauge, PlaneLanding, Wind, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { AirportBoard } from '../components/AirportBoard.tsx';
import { Avatar } from '../components/Avatar.tsx';
import { Button, buttonClass, Segmented } from '../components/Button.tsx';
import { InviteDialog } from '../components/InviteDialog.tsx';
import { useGameStreaks, useLeaderboard, usePerks, usePilotHangar } from '../lib/api.ts';
import { GAME_INFO, type GameKind } from '../games/index.ts';
import { useQueryClient } from '@tanstack/react-query';
import { TierTag } from '../components/TierTag.tsx';
import { useToast } from '../components/Toaster.tsx';
import { dareText, INK, TIER_HEX, TIER_LABEL, TIER_TEXT } from '../lib/format.ts';
import { useReducedMotion } from '../lib/motion.ts';
import { pilotId, sendPerk, usePilotName } from '../lib/pilot.ts';
import { listText } from '../lib/milestones.tsx';

const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
const title = (level: number) => RANKS[level - 1]?.title ?? '';

/**
 * The leaderboard as an airport departures board (chosen 2026-12-11): split-flap position and XP,
 * each pilot's best catch, a status column like a flight's ("Leads", "+330 to pass maya"), and the
 * period's records as notices with three-letter codes.
 */
export function LeaderboardPage() {
  const [period, setPeriod] = useState<LeaderboardPeriod>('week');
  // Pilots or airports (2026-12-13). Airports only shows on the dev server while My Airport is built.
  const [kind, setKind] = useState<'pilots' | 'airports'>('pilots');
  const airports = import.meta.env.DEV && kind === 'airports';
  const [inviting, setInviting] = useState(false);
  /** The pilot whose hangar is being peeked at (their board entry: its key, and whether it's you). */
  const [peek, setPeek] = useState<Peek | null>(null);
  const me = pilotId();
  const board = useLeaderboard(period, me);
  const data = board.data;
  const entries = data?.entries ?? [];
  const you = data?.you ?? null;
  const youInTop = entries.some((e) => e.mine);
  const statusAt = (e: LeaderboardEntry, i: number) => statusFor(e, entries[i - 1], e.mine ? data!.above : null);
  const rest = entries.slice(3);

  return (
    <div className="h-full overflow-y-auto">
      <div className="page grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_260px]">
        <section>
          <h1 className="text-5xl leading-none">Leaderboard</h1>
          {import.meta.env.DEV && (
            <div className="mt-5">
              <Segmented
                label="Board"
                value={kind}
                onChange={setKind}
                options={[
                  { value: 'pilots', label: 'Pilots' },
                  { value: 'airports', label: 'Airports' },
                ]}
              />
            </div>
          )}
          {inviting && <InviteDialog onClose={() => setInviting(false)} />}
          {/* The period filter and Invite friends share one row */}
          {airports && <AirportBoard />}
          {!airports && (
          <>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <div data-tour="board-period">
            <Segmented
              label="Time period"
              value={period}
              onChange={setPeriod}
              options={[
                { value: 'day', label: 'Today' },
                { value: 'week', label: 'Last 7 days' },
                { value: 'all', label: 'All time' },
              ]}
            />
            </div>
            <Button variant="secondary" onClick={() => setInviting(true)}>
              Invite friends
            </Button>
          </div>

          {board.isError && <p className="mt-6 text-ink-muted">Can't reach the leaderboard right now.</p>}

          {data && entries.length === 0 && (
            <div className="mt-8 border-t border-cloud-200 pt-6">
              <p className="text-ink-muted">No verified catches {period === 'day' ? 'today' : period === 'week' ? 'in the last 7 days' : 'yet'}. Catch a plane to take first place.</p>
              <Link to="/" className={buttonClass('primary', 'md', 'mt-4 inline-flex')}>
                Go to the radar
              </Link>
            </div>
          )}

          {entries.length > 0 && (
            <>
              <Standing data={data!} />
              <Podium entries={entries.slice(0, 3)} statusAt={statusAt} onOpen={setPeek} onInvite={() => setInviting(true)} />

              <div data-tour="board-list" className="mt-8">
                {(rest.length > 0 || (you && !youInTop)) && (
                <div className={`${COLS} border-b border-ink pb-2 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted`} aria-hidden>
                  <span>Pos</span>
                  <span>Pilot</span>
                  <span className="hidden sm:block">Best catch</span>
                  <span className="text-right">XP</span>
                  <span className="hidden sm:block">Status</span>
                </div>
                )}
                <ol>
                  {rest.map((e, k) => (
                    <Row key={e.key} entry={e} status={statusAt(e, k + 3)} onOpen={setPeek} />
                  ))}
                  {you && !youInTop && (
                    <>
                      <li className="border-b border-cloud-200 py-2 pl-3 font-mono text-ink-faint" aria-hidden>
                        …
                      </li>
                      <Row entry={you} status={statusFor(you, undefined, data!.above)} onOpen={setPeek} />
                    </>
                  )}
                </ol>
                {/* How ties are split (2026-12-14, the user: "fewer catches wins"), when there's one to explain. */}
                {entries.some((e, i) => i > 0 && e.xp === entries[i - 1]!.xp) && (
                  <p className="mt-3 text-sm text-ink-muted">Level on XP? Fewer catches goes higher: more XP for each plane.</p>
                )}
              </div>
            </>
          )}
          <GameStreaks onOpen={setPeek} />
          </>
          )}
        </section>

        <aside className="flex flex-col gap-10 lg:pt-16">
          {!airports && data && entries.length > 0 && <Records records={data.records} period={period} />}
          <YouAre />
        </aside>
      </div>
      {peek && <PilotPeek peek={peek} onClose={() => setPeek(null)} />}
    </div>
  );
}

/** Whose hangar to peek at: the board's opaque key for them, and whether it's you. */
type Peek = { key: string; mine: boolean };

/** Step heights for 2nd, 1st and 3rd (1st in the middle, tallest). */
const STEP = ['h-28', 'h-36', 'h-24'];

/**
 * The top three on a podium above the board: photo, name, level, and a dark step with their
 * place in split-flap cells and their XP. Tap one to peek at their hangar. An empty place
 * invites a friend.
 */
function Podium({
  entries,
  statusAt,
  onOpen,
  onInvite,
}: {
  entries: LeaderboardEntry[];
  statusAt: (e: LeaderboardEntry, i: number) => Status;
  onOpen: (peek: Peek) => void;
  onInvite: () => void;
}) {
  return (
    <div className="mt-8 grid max-w-[600px] grid-cols-3 items-end gap-2 border-b-2 border-ink sm:gap-3">
      {[1, 0, 2].map((idx, col) => {
        const e = entries[idx];
        if (!e) {
          return (
            <button key={`open-${idx}`} type="button" onClick={onInvite} className="group flex flex-col items-center text-center outline-none focus-visible:ring-2 focus-visible:ring-ink">
              <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-ink-faint group-hover:text-ink">Open</span>
              <span className="mt-1 text-sm text-ink-muted group-hover:text-ink">Invite a friend</span>
              <span className={`mt-2 flex w-full items-start justify-center rounded-t-[3px] border-2 border-b-0 border-dashed border-cloud-300 pt-3 ${STEP[col]}`}>
                <Flap text={String(idx + 1)} dim large label={`${ordinal(idx + 1)} place, open`} />
              </span>
            </button>
          );
        }
        const st = statusAt(e, idx);
        const isYou = e.mine;
        return (
          <button
            key={e.key}
            type="button"
            onClick={() => onOpen(e)}
            aria-label={`${ordinal(idx + 1)}: ${e.displayName}, ${e.xp.toLocaleString()} XP. See their hangar.`}
            className="group flex min-w-0 flex-col items-center text-center outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-cloud"
          >
            {/* Wings pinned under the photo, so the narrow podium columns give the name their whole width */}
            <span className="relative">
              <Avatar src={e.avatar} seed={e.key} size={idx === 0 ? 64 : 52} />
              {e.level >= 14 && (
                <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full bg-cloud px-1 leading-none">
                  <RankWings level={e.level} size={13} />
                </span>
              )}
            </span>
            <p className="mt-2.5 w-full truncate font-display text-lg font-semibold leading-tight">
              {e.displayName}
              {isYou && <span className="font-sans text-base font-normal text-ink-muted"> (you)</span>}
            </p>
            <p className="w-full truncate text-sm text-ink-muted">
              Lvl {e.level} {title(e.level)}
            </p>
            {/* Two short lines rather than cut off: podium columns are narrow on a phone */}
            {st.text && <p className={`mt-0.5 line-clamp-2 w-full break-words font-mono text-[11px] uppercase leading-tight tracking-[0.05em] ${STATUS_TONE[st.tone]}`}>{st.text}</p>}
            <span className={`mt-2 flex w-full flex-col items-center gap-2 rounded-t-[3px] bg-ink pt-3 transition-colors group-hover:bg-ink-hover dark:bg-cloud-300 dark:group-hover:bg-cloud-300/80 ${STEP[col]}`}>
              <Flap text={String(idx + 1)} dim large label={`${ordinal(idx + 1)} place`} />
              <span className="tabular font-mono text-xs text-white/80">{e.xp.toLocaleString()} XP</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * A photo in the hangar peek, with the photographer's credit on it once it loads (Planespotters asks
 * for it wherever a photo is shown; on the photo since 2026-12-13, like the hangar cards); a plain
 * panel if it's missing or fails.
 */
function PeekPhoto({ url, alt, credit }: { url: string | null; alt: string; credit: string | null }) {
  const [failed, setFailed] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const showing = url && failed !== url;
  return (
    <div className="relative aspect-[4/3] overflow-hidden rounded-[3px] bg-cloud-100">
      {showing && <img src={url} alt={alt} loading="lazy" className="size-full object-cover" onLoad={() => setLoaded(url)} onError={() => setFailed(url)} />}
      {showing && credit && loaded === url && (
        <span className="card-words absolute inset-x-1.5 bottom-1 truncate text-[10px] text-white/90">© {credit}</span>
      )}
    </div>
  );
}

/**
 * Peek into a pilot's hangar from the leaderboard: who they are, their totals, and their six
 * best planes (rarest first). Read-only.
 */
function PilotPeek({ peek, onClose }: { peek: Peek; onClose: () => void }) {
  const q = usePilotHangar(peek.key);
  const isYou = peek.mine;
  const d = q.data;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal aria-label={d ? `${d.displayName}'s hangar` : 'Pilot hangar'}>
      <div className="absolute inset-0 bg-ink/30 dark:bg-black/60" onClick={onClose} />
      <div className="relative max-h-[88vh] w-full max-w-[560px] overflow-y-auto rounded-t-xl bg-paper px-5 pb-6 pt-5 sm:rounded-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar src={d?.avatar} seed={peek.key} size={48} />
            <div className="min-w-0">
              <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">{isYou ? 'Your hangar' : 'Hangar'}</p>
              <h2 className="flex items-center gap-2 font-display text-2xl font-semibold leading-tight">
                <span className="min-w-0 truncate">{d?.displayName ?? '…'}</span>
                {d && d.level >= 14 && <RankWings level={d.level} size={16} />}
              </h2>
              {d && (
                <p className="text-sm text-ink-muted">
                  Lvl {d.level} {title(d.level)}
                </p>
              )}
            </div>
          </div>
          <Button variant="ghost" size="sm" icon={X} onClick={onClose} aria-label="Close" className="!px-2" />
        </div>

        {q.isError && <p className="mt-5 text-ink-muted">Couldn't load their hangar right now.</p>}
        {!d && !q.isError && <p className="mt-5 text-ink-muted">Loading…</p>}
        {d && (
          <>
            <dl className="mt-5 grid grid-cols-4 border-y border-cloud-200 py-3">
              {[
                ['XP', d.xp.toLocaleString()],
                ['Catches', d.catches.toLocaleString()],
                ['Types', d.types.toLocaleString()],
                ['Airlines', d.airlines.toLocaleString()],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted">{k}</dt>
                  <dd className="tabular mt-0.5 font-mono text-lg">{v}</dd>
                </div>
              ))}
            </dl>
            <h3 className="mt-5 font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">Best planes</h3>
            {d.planes.length === 0 ? (
              <p className="mt-2 text-ink-muted">No catches yet.</p>
            ) : (
              <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
                {d.planes.map((pl) => (
                  <li key={pl.hex} className="min-w-0">
                    <PeekPhoto url={pl.photo?.url ?? null} credit={pl.photo?.credit ?? null} alt={`${pl.airlineName ?? ''} ${pl.typeName}`.trim()} />
                    <div className="mt-1.5">
                      <TierTag tier={pl.tier} />
                    </div>
                    <p className="mt-1 truncate text-sm font-semibold leading-tight">{pl.airlineName ?? pl.callsign}</p>
                    <p className="truncate text-sm text-ink-muted">{pl.typeName}</p>
                  </li>
                ))}
              </ul>
            )}
            {isYou && (
              <Link to="/hangar" className={buttonClass('secondary', 'sm', 'mt-5')}>
                Open your hangar
              </Link>
            )}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** One line on where you are and what it takes to move up. */
function Standing({ data }: { data: LeaderboardResponse }) {
  const you = data.you;
  if (!you) {
    return <p className="mt-6">You're not on the board {data.period === 'day' ? 'today' : data.period === 'week' ? 'this week' : 'yet'}. One catch puts you on it.</p>;
  }
  const second = data.entries[1];
  return (
    <p className="mt-6">
      You're <span className="font-semibold">{ordinal(you.rank)}</span>
      {data.above?.tie ? (
        <>
          , level with {data.above.displayName} on XP, but {data.above.tie === 'catches' ? 'they did it in fewer catches' : 'they got there first'}.{' '}
          <span className="tabular font-semibold">1 XP</span> more passes them.
        </>
      ) : data.above ? (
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

function Row({ entry, status, onOpen }: { entry: LeaderboardEntry; status: Status; onOpen: (peek: Peek) => void }) {
  const isYou = entry.mine;
  const statusEl = status.text ? <span className={`font-mono text-xs uppercase tracking-[0.05em] ${STATUS_TONE[status.tone]}`}>{status.text}</span> : null;
  return (
    <li
      role="button"
      tabIndex={0}
      aria-label={`${entry.displayName}: see their hangar`}
      onClick={() => onOpen(entry)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(entry);
        }
      }}
      className={`${COLS} cursor-pointer border-b border-cloud-200 py-3 outline-none hover:bg-paper/70 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink ${isYou ? 'bg-white' : ''}`}
    >
      <Flap text={String(entry.rank).padStart(2, '0')} dim={entry.rank > 3} label={`${ordinal(entry.rank)} place`} />
      <div className="flex min-w-0 items-center gap-2.5">
        <Avatar src={entry.avatar} seed={entry.key} size={28} />
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 font-semibold leading-tight">
            <span className="min-w-0 truncate">
              {entry.displayName}
              {isYou && <span className="font-normal text-ink-muted"> (you)</span>}
            </span>
            {entry.level >= 14 && <RankWings level={entry.level} size={12} />}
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
function Flap({ text, small = false, large = false, dim = false, label, className = '' }: { text: string; small?: boolean; large?: boolean; dim?: boolean; label: string; className?: string }) {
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

  const cell = large ? 'h-11 w-8 text-[28px]' : small ? 'h-[21px] w-[14px] text-[13px]' : 'h-7 w-[19px] text-[17px]';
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
            className={`relative inline-flex items-center justify-center rounded-[2px] ${cell} ${dim ? 'bg-cloud-300 text-ink dark:bg-cloud-200' : 'bg-ink text-paper'}`}
          >
            {ch}
            <span className={`absolute inset-x-0 top-1/2 h-px ${dim ? 'bg-cloud/60' : 'bg-cloud/25'}`} />
          </span>
        ),
      )}
    </span>
  );
}

/** The period's records as board notices: a three-letter code where an icon used to be. */
/** "Lufthansa Boeing 747-8" → "Lufthansa 747-8": the maker's name doesn't fit on the board. */
const shortPlane = (s: string) => {
  const t = s.replace(/\b(Boeing|Airbus|Embraer|Bombardier|McDonnell Douglas|De Havilland Canada|ATR)\s+/gi, '');
  // "Qatar Airways A350-1000" → "Qatar A350-1000": only the airline's first word, so it fits one line.
  const words = t.split(' ');
  return words.length > 2 ? `${words[0]} ${words[words.length - 1]}` : t;
};

/** The period's records in the departure-board font on hairlines, no panel: the rarest plane in its
 *  tier's colour, top XP in jade, and a jade YOU cell on your own records. */
/** Why a record went to its holder in a tie. */
const TIE_BY: Record<TieBreak, string> = { catches: 'fewer catches', xp: 'more XP', first: 'got there first' };

/**
 * Game streaks (2026-12-16, the user: "do streaks and make a leaderboard on the leaderboard page for
 * the games", then "the streak should be for perfect games"): each catch game's best perfect streak, who holds it, and yours. All time, from when games
 * started being tracked; whatever period the board above shows. Tap a holder to peek at their hangar.
 */
function GameStreaks({ onOpen }: { onOpen: (peek: Peek) => void }) {
  const q = useGameStreaks(pilotId());
  const games = q.data?.games;
  if (!games) return null;
  const cols = 'grid grid-cols-[minmax(0,1.2fr)_3.5rem_minmax(0,1fr)_3rem] items-baseline gap-x-3';
  return (
    <section aria-labelledby="game-streaks" className="mt-14">
      <h2 id="game-streaks" className="text-3xl leading-none">
        Game streaks
      </h2>
      <p className="mt-2 text-sm text-ink-muted">
        Most perfect games in a row: won with no misses. A miss or a loss in that game ends the run. From the {STREAK_BONUS.from}rd in a row, a catch in that game earns +{Math.round(STREAK_BONUS.first * 100)}% XP, rising{' '}
        {Math.round(STREAK_BONUS.step * 100)}% each time to +{Math.round(STREAK_BONUS.max * 100)}%. Top the most games to hold the Streaks record.
      </p>
      {games.length === 0 ? (
        <p className="mt-5 text-ink-muted">No streaks yet. Win a catch game to start one.</p>
      ) : (
        <div className="mt-5">
          <div className={`${cols} border-b border-ink pb-2 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted`} aria-hidden>
            <span>Game</span>
            <span className="text-right">Best</span>
            <span>Pilot</span>
            <span className="text-right">You</span>
          </div>
          <ol aria-label="Best perfect streak in each catch game">
            {games.map((g) => {
              const name = GAME_INFO[g.game as GameKind]?.name ?? g.game;
              const [first, ...others] = g.holders;
              return (
                <li key={g.game} className={`${cols} border-b border-cloud-200 py-2.5`}>
                  <span className="min-w-0 truncate font-medium">{name}</span>
                  <span className="tabular text-right font-mono text-lg leading-none">{g.best}</span>
                  <span className="min-w-0 truncate text-sm">
                    {first && (
                      <button
                        type="button"
                        onClick={() => onOpen({ key: first.key, mine: first.mine })}
                        className="max-w-full truncate rounded-[2px] text-left hover:text-jade-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
                        aria-label={`${first.mine ? 'Your' : `${first.displayName}'s`} hangar: best ${name} streak, ${g.best} perfect in a row`}
                      >
                        {first.mine ? <span className="rounded-[2px] bg-jade-soft px-1 font-mono text-[12px] uppercase text-jade-dark">You</span> : first.displayName}
                      </button>
                    )}
                    {others.length > 0 && <span className="text-ink-faint"> +{others.length} tied</span>}
                  </span>
                  <span className={`tabular text-right font-mono ${g.you === g.best && g.you > 0 ? 'text-jade-dark' : 'text-ink-muted'}`}>{g.you || '—'}</span>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}

/** What each record's perk does, in a sentence, for the Records popover when it isn't yours. */
const PERK_WHAT: Record<RecordKey, string> = {
  rarest: `Dare a friend to catch a plane as rare as yours within ${PERKS.calloutHours} h: +${PERKS.calloutWin} to them if they do; if not, they lose ${PERKS.calloutLoss} and you get +${PERKS.calloutHold}.`,
  biggest: `${Math.round(PERKS.tipShare * 100)}% of every friend's catch XP, up to ${PERKS.tipCap} a day. They keep all of theirs.`,
  mostCatches: `${PERKS.snipesPerDay} a day: half of a friend's next catch XP comes to you. They only find out when they catch it.`,
  mostTypes: `Make friends' catch games two rarities harder, ${PERKS.wobblesPerDay} a day. They lose: +${PERKS.wobbleLoss} to you. They win anyway: +${PERKS.shrugXp} to them.`,
  mostAirlines: `Once a day, pick a friend and an airline: they can't catch that airline for ${PERKS.groundHours} hours. They find out when one flies by.`,
  mostStreaks: `${PERKS.pressuresPerDay} a day: a friend's next catch game allows one miss instead of three. They find out when it starts.`,
};

function Records({ records, period }: { records: LeaderboardResponse['records']; period: LeaderboardPeriod }) {
  /** Records whose perk is yours (held on the Last 7 days board, whichever period is showing). */
  const held = usePerks().data?.records ?? [];
  const who = (r: { mine: boolean; displayName: string }) => (r.mine ? 'You' : r.displayName);
  const rarestTier = records.rarest && (RARITY_TIERS as readonly string[]).includes(records.rarest.detail) ? (records.rarest.detail as RarityTier) : null;
  const count = (v: string) => v.replace(/\D+$/, '');
  const rows = [
    records.rarest && {
      key: 'Rarest',
      record: 'rarest' as const,
      value: shortPlane(records.rarest.value),
      title: `Rarest catch: ${records.rarest.value}${rarestTier ? `, ${TIER_LABEL[rarestTier]}` : ''}`,
      tier: rarestTier,
      who: who(records.rarest),
      tie: records.rarest.tie,
    },
    records.biggest && {
      key: 'Top XP',
      record: 'biggest' as const,
      value: records.biggest.value.replace(/\s*XP$/, ''),
      title: `Biggest single catch${records.biggest.detail ? `: ${records.biggest.detail}` : ''}`,
      tier: null,
      who: who(records.biggest),
      tie: records.biggest.tie,
    },
    records.mostCatches && { key: 'Catches', record: 'mostCatches' as const, value: count(records.mostCatches.value), title: 'Most catches', tier: null, who: who(records.mostCatches), tie: records.mostCatches.tie },
    records.mostTypes && { key: 'Types', record: 'mostTypes' as const, value: count(records.mostTypes.value), title: 'Most aircraft types', tier: null, who: who(records.mostTypes), tie: records.mostTypes.tie },
    records.mostAirlines && { key: 'Airlines', record: 'mostAirlines' as const, value: count(records.mostAirlines.value), title: 'Most different airlines', tier: null, who: who(records.mostAirlines), tie: records.mostAirlines.tie },
    // Streaks: tops the most games on the Game streaks board (all time, whatever the period).
    records.mostStreaks && { key: 'Streaks', record: 'mostStreaks' as const, value: records.mostStreaks.value, title: 'Tops the most games on Game streaks (all time)', tier: null, who: who(records.mostStreaks), tie: records.mostStreaks.tie },
  ].filter((x) => x != null);
  // Click a record to see what it's worth (2026-12-16, the user: "click on each record ... itll open up
  // a small menu next to it telling it what it does"). One open at a time; a click elsewhere or Escape closes it.
  const [open, setOpen] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !listRef.current?.contains(e.target as Node) && setOpen(null);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  return (
    <section className="font-mono uppercase tracking-[0.04em]">
      <h2 className="border-b border-ink pb-2 font-mono text-[11px] font-normal tracking-[0.08em] text-ink-muted">Records · {period === 'day' ? 'today' : period === 'week' ? 'this week' : 'all time'}</h2>
      <ul ref={listRef}>
        {rows.map((r) => (
          // Two lines, so nothing is cut off in the narrow column (the user, 2026-12-14: "why is it
          // cutoff"): the record across the top, its holder (and any tie) under it.
          <li key={r.key} className="relative border-b border-cloud-200">
            <button
              type="button"
              title={r.title}
              aria-expanded={open === r.key}
              onClick={() => setOpen((o) => (o === r.key ? null : r.key))}
              className={`grid w-full grid-cols-[58px_minmax(0,1fr)] items-baseline gap-x-2 py-2.5 text-left text-[13px] uppercase tracking-[0.04em] transition-colors duration-100 hover:bg-cloud-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink ${open === r.key ? 'bg-cloud-100' : ''}`}
            >
              <span className="text-[11px] text-ink-faint">{r.key}</span>
              <span className="flex min-w-0 items-baseline gap-1.5" style={{ color: r.tier ? TIER_TEXT[r.tier] : r.key === 'Top XP' ? 'rgb(var(--jade-text))' : undefined }}>
                {r.tier && <span aria-hidden className="size-2 shrink-0 translate-y-[-1px] rounded-[1px]" style={{ backgroundColor: TIER_HEX[r.tier] }} />}
                <span className="min-w-0 break-words">{r.value}</span>
              </span>
              <span className="col-start-2 mt-1 min-w-0 break-words text-[12px]">
                {r.who === 'You' ? <span className="rounded-[2px] bg-jade-soft px-1 text-jade-dark">You</span> : <span className="text-ink-muted">{r.who}</span>}
              </span>
              {/* A tie: who else has it, and what gave it to the holder (fewer catches first). */}
              {r.tie && (
                <span className="col-start-2 mt-0.5 text-[10px] leading-snug tracking-[0.06em] text-ink-faint">
                  Tied with {r.tie.with.map(who).join(', ')} · {TIE_BY[r.tie.by]}
                </span>
              )}
            </button>
            {open === r.key && (
              // Beside the row on wide screens (the records sit in the right-hand column), under it on phones.
              <div
                role="note"
                className="absolute left-0 right-0 top-full z-20 border border-t-2 border-cloud-300 border-t-ink bg-paper px-3.5 pb-3 pt-2.5 font-sans normal-case tracking-normal lg:left-auto lg:right-full lg:top-0 lg:mr-3 lg:w-72"
              >
                <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-ink-faint">Perk</p>
                <p className="mt-1.5 font-display text-lg font-semibold leading-tight">{PERK_NAME[PERK_OF[r.record]]}</p>
                {held.includes(r.record) ? (
                  // Yours: use it right here (what's left today, pick a friend, the airline to ground).
                  <div className="text-sm leading-snug">
                    <PerkControls record={r.record} />
                  </div>
                ) : (
                  <p className="mt-1 text-sm leading-snug text-ink-muted">{PERK_WHAT[r.record]}</p>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Record perks (2026-12-14): each Last 7 days record gives its holder a different, mild way to tease
 * friends (the user: "you should get different boosts from the different records"). Using one lives
 * in that record's popover in Records (2026-12-16: the separate Record perks panel under it was
 * removed, the user: "find a way to remove this"); call-outs aimed at you are in Alerts.
 */
type FriendPerk = 'wobble' | 'callout' | 'snipe' | 'ground' | 'pressure';
/** Why a friend can't get this perk today (only call-outs have a rule: not the same friend two days running). */
const blockedFor = (f: PerksResponse['friends'][number], perk: FriendPerk) => (perk === 'callout' ? f.blocked.callout : undefined);
/** "dandan ×2 and Sam": names, one per use, counted. */
function tally(names: string[]) {
  const counts = new Map<string, number>();
  for (const n of names) counts.set(n, (counts.get(n) ?? 0) + 1);
  return listText([...counts].map(([n, c]) => (c > 1 ? `${n} ×${c}` : n)));
}

function PerkControls({ record }: { record: RecordKey }) {
  const perks = usePerks();
  const queryClient = useQueryClient();
  const { show: toast } = useToast();
  const [picking, setPicking] = useState<FriendPerk | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ perk: FriendPerk; text: string } | null>(null);
  /** Ground stop: the airline picked before the friend. */
  const [airline, setAirline] = useState('');
  const p = perks.data;
  if (!p) return null;
  const mine = (r: RecordKey) => p.records.includes(r);
  const send = async (perk: FriendPerk, key: string, name: string) => {
    setSending(true);
    const err = await sendPerk(perk, key, perk === 'ground' ? airline : undefined);
    setSending(false);
    setPicking(null);
    setError(err ? { perk, text: err } : null);
    // A notification that it went out (the user: "anytime you chose someone for the call out").
    if (!err) {
      const t = {
        callout: { title: `You called out ${name}`, body: `They have ${PERKS.calloutHours} h to catch ${aDare(p.calloutTier)}: +${PERKS.calloutWin} to them, or −${PERKS.calloutLoss} to them and +${PERKS.calloutHold} to you.`, icon: Crosshair },
        snipe: { title: `You sniped ${name}`, body: `${pct(PERKS.snipeShare)} of their next catch's XP comes to you. They won't know until they catch it.`, icon: Crosshair },
        ground: {
          title: `You grounded ${p.groundAirlines.find((a) => a.icao === airline)?.name ?? airline} for ${name}`,
          body: `They can't catch it for ${PERKS.groundHours} hours. They'll find out when one flies by.`,
          icon: PlaneLanding,
        },
        pressure: {
          title: `You put the pressure on ${name}`,
          body: `Their next catch game allows one miss instead of three. They'll find out when it starts.`,
          icon: Gauge,
        },
        wobble: { title: `You wobbled ${name}`, body: `Their next catch game plays two rarities harder, and they won't know until it starts. They lose it: +${PERKS.wobbleLoss} to you. They win anyway: +${PERKS.shrugXp} to them.`, icon: Wind },
      }[perk];
      toast({ id: `perk-sent-${perk}-${Date.now()}`, title: t.title, body: t.body, icon: t.icon, accent: INK, durationMs: 7000 });
    }
    void queryClient.invalidateQueries({ queryKey: ['perks'] });
  };
  /**
   * Pick a friend for a perk, or what you did with it today. `used`: one name per use today; `perDay`:
   * how many a day (call-outs 1, wobbles and snipes 5, the same friend more than once too).
   */
  const onFriend = (perk: FriendPerk, used: string[], perDay: number, verb: string) =>
    used.length >= perDay ? (
      <span className="mt-0.5 block text-ink-muted">
        {verb} {tally(used)} today. {perDay === 1 ? 'One a day.' : `All ${perDay} used; back tomorrow.`}
      </span>
    ) : p.friends.length === 0 ? (
      <span className="mt-0.5 block text-ink-muted">Nobody else has played this week.</span>
    ) : picking !== perk ? (
      <>
        {used.length > 0 && (
          <span className="mt-0.5 block text-ink-muted">
            {verb} {tally(used)} today. {perDay - used.length} left.
          </span>
        )}
        <Button variant="secondary" size="sm" className="mt-2" onClick={() => (setPicking(perk), setError(null))}>
          Pick a friend
        </Button>
      </>
    ) : (
      <span className="mt-2 flex flex-wrap gap-1.5">
        {p.friends.map((f) => (
          <Button key={f.key} variant="secondary" size="sm" disabled={!!blockedFor(f, perk) || sending} title={blockedFor(f, perk)} onClick={() => void send(perk, f.key, f.displayName)}>
            {f.displayName}
            {blockedFor(f, perk) && <span className="ml-1 text-ink-faint">· {blockedFor(f, perk)!.toLowerCase()}</span>}
          </Button>
        ))}
        <Button variant="ghost" size="sm" onClick={() => setPicking(null)}>
          Cancel
        </Button>
      </span>
    );
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const aDare = (t: RarityTier | null) => (t ? dareText(t) : 'a plane as rare as your rarest');
  const bodies: Record<RecordKey, React.ReactNode> = {
    rarest: (
        <>
          {!p.calloutToday && (
            <span className="mt-0.5 block text-ink-muted">
              Dare a friend to catch {aDare(p.calloutTier)} in {PERKS.calloutHours} h. They do: +{PERKS.calloutWin} to them. They don&rsquo;t: &minus;{PERKS.calloutLoss} to them, +{PERKS.calloutHold} to you.
            </span>
          )}
          {onFriend('callout', p.calloutToday ? [p.calloutToday] : [], 1, 'Called out')}
        </>
      ),
    biggest: (
        <span className="mt-0.5 block text-ink-muted">
          <span className="tabular font-display text-base font-semibold text-ink">{p.tipsToday}</span>/{PERKS.tipCap} XP today. {pct(PERKS.tipShare)} of every friend&rsquo;s catch.
        </span>
      ),
    mostCatches: (
        <>
          {p.snipedToday.length === 0 && (
            <span className="mt-0.5 block text-ink-muted">
              Pick a friend: {pct(PERKS.snipeShare)} of their next catch&rsquo;s XP comes to you. They only find out when they catch it. {PERKS.snipesPerDay} a day.
            </span>
          )}
          {onFriend('snipe', p.snipedToday, PERKS.snipesPerDay, 'Sniped')}
        </>
      ),
    mostTypes: (
        <>
          {p.wobbledToday.length === 0 && (
            <span className="mt-0.5 block text-ink-muted">
              Make a friend&rsquo;s next catch game two rarities harder. {PERKS.wobblesPerDay} a day, on anyone.
            </span>
          )}
          {onFriend('wobble', p.wobbledToday, PERKS.wobblesPerDay, 'Wobbled')}
        </>
      ),
    mostAirlines: p.groundToday ? (
        <span className="mt-0.5 block text-ink-muted">
          Grounded {p.groundToday.airline} for {p.groundToday.friend} today. One a day.
        </span>
      ) : (
        <>
          <span className="mt-0.5 block text-ink-muted">Pick an airline, then a friend: they can&rsquo;t catch it for {PERKS.groundHours} hours.</span>
          {p.groundAirlines.length > 0 && (
            <select
              aria-label="Airline to ground"
              value={airline}
              onChange={(e) => (setAirline(e.target.value), setError(null))}
              className="mt-2 h-8 w-full max-w-[16rem] rounded-[3px] bg-paper px-2 text-sm text-ink ring-1 ring-inset ring-ink focus-visible:outline-none focus-visible:ring-2"
            >
              <option value="">Choose an airline…</option>
              {p.groundAirlines.map((a) => (
                <option key={a.icao} value={a.icao}>
                  {a.name}
                </option>
              ))}
            </select>
          )}
          {airline && onFriend('ground', [], PERKS.groundsPerDay, 'Grounded')}
        </>
      ),
    mostStreaks: (
      <>
        {p.pressuredToday.length === 0 && (
          <span className="mt-0.5 block text-ink-muted">Pick a friend: their next catch game allows one miss instead of three. {PERKS.pressuresPerDay} a day, on anyone.</span>
        )}
        {onFriend('pressure', p.pressuredToday, PERKS.pressuresPerDay, 'Pressured')}
      </>
    ),
  };
  if (!mine(record)) return null;
  return (
    <>
      {bodies[record]}
      {error && PERK_OF[record] === error.perk && (
        <span className="mt-1.5 block text-sm text-ink-muted" aria-live="polite">
          {error.text}
        </span>
      )}
    </>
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
