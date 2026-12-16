import { PERKS, type PerkLogResponse, type PerksResponse } from '@tw/shared';
import { usePerkLog, usePerks } from '../lib/api.ts';
import { DANGER } from '../lib/format.ts';
import { PASS_BOTTOM, PASS_FOOT, PASS_TOP, PassField, Perforation } from './Pass.tsx';

/**
 * The Perks tab in Alerts (2026-12-16, the user picked "a perk log in alerts" from the brainstorm):
 * what your record perks did this week, newest first, with today's and the week's net XP and what
 * you have left today on the pass above. The toasts still say each one as it happens; this is where
 * they end up.
 */
type Item = PerkLogResponse['items'][number];

/** One event in a few words, from your side. */
export function perkLogText(i: Item): string {
  switch (i.kind) {
    case 'tip':
      return `Tip from ${i.who}'s catch`;
    case 'snipe':
      return `Your snipe hit ${i.who}`;
    case 'sniped':
      return `${i.who} sniped your catch`;
    case 'wobble_won':
      return `${i.who} lost your wobble`;
    case 'wobble_lost':
      return `You lost ${i.who}'s wobble`;
    case 'shrug':
      return i.mine ? `You beat ${i.who}'s wobble` : `${i.who} beat your wobble`;
    case 'callout_won':
      return i.mine ? `You matched ${i.who}'s call-out` : `${i.who} matched your call-out`;
    case 'callout_held':
      return `${i.who} missed your call-out`;
    case 'callout_lost':
      return `You missed ${i.who}'s call-out`;
    case 'landing_fee':
      return `${i.who} landed in your sky`;
    case 'sent_wobble':
      return `You wobbled ${i.who}`;
    case 'sent_snipe':
      return `You sniped ${i.who}`;
    case 'sent_callout':
      return `You called out ${i.who}`;
    case 'sent_ground':
      return `You grounded an airline for ${i.who}`;
    case 'sent_pressure':
      return `You put the pressure on ${i.who}`;
  }
}

/** XP with its sign, or nothing for a perk you sent. */
function XpCell({ i }: { i: Item }) {
  if (i.kind.startsWith('sent_')) return <span className="text-ink-faint">sent</span>;
  // Their XP, not yours: said plainly, in ink.
  if (!i.mine) return <span className="text-ink-muted">+{i.xp} them</span>;
  if (i.xp < 0) return <span style={{ color: DANGER }}>&minus;{-i.xp}</span>;
  return <span className="text-jade-dark">+{i.xp}</span>;
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
function dayLabel(d: Date, now: Date) {
  if (dayKey(d) === dayKey(now)) return 'Today';
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (dayKey(d) === dayKey(y)) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}
const net = (items: Item[]) => items.reduce((n, i) => n + (i.mine ? i.xp : 0), 0);
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

/** Uses left today of each perk you hold; null where you don't hold its record. */
export function perksLeft(p: PerksResponse | undefined) {
  if (!p) return { wobble: null, snipe: null, callout: null, pressure: null };
  return {
    pressure: p.records.includes('mostStreaks') ? Math.max(0, PERKS.pressuresPerDay - p.pressuredToday.length) : null,
    wobble: p.records.includes('mostTypes') ? Math.max(0, PERKS.wobblesPerDay - p.wobbledToday.length) : null,
    snipe: p.records.includes('mostCatches') ? Math.max(0, PERKS.snipesPerDay - p.snipedToday.length) : null,
    callout: p.records.includes('rarest') ? (p.calloutToday ? 0 : 1) : null,
  };
}

/** The pass for the Perks tab: the fields, the tear line, then the log by day. */
export function PerksPass({ passTop }: { passTop?: string }) {
  const log = usePerkLog(true);
  const perks = usePerks();
  const items = log.data?.items ?? [];
  const now = new Date();
  const today = items.filter((i) => dayKey(new Date(i.at)) === dayKey(now));
  const left = perksLeft(perks.data);
  const days: { label: string; items: Item[] }[] = [];
  for (const i of items) {
    const label = dayLabel(new Date(i.at), now);
    if (days.at(-1)?.label !== label) days.push({ label, items: [] });
    days.at(-1)!.items.push(i);
  }

  return (
    <>
      <dl className={passTop ?? PASS_TOP}>
        <PassField label="Today">{log.data ? `${signed(net(today))} XP` : '—'}</PassField>
        <PassField label="This week">{log.data ? `${signed(net(items))} XP` : '—'}</PassField>
        <PassField label="Wobbles left">{left.wobble ?? '—'}</PassField>
        <PassField label="Snipes left">{left.snipe ?? '—'}</PassField>
      </dl>
      <Perforation />
      <div className={PASS_BOTTOM}>
        {log.isPending ? (
          <p className="px-4 py-4 text-sm text-ink-muted">Loading…</p>
        ) : log.isError ? (
          <p className="px-4 py-4 text-sm text-ink-muted">Couldn&rsquo;t load your perks. Try again in a moment.</p>
        ) : days.length === 0 ? (
          <p className="px-4 py-4 text-sm text-ink-muted">Nothing this week. Tips, snipes, wobbles and call-outs show up here.</p>
        ) : (
          <div className="max-h-[50vh] overflow-y-auto px-4 pb-2">
            {days.map((d) => (
              <section key={d.label} aria-label={d.label}>
                <h3 className="sticky top-0 flex items-baseline justify-between border-b border-cloud-200 bg-paper pb-1 pt-3 font-mono text-[11px] uppercase tracking-[0.05em] text-ink-muted">
                  <span>{d.label}</span>
                  <span className="tabular">{signed(net(d.items))}</span>
                </h3>
                <ul>
                  {d.items.map((i) => (
                    <li key={i.id} className="flex items-baseline gap-3 border-b border-cloud-100 py-2 text-sm last:border-b-0">
                      <span className="tabular w-10 shrink-0 font-mono text-[11px] text-ink-faint">
                        {new Date(i.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}
                      </span>
                      <span className="min-w-0 flex-1">{perkLogText(i)}</span>
                      <span className="tabular shrink-0 font-mono text-[13px]">
                        <XpCell i={i} />
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
        <p className={PASS_FOOT}>Last 7 days · perks reset at midnight</p>
      </div>
    </>
  );
}
