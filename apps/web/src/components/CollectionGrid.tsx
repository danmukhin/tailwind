import { AIRCRAFT_TYPES } from '@tw/shared';
import { useMemo, useState } from 'react';
import type { LocalCatch } from '../lib/catches.ts';
import { planePath, TIER_RANK } from '../lib/format.ts';
import { Segmented } from './Button.tsx';

/** Types that aren't airliners; left out of the collection. */
const NOT_AIRLINERS = new Set(['C17', 'C130', 'A400', 'PC12', 'B350', 'FA20', 'E55P', 'C208', 'B190']);

type Filter = 'all' | 'caught' | 'missing';

interface TypeEntry {
  code: string;
  name: string;
  /** Your best catch of this type (rarest, then one with a photo), if any. */
  best: LocalCatch | null;
  count: number;
}

/**
 * Every airliner type, grouped by manufacturer, like a field guide: caught types show your photo
 * and how many you've caught; the rest are outlines still to find.
 */
export function CollectionGrid({ catches }: { catches: LocalCatch[] }) {
  const [filter, setFilter] = useState<Filter>('all');

  const groups = useMemo(() => {
    const byType = new Map<string, LocalCatch[]>();
    for (const c of catches) if (c.typeCode) byType.set(c.typeCode, [...(byType.get(c.typeCode) ?? []), c]);
    const g = new Map<string, TypeEntry[]>();
    for (const [code, info] of Object.entries(AIRCRAFT_TYPES)) {
      if (NOT_AIRLINERS.has(code)) continue;
      const mine = byType.get(code) ?? [];
      const best = [...mine].sort((a, b) => TIER_RANK[b.tier] - TIER_RANK[a.tier] || Number(Boolean(b.photoUrl)) - Number(Boolean(a.photoUrl)))[0] ?? null;
      g.set(info.manufacturer, [...(g.get(info.manufacturer) ?? []), { code, name: info.name, best, count: mine.length }]);
    }
    return [...g.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [catches]);

  const total = groups.reduce((n, [, t]) => n + t.length, 0);
  const caught = groups.reduce((n, [, t]) => n + t.filter((e) => e.best).length, 0);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="text-ink-muted">
          <span className="tabular font-display text-2xl font-semibold text-ink">{caught}</span> of {total} airliner types found
        </p>
        <Segmented
          label="Show"
          size="sm"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'caught', label: `Caught (${caught})` },
            { value: 'missing', label: `Still to find (${total - caught})` },
          ]}
        />
      </div>

      <div className="mt-6 flex flex-col gap-10">
        {groups.map(([maker, types]) => {
          const shown = types.filter((t) => (filter === 'all' ? true : filter === 'caught' ? t.best : !t.best));
          if (shown.length === 0) return null;
          const found = types.filter((t) => t.best).length;
          return (
            <section key={maker}>
              <div className="flex items-baseline gap-3 border-b border-cloud-200 pb-2">
                <h3 className="text-xl">{maker}</h3>
                <span className="tabular text-sm text-ink-muted">
                  {found} of {types.length}
                </span>
              </div>
              <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-6">
                {shown.map((t) => (
                  <TypeTile key={t.code} entry={t} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function TypeTile({ entry }: { entry: TypeEntry }) {
  const { best } = entry;
  return (
    <li className="min-w-0" data-reveal>
      {best?.photoUrl ? (
        <img
          src={best.photoUrl}
          alt={`${best.airlineName ?? best.airlineIcao} ${entry.name}`}
          className="aspect-[3/2] w-full rounded-md object-cover"
          loading="lazy"
        />
      ) : (
        <div className={`flex aspect-[3/2] w-full items-center justify-center rounded-md ${best ? 'bg-cloud-200' : 'border border-dashed border-cloud-300'}`}>
          <svg viewBox="0 0 24 24" className="size-8 rotate-45" aria-hidden>
            <path d={planePath(entry.code)} fill={best ? '#1E2A4A' : 'none'} stroke={best ? 'none' : '#C7D1EC'} strokeWidth="1" />
          </svg>
        </div>
      )}
      <p className={`mt-1.5 truncate font-medium leading-tight ${best ? '' : 'text-ink-faint'}`} title={entry.name}>
        {entry.name}
        {!best && <span className="sr-only">, not found yet</span>}
      </p>
      {best && <p className="tabular text-sm text-ink-muted">{entry.count} caught</p>}
    </li>
  );
}
