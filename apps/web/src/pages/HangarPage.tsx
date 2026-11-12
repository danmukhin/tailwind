import { useGSAP } from '@gsap/react';
import { AIRCRAFT_TYPES, RANKS } from '@tw/shared';
import gsap from 'gsap';
import { BarChart3, BookOpen, Plane, Radar, Trophy } from 'lucide-react';
import { useMemo, useRef } from 'react';
import { Link } from 'react-router';
import { Accordion } from '../components/Accordion.tsx';
import { AnimatedNumber } from '../components/AnimatedNumber.tsx';
import { BadgeShelf } from '../components/BadgeShelf.tsx';
import { buttonClass } from '../components/Button.tsx';
import { HangarMetrics } from '../components/HangarMetrics.tsx';
import { RarityMark } from '../components/RarityMark.tsx';
import { usePilot, type LocalCatch } from '../lib/catches.ts';
import { fmtDate, PLANE_PATH, TIER_HEX, TIER_RANK } from '../lib/format.ts';

gsap.registerPlugin(useGSAP);

/** Types that aren't airliners; left out of the collection. */
const NOT_AIRLINERS = new Set(['C17', 'C130', 'A400', 'PC12', 'B350', 'FA20', 'E55P', 'C208', 'B190']);

export function HangarPage() {
  const pilot = usePilot();
  const { catches } = pilot;
  const rootRef = useRef<HTMLDivElement>(null);

  const best = useMemo(
    () => [...catches].sort((a, b) => TIER_RANK[b.tier] - TIER_RANK[a.tier] || Number(Boolean(b.photoUrl)) - Number(Boolean(a.photoUrl)))[0],
    [catches],
  );
  const byType = useMemo(() => {
    const m = new Map<string, LocalCatch>();
    for (const c of catches) if (c.typeCode && (!m.has(c.typeCode) || (!m.get(c.typeCode)!.photoUrl && c.photoUrl))) m.set(c.typeCode, c);
    return m;
  }, [catches]);
  const groups = useMemo(() => {
    const g = new Map<string, string[]>();
    for (const [code, info] of Object.entries(AIRCRAFT_TYPES)) {
      if (NOT_AIRLINERS.has(code)) continue;
      g.set(info.manufacturer, [...(g.get(info.manufacturer) ?? []), code]);
    }
    return [...g.entries()].sort((a, b) => b[1].length - a[1].length);
  }, []);
  const totalTypes = groups.reduce((n, [, codes]) => n + codes.length, 0);
  const latest = catches[0];

  // Entrance: cards rise in one after another; the XP bar fills.
  useGSAP(
    () => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      gsap
        .timeline({ defaults: { ease: 'power3.out' } })
        .from('[data-enter]', { y: 24, opacity: 0, duration: 0.5, stagger: 0.08 })
        .from('[data-xp-bar]', { scaleX: 0, transformOrigin: 'left center', duration: 1.1 }, 0.2);
    },
    { scope: rootRef },
  );

  return (
    <div className="h-full overflow-y-auto">
      <div ref={rootRef} className="mx-auto flex max-w-3xl flex-col gap-6 px-4 pb-20 pt-8">
        {/* Pilot card */}
        <section data-enter className="relative overflow-hidden rounded-card bg-white px-6 py-7 sm:px-8">
          {best?.photoUrl && (
            <>
              <img src={best.photoUrl} alt="" className="absolute inset-y-0 right-0 hidden h-full w-1/2 object-cover sm:block" />
              <div className="absolute inset-y-0 right-0 hidden w-1/2 bg-gradient-to-r from-white to-white/0 sm:block" />
            </>
          )}
          <div className="relative max-w-sm">
            <p className="text-sm text-ink-muted">Level {pilot.level}</p>
            <h1 className="mt-1 text-4xl font-semibold tracking-tight sm:text-5xl">{pilot.rank.title}</h1>
            <p className="mt-4 font-display text-2xl font-semibold">
              <AnimatedNumber value={pilot.xp} duration={1.2} /> <span className="text-base font-medium text-ink-muted">XP</span>
            </p>
            <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-cloud-100">
              <div data-xp-bar className="h-full rounded-full bg-coral" style={{ width: `${Math.max(2, Math.round(pilot.progress * 100))}%` }} />
            </div>
            <p className="mt-2 text-sm text-ink-muted">
              {pilot.next ? `${pilot.xpToNext.toLocaleString()} XP to ${pilot.next.title}` : 'Top rank reached'}
            </p>
          </div>
        </section>

        {catches.length === 0 && (
          <section data-enter className="rounded-card bg-white px-6 py-6">
            <p className="text-ink-muted">Your hangar is empty. Catch a plane that's in range and it will be parked here.</p>
            <Link to="/" className={buttonClass('primary', 'md', 'mt-4 inline-flex')}>
              <Radar size={18} strokeWidth={2.25} aria-hidden /> Go to the scope
            </Link>
          </section>
        )}

        <div data-enter>
          <BadgeShelf catches={catches} />
        </div>

        <div data-enter className="flex flex-col gap-3">
          <Accordion title="Stats" icon={BarChart3} summary={`${catches.length} ${catches.length === 1 ? 'catch' : 'catches'} so far`}>
            <HangarMetrics catches={catches} />
          </Accordion>

          <Accordion
            title="Aircraft collection"
            icon={Plane}
            summary={
              <span className="flex items-center gap-3">
                <span className="tabular">
                  {byType.size} of {totalTypes} types
                </span>
                <span className="inline-block h-1.5 w-24 overflow-hidden rounded-full bg-cloud-100">
                  <span className="block h-full rounded-full bg-coral" style={{ width: `${(byType.size / totalTypes) * 100}%` }} />
                </span>
              </span>
            }
          >
            <Collection groups={groups} byType={byType} />
          </Accordion>

          <Accordion title="Ranks" icon={Trophy} summary={pilot.next ? `${pilot.rank.title}, next is ${pilot.next.title}` : pilot.rank.title}>
            <RankLadder xp={pilot.xp} level={pilot.level} />
          </Accordion>

          <Accordion
            title="Logbook"
            icon={BookOpen}
            summary={latest ? `Last catch: ${latest.airlineName ?? latest.airlineIcao} ${latest.typeName}, ${fmtDate(latest.caughtAt)}` : 'No catches yet'}
          >
            <Logbook catches={catches} />
          </Accordion>
        </div>
      </div>
    </div>
  );
}

/** Caught types with photos first; the rest listed quietly by manufacturer. */
function Collection({ groups, byType }: { groups: [string, string[]][]; byType: Map<string, LocalCatch> }) {
  const caught = [...byType.values()];
  return (
    <div className="flex flex-col gap-6">
      {caught.length > 0 ? (
        <ul data-reveal className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2">
          {caught.map((c) => (
            <li key={c.typeCode} className="w-40 shrink-0 snap-start">
              <Thumb c={c} className="aspect-[4/3] w-full rounded-xl" />
              <p className="mt-2 truncate text-sm font-medium">{c.typeName}</p>
              <RarityMark tier={c.tier} className="mt-1" />
            </li>
          ))}
        </ul>
      ) : (
        <p data-reveal className="text-sm text-ink-muted">
          Types you catch will appear here with a photo.
        </p>
      )}

      <div data-reveal>
        <h3 className="text-sm font-medium text-ink-muted">Still to find</h3>
        <dl className="mt-2 flex flex-col gap-2 text-sm">
          {groups.map(([maker, codes]) => {
            const missing = codes.filter((c) => !byType.has(c));
            if (missing.length === 0) return null;
            return (
              <div key={maker} className="flex gap-3">
                <dt className="w-24 shrink-0 font-medium">{maker}</dt>
                <dd className="text-ink-muted">{missing.map((c) => AIRCRAFT_TYPES[c]!.name).join(', ')}</dd>
              </div>
            );
          })}
        </dl>
      </div>
    </div>
  );
}

/** Vertical ladder: reached ranks filled, current one highlighted. */
function RankLadder({ xp, level }: { xp: number; level: number }) {
  return (
    <ol className="relative ml-3 border-l-2 border-cloud-200">
      {RANKS.map((r, i) => {
        const reached = xp >= r.minXp;
        const current = i + 1 === level;
        return (
          <li key={r.title} data-reveal className="relative pb-4 pl-6 last:pb-0">
            <span
              className={`absolute -left-[9px] top-1 size-4 rounded-full border-2 ${
                current ? 'border-coral bg-coral' : reached ? 'border-coral bg-white' : 'border-cloud-300 bg-white'
              }`}
              aria-hidden
            />
            <p className={`font-medium ${reached ? 'text-ink' : 'text-ink-faint'}`}>
              {r.title}
              {current && <span className="ml-2 text-sm font-normal text-coral-dark">You are here</span>}
            </p>
            <p className="tabular text-xs text-ink-faint">{r.minXp.toLocaleString()} XP</p>
          </li>
        );
      })}
    </ol>
  );
}

function Logbook({ catches }: { catches: LocalCatch[] }) {
  if (catches.length === 0) return <p className="text-sm text-ink-muted">Nothing logged yet.</p>;
  return (
    <ul className="flex flex-col divide-y divide-cloud-100">
      {catches.slice(0, 30).map((c) => (
        <li key={`${c.hex}-${c.caughtAt}`} data-reveal className="flex items-center gap-3 py-2.5">
          <Thumb c={c} className="h-11 w-14 rounded-lg" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">
              {c.airlineName ?? c.airlineIcao} <span className="font-normal text-ink-muted">{c.typeName}</span>
            </p>
            <p className="text-xs text-ink-faint">
              {fmtDate(c.caughtAt)}, {c.callsign}
              {c.isRemote ? ', remote' : ''}
            </p>
          </div>
          <span className="tabular font-display font-semibold text-coral-dark">+{c.xp}</span>
        </li>
      ))}
    </ul>
  );
}

function Thumb({ c, className }: { c: LocalCatch; className: string }) {
  return c.photoUrl ? (
    <img src={c.photoUrl} alt={`${c.airlineName ?? c.airlineIcao} ${c.typeName}`} className={`${className} shrink-0 object-cover`} loading="lazy" />
  ) : (
    <div className={`${className} flex shrink-0 items-center justify-center bg-cloud-100`}>
      <svg viewBox="0 0 24 24" className="size-6 rotate-45" style={{ fill: TIER_HEX[c.tier] }} aria-hidden>
        <path d={PLANE_PATH} />
      </svg>
    </div>
  );
}
