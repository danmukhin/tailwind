import { AIRCRAFT_TYPES, masteryFor, type MasteryLevel } from '@tw/shared';
import { Medal } from 'lucide-react';
import { useProgress } from '../lib/goals.tsx';
import { useMemo, useState } from 'react';
import type { LocalCatch } from '../lib/catches.ts';
import { PLANE_PATH, TIER_RANK } from '../lib/format.ts';
import { Segmented } from './Button.tsx';
import { RarityMark } from './RarityMark.tsx';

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
  // Verified counts from the server decide mastery; this browser's catches fill in until they load.
  const verified = useProgress().data?.mastery;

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
                <span className="ml-auto hidden h-1 w-32 overflow-hidden rounded-sm bg-cloud-200 sm:block" aria-hidden>
                  <span className="block h-full bg-ink" style={{ width: `${(found / types.length) * 100}%` }} />
                </span>
              </div>
              <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-5">
                {shown.map((t) => (
                  <TypeTile key={t.code} entry={t} verifiedCount={verified?.find((v) => v.typeCode === t.code)?.count} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

const MEDAL: Record<MasteryLevel, { color: string; word: string }> = {
  bronze: { color: '#A8703F', word: 'Bronze' },
  silver: { color: '#7D8799', word: 'Silver' },
  gold: { color: '#B8901A', word: 'Gold' },
};

function TypeTile({ entry, verifiedCount }: { entry: TypeEntry; verifiedCount?: number }) {
  const { best } = entry;
  const n = verifiedCount ?? entry.count;
  const { level, next } = masteryFor(n);
  return (
    <li className="min-w-0">
      {best?.photoUrl ? (
        <img
          src={best.photoUrl}
          alt={`${best.airlineName ?? best.airlineIcao} ${entry.name}`}
          className="aspect-[4/3] w-full rounded-md object-cover"
          loading="lazy"
        />
      ) : (
        <div className={`flex aspect-[4/3] w-full items-center justify-center rounded-md ${best ? 'bg-cloud-200' : 'bg-cloud-100'}`}>
          <svg viewBox="0 0 24 24" className="size-9 rotate-45" aria-hidden>
            <path d={PLANE_PATH} fill={best ? '#1E2A4A' : 'none'} stroke={best ? 'none' : '#C7D1EC'} strokeWidth="1" />
          </svg>
        </div>
      )}
      <p className={`mt-2 truncate font-medium ${best ? '' : 'text-ink-faint'}`} title={entry.name}>
        {entry.name}
      </p>
      {best ? (
        <p className="flex items-center gap-2 text-sm">
          <RarityMark tier={best.tier} />
          <span className="tabular text-ink-muted">×{n}</span>
        </p>
      ) : null}
      {best && n > 0 && (
        <p className="mt-0.5 flex items-center gap-1 text-xs text-ink-muted" title={next ? `${next.at - n} more for ${MEDAL[next.level].word.toLowerCase()}` : 'Top mastery'}>
          {level ? (
            <>
              <Medal size={13} strokeWidth={2.25} style={{ color: MEDAL[level].color }} aria-hidden />
              <span className="font-medium text-ink">{MEDAL[level].word}</span>
              {next && <span>, {next.at - n} to {MEDAL[next.level].word.toLowerCase()}</span>}
            </>
          ) : (
            <span>{next!.at - n} more for bronze</span>
          )}
        </p>
      )}
      {!best && <p className="text-sm text-ink-faint">Not found yet</p>}
    </li>
  );
}
