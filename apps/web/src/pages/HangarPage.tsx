import { AIRCRAFT_TYPES, RANKS } from '@tw/shared';
import { Radar } from 'lucide-react';
import { buttonClass } from '../components/Button.tsx';
import { useMemo } from 'react';
import { Link } from 'react-router';
import { HangarMetrics } from '../components/HangarMetrics.tsx';
import { RarityMark } from '../components/RarityMark.tsx';
import { BADGES } from '../lib/badges.ts';
import { usePilot, type LocalCatch } from '../lib/catches.ts';
import { fmtDate, PLANE_PATH, TIER_HEX, TIER_INK, TIER_RANK } from '../lib/format.ts';

/** Types that aren't airliners; left out of the collection grid. */
const NOT_AIRLINERS = new Set(['C17', 'C130', 'A400', 'PC12', 'B350', 'FA20', 'E55P', 'C208', 'B190']);

export function HangarPage() {
  const pilot = usePilot();
  const { catches } = pilot;

  const best = useMemo(
    () =>
      [...catches].sort((a, b) => TIER_RANK[b.tier] - TIER_RANK[a.tier] || Number(Boolean(b.photoUrl)) - Number(Boolean(a.photoUrl)))[0],
    [catches],
  );
  const byType = useMemo(() => {
    const m = new Map<string, LocalCatch>();
    for (const c of catches) if (c.typeCode && (!m.has(c.typeCode) || (!m.get(c.typeCode)!.photoUrl && c.photoUrl))) m.set(c.typeCode, c);
    return m;
  }, [catches]);
  const airlines = new Set(catches.map((c) => c.airlineIcao)).size;

  const groups = useMemo(() => {
    const g = new Map<string, string[]>();
    for (const [code, info] of Object.entries(AIRCRAFT_TYPES)) {
      if (NOT_AIRLINERS.has(code)) continue;
      g.set(info.manufacturer, [...(g.get(info.manufacturer) ?? []), code]);
    }
    return [...g.entries()].sort((a, b) => b[1].length - a[1].length);
  }, []);
  const totalTypes = groups.reduce((n, [, codes]) => n + codes.length, 0);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-4 pb-16 pt-6 lg:px-8">
        {/* Pilot card */}
        <section className="relative overflow-hidden rounded-card bg-white">
          {best?.photoUrl && (
            <>
              <img src={best.photoUrl} alt="" className="absolute inset-y-0 right-0 h-full w-full object-cover opacity-90 md:w-2/3" />
              <div className="absolute inset-0 bg-gradient-to-r from-white via-white/90 to-white/10" />
            </>
          )}
          <div className="relative grid gap-8 p-6 md:grid-cols-[1fr_auto] md:p-8">
            <div>
              <p className="text-sm text-ink-muted">Level {pilot.level}</p>
              <h1 className="mt-1 text-4xl font-semibold tracking-tight md:text-5xl">{pilot.rank.title}</h1>
              <div className="mt-5 max-w-md">
                <div className="h-2 overflow-hidden rounded-full bg-cloud-100">
                  <div className="h-full rounded-full bg-coral" style={{ width: `${Math.round(pilot.progress * 100)}%` }} />
                </div>
                <p className="tabular mt-2 text-sm text-ink-muted">
                  <span className="font-display font-semibold text-ink">{pilot.xp.toLocaleString()} XP</span>
                  {pilot.next ? `, ${pilot.xpToNext.toLocaleString()} more to ${pilot.next.title}` : ', top rank reached'}
                </p>
              </div>
              {best && (
                <p className="mt-6 text-sm text-ink-muted">
                  Best catch: <span className="text-ink">{best.airlineName ?? best.airlineIcao} {best.typeName}</span>{' '}
                  <RarityMark tier={best.tier} className="ml-1 align-middle" />
                </p>
              )}
            </div>
            <dl className="grid grid-cols-3 gap-6 self-end md:grid-cols-1 md:gap-4 md:text-right">
              <Stat label="Planes caught" value={catches.length} />
              <Stat label="Aircraft types" value={`${byType.size} of ${totalTypes}`} />
              <Stat label="Airlines" value={airlines} />
            </dl>
          </div>
        </section>

        {catches.length === 0 && (
          <p className="mt-6 rounded-card bg-white px-5 py-4 text-ink-muted">
            Your hangar is empty. Catch a plane that's in range and it will be parked here.
            <Link to="/" className={buttonClass('primary', 'md', 'mt-4 flex w-fit')}>
              <Radar size={18} strokeWidth={2.25} aria-hidden /> Go to the scope
            </Link>
          </p>
        )}

        <HangarMetrics catches={catches} />

        {/* Ranks ladder */}
        <section className="mt-10">
          <h2 className="text-xl font-semibold">Ranks</h2>
          <ol className="mt-3 grid grid-cols-2 gap-1 sm:grid-cols-4 lg:grid-cols-8">
            {RANKS.map((r, i) => {
              const reached = pilot.xp >= r.minXp;
              const current = i + 1 === pilot.level;
              return (
                <li
                  key={r.title}
                  className={`rounded-lg px-3 py-2.5 ${current ? 'bg-coral text-ink' : reached ? 'bg-cloud-100' : 'bg-white text-ink-faint'}`}
                >
                  <p className="text-sm font-medium">{r.title}</p>
                  <p className={`tabular text-xs ${current ? 'opacity-70' : 'text-ink-faint'}`}>{r.minXp.toLocaleString()} XP</p>
                </li>
              );
            })}
          </ol>
        </section>

        {/* Badges */}
        <section className="mt-10">
          <h2 className="text-xl font-semibold">Badges</h2>
          <ul className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {BADGES.map((b) => {
              const earned = b.earned(catches);
              return (
                <li key={b.id} className={`rounded-lg px-4 py-3 ${earned ? 'bg-cloud-100' : 'bg-white'}`}>
                  <p className={`font-display font-semibold ${earned ? 'text-coral-dark' : 'text-ink-faint'}`}>{b.title}</p>
                  <p className={`mt-0.5 text-sm ${earned ? 'text-ink-muted' : 'text-ink-faint'}`}>{b.description}</p>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Type collection */}
        <section className="mt-10">
          <div className="flex items-baseline justify-between">
            <h2 className="text-xl font-semibold">Aircraft collection</h2>
            <p className="tabular text-sm text-ink-faint">
              {byType.size} of {totalTypes} types
            </p>
          </div>
          {groups.map(([maker, codes]) => (
            <div key={maker} className="mt-5">
              <h3 className="text-sm font-medium text-ink-muted">{maker}</h3>
              <ul className="mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
                {codes.map((code) => (
                  <TypeSlot key={code} code={code} name={AIRCRAFT_TYPES[code]!.name} catchOf={byType.get(code)} />
                ))}
              </ul>
            </div>
          ))}
        </section>

        {/* Logbook */}
        {catches.length > 0 && (
          <section className="mt-10">
            <h2 className="text-xl font-semibold">Logbook</h2>
            <ul className="mt-3 flex flex-col gap-1.5">
              {catches.slice(0, 50).map((c) => (
                <li key={`${c.hex}-${c.caughtAt}`} className="flex items-center gap-3 rounded-lg bg-white p-2 pr-4">
                  <Thumb c={c} className="h-12 w-16" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                      {c.airlineName ?? c.airlineIcao} <span className="text-ink-muted">{c.typeName}</span>
                    </p>
                    <p className="text-xs text-ink-faint">
                      {c.callsign}
                      {c.registration ? `, ${c.registration}` : ''}, {fmtDate(c.caughtAt)}
                      {c.isRemote ? ', remote' : ''}
                    </p>
                  </div>
                  <RarityMark tier={c.tier} className="hidden sm:inline-flex" />
                  <span className="tabular w-16 text-right font-display font-semibold text-coral-dark">+{c.xp}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div>
      <dd className="tabular font-display text-2xl font-semibold">{typeof value === 'number' ? value.toLocaleString() : value}</dd>
      <dt className="text-xs text-ink-muted">{label}</dt>
    </div>
  );
}

function TypeSlot({ code, name, catchOf }: { code: string; name: string; catchOf?: LocalCatch }) {
  return (
    <li className={`overflow-hidden rounded-lg ${catchOf ? 'bg-cloud-100' : 'bg-white'}`} title={catchOf ? `${name}, caught` : `${name}, not caught yet`}>
      {catchOf ? (
        <Thumb c={catchOf} className="aspect-[4/3] w-full" />
      ) : (
        <div className="flex aspect-[4/3] items-center justify-center">
          <svg viewBox="0 0 24 24" className="size-7 rotate-45 fill-cloud-300" aria-hidden>
            <path d={PLANE_PATH} />
          </svg>
        </div>
      )}
      <div className="px-2 py-1.5">
        <p className={`truncate text-xs font-medium ${catchOf ? 'text-ink' : 'text-ink-faint'}`}>{name}</p>
        <p className="text-[11px]" style={{ color: catchOf ? TIER_INK[catchOf.tier] : '#8590AA' }}>
          {code}
        </p>
      </div>
    </li>
  );
}

function Thumb({ c, className }: { c: LocalCatch; className: string }) {
  return c.photoUrl ? (
    <img src={c.photoUrl} alt={`${c.airlineName ?? c.airlineIcao} ${c.typeName}`} className={`${className} shrink-0 rounded-md object-cover`} loading="lazy" />
  ) : (
    <div className={`${className} flex shrink-0 items-center justify-center rounded-md bg-cloud-100`}>
      <svg viewBox="0 0 24 24" className="size-6 rotate-45" style={{ fill: TIER_HEX[c.tier] }} aria-hidden>
        <path d={PLANE_PATH} />
      </svg>
    </div>
  );
}
