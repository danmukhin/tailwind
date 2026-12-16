import type { CountXp, LogbookResponse } from '@tw/shared';
import { useEffect, useRef, type ReactNode } from 'react';
import { GAME_INFO, type GameKind } from '../games/index.ts';
import { useLogbook } from '../lib/api.ts';
import { DANGER } from '../lib/format.ts';

/**
 * The Hangar's Logbook (2026-12-16, the user picked it from the brainstorm: "a summary of how
 * succesful you were or some history"), under the cards ("put logbook below the cards not as a
 * seperate button"): how often you catch what you go for, game by game, and your record-perk record.
 * Every catch counts as a won game. Planes that got away before games were tracked were only counted
 * per device, so those come from the most any device has reported (and aren't split by game); misses
 * and times only from when tracking started. Perks from the start. `/hangar#logbook` scrolls to it.
 */
export function Logbook() {
  const book = useLogbook();
  const ref = useRef<HTMLElement>(null);
  // #logbook: the page draws before the logbook loads, so scroll once it's here.
  const ready = !!book.data;
  useEffect(() => {
    if (ready && window.location.hash === '#logbook') ref.current?.scrollIntoView({ block: 'start' });
  }, [ready]);
  return (
    <section ref={ref} id="logbook" aria-labelledby="logbook-title" className="mt-16 scroll-mt-4">
      <h2 id="logbook-title" className="text-3xl leading-none lg:text-4xl">
        Logbook
      </h2>
      {book.isPending ? (
        <p className="mt-6 text-ink-muted">Loading your logbook…</p>
      ) : book.isError || !book.data ? (
        <p className="mt-6 text-ink-muted">Couldn&rsquo;t load your logbook. Try again in a moment.</p>
      ) : (
        <div className="mt-6 grid gap-12 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-14">
          <Games b={book.data} />
          <Perks p={book.data.perks} />
        </div>
      )}
    </section>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '—');
const SECTION = 'border-t-2 border-ink pt-3';
const LABEL = 'font-mono text-[11px] uppercase tracking-[0.06em] text-ink-muted';

/** A number with its label, for the strip at the top. */
function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="min-w-0 border-l border-cloud-200 px-4 py-3 first:border-l-0 first:pl-0 [&:nth-child(3)]:border-l-0 [&:nth-child(3)]:pl-0 sm:[&:nth-child(3)]:border-l sm:[&:nth-child(3)]:pl-4">
      <dt className={LABEL}>{label}</dt>
      <dd className="tabular mt-1 font-display text-3xl font-semibold leading-none">{value}</dd>
      {sub && <dd className="tabular mt-1 font-mono text-[11px] text-ink-faint">{sub}</dd>}
    </div>
  );
}

/** Fewer tracked games than this and a rate is just noise (1 of 1 is "100%"), so it waits. */
const MIN_FOR_RATE = 5;

/**
 * Rates only ever come from tracked games, wins and losses alike (the user, 2026-12-16: "it says i
 * never missed anything like how"; before tracking only catches were kept, so old wins with no
 * losses beside them made everyone look perfect). Then (the user: "remove this and then also remove
 * total caught ... say win rate instead of how many got away ... show how often you get each game"):
 * no explainer, no caught counts; win rate, no misses, and each game's share of your catch games
 * (every catch ever, plus tracked losses) with its win rate since tracking.
 */
function Games({ b }: { b: LogbookResponse }) {
  const since = new Date(b.trackedSince).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  // Times each game came up: every catch (won), plus tracked games that got away.
  const rows = b.games.map((g) => ({ ...g, times: g.won + g.lost })).sort((x, y) => y.times - x.times || x.game.localeCompare(y.game));
  const total = rows.reduce((n, g) => n + g.times, 0);
  const top = rows[0]?.times ?? 1;
  return (
    <section aria-labelledby="logbook-games" className={SECTION}>
      <h3 id="logbook-games" className="text-2xl leading-tight">
        Catch games
      </h3>
      <dl className="mt-4 grid grid-cols-2 border-y border-cloud-200">
        <Stat
          label="Win rate"
          value={b.played >= MIN_FOR_RATE ? pct(b.won, b.played) : '—'}
          sub={b.played >= MIN_FOR_RATE ? `${b.won} of ${b.played} games` : `after ${MIN_FOR_RATE} games`}
        />
        <Stat
          label="No misses"
          value={b.won >= MIN_FOR_RATE ? pct(b.clean, b.won) : '—'}
          sub={b.won >= MIN_FOR_RATE ? `${b.clean} of ${b.won} wins` : `after ${MIN_FOR_RATE} wins`}
        />
      </dl>
      {rows.length === 0 ? (
        <p className="mt-6 text-ink-muted">No games yet. Catch a plane and it shows up here.</p>
      ) : (
        <>
          <table className="mt-6 w-full text-sm">
            <caption className="sr-only">Your catch games, the ones you get most first</caption>
            <thead>
              <tr className="border-b border-ink">
                <th scope="col" className={`${LABEL} pb-2 text-left font-normal`}>Game</th>
                <th scope="col" className={`${LABEL} pb-2 text-left font-normal`}>How often</th>
                <th scope="col" className={`${LABEL} pb-2 text-right font-normal`}>Win rate</th>
                <th scope="col" className={`${LABEL} pb-2 text-right font-normal`}>Perfect streak</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((g) => (
                <tr key={g.game} className="border-b border-cloud-200">
                  <th scope="row" className="py-2.5 pr-3 text-left font-medium">
                    {GAME_INFO[g.game as GameKind]?.name ?? g.game}
                  </th>
                  <td className="py-2.5 pr-3">
                    <span className="flex items-center gap-2">
                      <span className="tabular w-9 shrink-0 font-mono">{pct(g.times, total)}</span>
                      <span aria-hidden className="hidden h-1 w-16 bg-cloud-200 sm:block">
                        <span className="block h-full bg-ink-muted" style={{ width: `${(g.times / top) * 100}%` }} />
                      </span>
                    </span>
                  </td>
                  <td className="tabular py-2.5 text-right font-mono">
                    {g.played ? (
                      <>
                        {pct(g.played - g.lost, g.played)} <span className="text-ink-faint">{g.played - g.lost}/{g.played}</span>
                      </>
                    ) : (
                      <span className="text-ink-faint">—</span>
                    )}
                  </td>
                  {/* Most perfect games (won, no misses) in a row (replaced Quickest 2026-12-16: most
                      games run a set time, so everyone's quickest was the same). */}
                  <td className="tabular py-2.5 text-right font-mono">{g.bestStreak ? g.bestStreak : <span className="text-ink-faint">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 font-mono text-[11px] text-ink-faint">Win rate and streaks from {since}.</p>
        </>
      )}
    </section>
  );
}

/** One line of the perk record: how many, and the XP (yours, signed). */
function PerkRow({ label, c }: { label: string; c: CountXp }) {
  return (
    <tr className="border-b border-cloud-200">
      <th scope="row" className="py-2.5 text-left font-medium">
        {label}
      </th>
      <td className="tabular py-2.5 text-right font-mono">{c.n}</td>
      <td className="tabular py-2.5 text-right font-mono">
        {c.xp < 0 ? (
          <span style={{ color: DANGER }}>&minus;{-c.xp}</span>
        ) : c.xp > 0 ? (
          <span className="text-jade-dark">+{c.xp}</span>
        ) : (
          <span className="text-ink-muted">0</span>
        )}
      </td>
    </tr>
  );
}

function Perks({ p }: { p: LogbookResponse['perks'] }) {
  const rows: { label: string; c: CountXp }[] = [
    { label: 'Snipes that hit', c: p.snipes },
    { label: 'Sniped by friends', c: p.sniped },
    { label: 'Wobbles friends lost', c: p.wobblesWon },
    { label: 'Wobbles you beat', c: p.shrugs },
    { label: 'Wobbles you lost', c: p.wobblesLost },
    { label: 'Call-outs that paid', c: p.calloutsHeld },
    { label: 'Call-outs you matched', c: p.calloutsWon },
    { label: 'Call-outs you missed', c: p.calloutsLost },
    { label: 'Tips', c: p.tips },
  ].filter((r) => r.c.n > 0);
  const net = rows.reduce((n, r) => n + r.c.xp, 0);
  const sent = p.sent.wobble + p.sent.snipe + p.sent.callout;
  return (
    <section aria-labelledby="logbook-perks" className={SECTION}>
      <h3 id="logbook-perks" className="text-2xl leading-tight">
        Record perks
      </h3>
      <p className="mt-1 text-sm text-ink-muted">What your perks won you, and what friends&rsquo; perks cost you. All time.</p>
      {rows.length === 0 && sent === 0 ? (
        <p className="mt-6 text-ink-muted">Nothing yet. Hold a record on the Leaderboard to get a perk.</p>
      ) : (
        <>
          <dl className="mt-4 grid grid-cols-2 border-y border-cloud-200">
            <Stat label="Perk XP" value={net > 0 ? `+${net}` : net < 0 ? `−${-net}` : '0'} />
            <Stat label="Used on friends" value={sent} sub={[plural(p.sent.wobble, 'wobble'), plural(p.sent.snipe, 'snipe'), plural(p.sent.callout, 'call-out')].join(' · ')} />
          </dl>
          {rows.length > 0 && (
            <table className="mt-6 w-full text-sm">
              <caption className="sr-only">Your record perks, all time</caption>
              <thead>
                <tr className="border-b border-ink">
                  <th scope="col" className={`${LABEL} pb-2 text-left font-normal`}>What happened</th>
                  <th scope="col" className={`${LABEL} pb-2 text-right font-normal`}>Times</th>
                  <th scope="col" className={`${LABEL} pb-2 text-right font-normal`}>XP</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <PerkRow key={r.label} label={r.label} c={r.c} />
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}
