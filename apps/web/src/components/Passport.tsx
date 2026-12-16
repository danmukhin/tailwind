import type { PassportResponse } from '@tw/shared';
import { useState } from 'react';
import { usePassport } from '../lib/api.ts';
import { Button, Segmented } from './Button.tsx';
import { RarityMark } from './RarityMark.tsx';

/**
 * The Hangar's Airline passport (2026-12-16, the user picked it from the airlines brainstorm: "i like
 * airline passport"): a stamp for every airline you've caught, with its code big, its name, how many
 * times and since when, and your rarest of theirs. Built from your catches, so old accounts have
 * theirs straight away. Under the cards, above the Logbook; `/hangar#passport` scrolls to it.
 */
type Sort = 'new' | 'most' | 'az';
const SORTS: { value: Sort; label: string }[] = [
  { value: 'new', label: 'Newest' },
  { value: 'most', label: 'Most' },
  { value: 'az', label: 'A–Z' },
];
/** Stamps shown before "Show all". */
const FIRST = 24;

type Stamp = PassportResponse['airlines'][number];
const order: Record<Sort, (a: Stamp, b: Stamp) => number> = {
  new: (a, b) => b.firstAt.localeCompare(a.firstAt),
  most: (a, b) => b.count - a.count || a.name.localeCompare(b.name),
  az: (a, b) => a.name.localeCompare(b.name),
};

export function Passport() {
  const passport = usePassport();
  const [sort, setSort] = useState<Sort>('new');
  const [all, setAll] = useState(false);
  const p = passport.data;
  const stamps = p ? [...p.airlines].sort(order[sort]) : [];
  const shown = all ? stamps : stamps.slice(0, FIRST);

  return (
    <section id="passport" aria-labelledby="passport-title" className="mt-16 scroll-mt-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h2 id="passport-title" className="text-3xl leading-none lg:text-4xl">
            Airline passport
          </h2>
          {p && p.airlines.length > 0 && (
            <p className="tabular mt-2 font-mono text-xs uppercase tracking-[0.06em] text-ink-muted">
              {p.airlines.length} {p.airlines.length === 1 ? 'airline' : 'airlines'} · {p.countries} {p.countries === 1 ? 'country' : 'countries'}
            </p>
          )}
        </div>
        {p && p.airlines.length > 1 && <Segmented size="sm" label="Sort airlines" options={SORTS} value={sort} onChange={setSort} />}
      </div>

      {passport.isPending ? (
        <p className="mt-6 text-ink-muted">Loading your passport…</p>
      ) : passport.isError || !p ? (
        <p className="mt-6 text-ink-muted">Couldn&rsquo;t load your passport. Try again in a moment.</p>
      ) : p.airlines.length === 0 ? (
        <p className="mt-6 text-ink-muted">No stamps yet. Every airline you catch gets one here.</p>
      ) : (
        <>
          <ul className="mt-6 grid grid-cols-2 border-l border-t border-cloud-200 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {shown.map((a) => (
              <li key={a.icao} className="min-w-0 border-b border-r border-cloud-200 px-3.5 pb-3 pt-3">
                <p className="font-display text-3xl font-semibold leading-none tracking-wide">{a.icao}</p>
                <p className="mt-1.5 truncate text-sm font-medium" title={a.name}>
                  {a.name}
                </p>
                {a.country && <p className="truncate text-xs text-ink-muted">{a.country}</p>}
                <p className="tabular mt-1 truncate font-mono text-[11px] uppercase tracking-[0.05em] text-ink-faint">
                  ×{a.count} · since {new Date(a.firstAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                </p>
                <RarityMark tier={a.best} className="mt-2 !text-xs" />
              </li>
            ))}
          </ul>
          {stamps.length > FIRST && (
            <Button variant="secondary" size="sm" className="mt-4" onClick={() => setAll((v) => !v)}>
              {all ? 'Show fewer' : `Show all ${stamps.length}`}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
