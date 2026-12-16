import type { CountXp, LogbookResponse } from '@tw/shared';
import type { ReactNode } from 'react';
import { GAME_INFO, type GameKind } from '../games/index.ts';
import { useLogbook } from '../lib/api.ts';
import { DANGER } from '../lib/format.ts';

/**
 * The Hangar's Logbook (2026-12-16, the user picked it from the brainstorm: "a summary of how
 * succesful you were or some history"): how often you catch what you go for, game by game, and your
 * record-perk record. Games are counted from the day this shipped; perks from the start.
 */
export function Logbook() {
  const book = useLogbook();
  if (book.isPending) return <p className="mt-8 text-ink-muted">Loading your logbook…</p>;
  if (book.isError || !book.data) return <p className="mt-8 text-ink-muted">Couldn&rsquo;t load your logbook. Try again in a moment.</p>;
  const b = book.data;
  return (
    <div className="mt-8 grid gap-12 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-14">
      <Games b={b} />
      <Perks p={b.perks} />
    </div>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '—');
const SECTION = 'border-t-2 border-ink pt-3';
const LABEL = 'font-mono text-[11px] uppercase tracking-[0.06em] text-ink-muted';

/** A number with its label, for the strip at the top. */
function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="min-w-0 border-l border-cloud-200 px-4 py-3 first:border-l-0 first:pl-0">
      <dt className={LABEL}>{label}</dt>
      <dd className="tabular mt-1 font-display text-3xl font-semibold leading-none">{value}</dd>
      {sub && <dd className="tabular mt-1 font-mono text-[11px] text-ink-faint">{sub}</dd>}
    </div>
  );
}

function Games({ b }: { b: LogbookResponse }) {
  const since = b.since ? new Date(b.since).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : null;
  return (
    <section aria-labelledby="logbook-games" className={SECTION}>
      <h2 id="logbook-games" className="text-2xl leading-tight">
        Catch games
      </h2>
      <p className="mt-1 text-sm text-ink-muted">
        {since ? `Every real catch game since ${since}, won or lost. Practice doesn't count.` : 'Every real catch game you play from now on, won or lost. Practice doesn’t count.'}
      </p>
      <dl className="mt-4 grid grid-cols-2 border-y border-cloud-200 sm:grid-cols-4">
        <Stat label="Caught" value={pct(b.won, b.played)} sub={`${b.won} of ${b.played}`} />
        <Stat label="No misses" value={pct(b.clean, b.won)} sub={`${b.clean} of ${b.won} caught`} />
        <Stat label="Wobbles beaten" value={b.wobbled.played ? `${b.wobbled.won}/${b.wobbled.played}` : '—'} />
        <Stat label="Got away" value={b.played - b.won} />
      </dl>
      {b.games.length === 0 ? (
        <p className="mt-6 text-ink-muted">No games yet. Catch a plane and it shows up here.</p>
      ) : (
        <table className="mt-6 w-full text-sm">
          <caption className="sr-only">Your catch games, most played first</caption>
          <thead>
            <tr className="border-b border-ink">
              <th scope="col" className={`${LABEL} pb-2 text-left font-normal`}>Game</th>
              <th scope="col" className={`${LABEL} pb-2 text-right font-normal`}>Caught</th>
              <th scope="col" className={`${LABEL} pb-2 text-right font-normal`}>Rate</th>
              <th scope="col" className={`${LABEL} pb-2 text-right font-normal`}>Quickest</th>
            </tr>
          </thead>
          <tbody>
            {b.games.map((g) => (
              <tr key={g.game} className="border-b border-cloud-200">
                <th scope="row" className="py-2.5 text-left font-medium">
                  {GAME_INFO[g.game as GameKind]?.name ?? g.game}
                </th>
                <td className="tabular py-2.5 text-right font-mono">
                  {g.won}/{g.played}
                </td>
                <td className="tabular py-2.5 text-right font-mono">{pct(g.won, g.played)}</td>
                <td className="tabular py-2.5 text-right font-mono text-ink-muted">{g.bestMs == null ? '—' : `${(g.bestMs / 1000).toFixed(1)} s`}</td>
              </tr>
            ))}
          </tbody>
        </table>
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
      <h2 id="logbook-perks" className="text-2xl leading-tight">
        Record perks
      </h2>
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
