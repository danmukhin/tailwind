import { useGSAP } from '@gsap/react';
import { COLLECTION_SETS, DIFFICULTY_LABEL, DIFFICULTY_RANK, nextInsigniaText, setProgress, type RarityTier } from '@tw/shared';
import gsap from 'gsap';
import { Check, Radar, Settings } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Avatar } from '../components/Avatar.tsx';
import { buttonClass, Segmented } from '../components/Button.tsx';
import { CallsignTag } from '../components/CallsignTag.tsx';
import { FlightData } from '../components/FlightData.tsx';
import { InfoTip } from '../components/InfoTip.tsx';
import { LevelLadder, nextUnlock } from '../components/LevelLadder.tsx';
import { NoPhoto } from '../components/NoPhoto.tsx';
import { ShoulderBoard } from '../components/ShoulderBoard.tsx';
import { XpChart } from '../components/PilotParts.tsx';
import { usePilot, type LocalCatch } from '../lib/catches.ts';
import { fmtDate, JADE, planePath, TIER_HEX, TIER_LABEL } from '../lib/format.ts';
import { AIRLINER_CODES, AIRLINER_TYPES, hangarAirlines, hangarTypes, HANGAR_RIBBONS, typeFullName, type AirlineEntry, type TypeEntry } from '../lib/hangar.ts';
import { pilotId, usePilotName } from '../lib/pilot.ts';
import { useProfile } from '../lib/profile.ts';
import { RIBBONS, type RibbonId } from '../lib/ribbons.ts';
import { currentStreak, xpOverTime } from '../lib/stats.ts';
import { usePageTour } from '../lib/tour.tsx';
import { PROFILE_TOUR, PROGRESSION_TOUR } from '../lib/tours.ts';

gsap.registerPlugin(useGSAP);

const SECTIONS = [
  { id: 'collection', label: 'Collection' },
  { id: 'sets', label: 'Sets' },
  { id: 'logbook', label: 'Logbook' },
] as const;
type SectionId = (typeof SECTIONS)[number]['id'];

/** Old tab links (#badges, #stats, …) land on the section that took their place. */
const ALIASES: Record<string, string> = {
  overview: 'you',
  progression: 'levels',
  unlocks: 'levels',
  badges: 'collection',
  stats: 'logbook',
  records: 'logbook',
  progress: 'logbook',
};

const TIERS: RarityTier[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
const sectionEl = (id: string) => document.getElementById(`hangar-${id}`);

/**
 * Scroll only the Hangar's own pane (scrollIntoView would also move the window and hide the app
 * header), leaving the section's strip at the top.
 */
function scrollToSection(root: HTMLElement | null, id: string, smooth: boolean) {
  const el = sectionEl(id);
  if (!root || !el) return;
  const top = root.scrollTop + el.getBoundingClientRect().top - root.getBoundingClientRect().top;
  root.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
}

/**
 * You as a pilot, on one page: your licence (level, XP, what's next) and numbers, then your collection
 * (most-caught types, then every type), the sets to finish, and the logbook. Each section starts with
 * a dark strip that sticks to the top while you're in it. Settings live on their own page.
 */
export function HangarPage() {
  const pilot = usePilot();
  const { catches } = pilot;
  const name = usePilotName();
  const profile = useProfile().data;
  const { hash } = useLocation();
  const navigate = useNavigate();
  const scrollRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [levelsOpen, setLevelsOpen] = useState(false);
  const [view, setView] = useState<CollectionView>('types');
  const next = nextUnlock(pilot.xp);

  usePageTour(levelsOpen ? 'progression' : 'profile', levelsOpen ? PROGRESSION_TOUR : PROFILE_TOUR);

  const types = useMemo(() => hangarTypes(catches), [catches]);
  const airlineList = useMemo(() => hangarAirlines(catches), [catches]);
  const sets = useMemo(() => {
    const caught = {
      types: new Set(catches.flatMap((c) => (c.typeCode ? [c.typeCode] : []))),
      airlines: new Set(catches.map((c) => c.airlineIcao)),
    };
    return COLLECTION_SETS.map((set) => ({ set, p: setProgress(set, caught) }));
  }, [catches]);

  // A link to a section (or an old tab) scrolls there; #settings has its own page now.
  const key = hash.replace('#', '');
  useEffect(() => {
    if (key === 'settings') {
      navigate('/settings', { replace: true });
      return;
    }
    if (key === 'progression' || key === 'unlocks') setLevelsOpen(true);
    const id = key === 'you' || SECTIONS.some((s) => s.id === key) ? key : ALIASES[key];
    if (!id) return;
    const frame = requestAnimationFrame(() => scrollToSection(scrollRef.current, id, false));
    return () => cancelAnimationFrame(frame);
  }, [key, navigate]);

  const jump = (id: SectionId) => {
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    scrollToSection(scrollRef.current, id, smooth);
  };

  // One moment of motion: the XP bar on the licence fills to where you are.
  useGSAP(
    () => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      gsap.from('[data-xp-bar]', { scaleX: 0, transformOrigin: 'left center', duration: 1.1, ease: 'power3.out', delay: 0.15 });
    },
    { scope: rootRef },
  );

  const streak = currentStreak(catches);
  const setsDone = sets.filter((s) => s.p.complete).length;

  const toNext = pilot.next ? pilot.next.minXp - pilot.xp : 0;
  const nextBoard = nextInsigniaText(pilot.level);

  return (
    <div ref={scrollRef} className="h-full overflow-y-auto">
      <div ref={rootRef} className="page pt-6">
        <nav data-tour="profile-tabs" aria-label="Hangar sections" className="flex flex-wrap items-center gap-x-1 gap-y-2">
          <span className="mr-2 hidden text-sm text-ink-muted sm:inline">Jump to</span>
          {SECTIONS.map((s) => (
            <button key={s.id} type="button" onClick={() => jump(s.id)} className={buttonClass('ghost', 'sm')}>
              {s.label}
            </button>
          ))}
          <Link to="/settings" aria-label="Settings" className={buttonClass('secondary', 'sm', 'ml-auto')}>
            <Settings size={16} strokeWidth={2} aria-hidden /> <span className="hidden sm:inline">Settings</span>
          </Link>
        </nav>

        {/* You: the licence, what's next, and your numbers */}
        <section id="hangar-you" aria-label="You" className="pt-5">
          {/* The licence: a paper ticket, its jade stub holding your shoulder board and level */}
          <div data-tour="profile-level" className="flex max-w-2xl">
            <div className="flex min-w-0 flex-1 items-center gap-5 rounded-l-[10px] bg-white px-5 py-5 ring-1 ring-inset ring-cloud-200 sm:px-6">
              <span className="hidden shrink-0 sm:block">
                <Avatar src={profile?.avatar ?? null} seed={pilotId()} size={68} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-mono text-xs text-ink-faint">
                  PILOT{profile && ` · SINCE ${fmtDate(new Date(profile.joinedAt).getTime()).toUpperCase()}`}
                </p>
                <h1 className="mt-1.5 truncate text-[34px] leading-none">{name}</h1>
                <p className="mt-1 truncate text-ink-muted">{pilot.rank.title}</p>
                <div
                    className="mt-3 h-1.5 overflow-hidden rounded-sm bg-cloud-200"
                    role="progressbar"
                    aria-valuenow={Math.round(pilot.progress * 100)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={pilot.next ? `Progress to ${pilot.next.title}` : 'Top rank'}
                  >
                    <div data-xp-bar className="h-full rounded-sm bg-jade" style={{ width: `${Math.max(2, Math.round(pilot.progress * 100))}%` }} />
                  </div>
                <p className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
                  {nextBoard ? (
                    <span>
                      <span className="font-mono">{toNext.toLocaleString()} XP</span> to {nextBoard}
                    </span>
                  ) : (
                    <span>Top rank</span>
                  )}
                  <span className="font-mono text-ink-muted">
                    {pilot.xp.toLocaleString()}
                    {pilot.next && ` / ${pilot.next.minXp.toLocaleString()}`} XP
                  </span>
                </p>
              </div>
            </div>
            <div className="relative flex shrink-0 flex-col items-center justify-center gap-3 rounded-r-[10px] border-l-2 border-dashed border-white bg-jade px-4 text-white sm:flex-row sm:px-5">
              <span className="absolute -left-[10px] -top-[9px] size-[18px] rounded-full bg-cloud" aria-hidden />
              <span className="absolute -bottom-[9px] -left-[10px] size-[18px] rounded-full bg-cloud" aria-hidden />
              <ShoulderBoard level={pilot.level} width={34} />
              <span className="flex flex-col items-center">
                <span className="font-mono text-xs text-white/80">LEVEL</span>
                <span className="font-mono text-5xl leading-none">{pilot.level}</span>
              </span>
            </div>
          </div>

          <div data-tour="profile-next" className="mt-4 flex max-w-2xl flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <p className="text-ink-muted">
              {!next
                ? 'Every zone and the farthest reach are unlocked.'
                : next.level === pilot.level + 1
                  ? `${next.title} unlocks ${next.moreZones ? `zone ${next.zones} and ` : ''}zones up to ${next.reachKm} km from home.`
                  : `Level ${next.level}, ${next.title}, ${next.xpNeeded.toLocaleString()} XP away, unlocks ${next.moreZones ? `zone ${next.zones} and ` : ''}zones up to ${next.reachKm} km from home.`}
            </p>
            <button type="button" aria-expanded={levelsOpen} onClick={() => setLevelsOpen((o) => !o)} className={buttonClass('secondary', 'sm', 'shrink-0')}>
              {levelsOpen ? 'Hide ranks' : 'All ranks'}
            </button>
          </div>

          {levelsOpen && (
            <div id="hangar-levels" className="mt-8">
              <h2 className="flex items-center gap-1 text-2xl">
                Ranks and unlocks <InfoTip topic="zone" />
              </h2>
              <p className="mt-1 text-ink-muted">Every rank has its own shoulder board: stripes up to Captain, then a star for each rank above.</p>
              <div className="mt-5">
                <LevelLadder xp={pilot.xp} />
              </div>
              <Link data-tour="manage-zones" to="/map?zones=1" className={buttonClass('secondary', 'md', 'mt-5')}>
                Manage zones on the map
              </Link>
            </div>
          )}

          <dl data-tour="profile-figures" className="mt-8 flex flex-wrap gap-x-12 gap-y-5 border-t border-cloud-200 pt-5">
            <Readout label="Types" value={types.length} unit={`of ${AIRLINER_TYPES}`} />
            <Readout label="Airlines" value={airlineList.length} />
            <Readout label="Catches" value={catches.length} />
            <Readout label="Sets" value={setsDone} unit={`of ${sets.length}`} />
            <Readout label="Streak" value={streak} unit={streak === 1 ? 'day' : 'days'} />
          </dl>
        </section>

        <section id="hangar-collection" aria-labelledby="collection-title" className="mt-14">
          <Strip id="collection-title" title="Collection">
            {types.length} of {AIRLINER_TYPES} types · {catches.length.toLocaleString()} {catches.length === 1 ? 'catch' : 'catches'}
          </Strip>
          {types.length === 0 ? <EmptyCollection /> : <Collection types={types} airlines={airlineList} view={view} setView={setView} />}
        </section>

        <section id="hangar-sets" aria-labelledby="sets-title" className="mt-14">
          <Strip id="sets-title" title="Sets">
            {setsDone} of {sets.length} done
          </Strip>
          <p className="mt-4 text-ink-muted">Catch every plane in a set for bonus XP.</p>
          <Sets sets={sets} />
        </section>

        <section id="hangar-logbook" aria-labelledby="logbook-title" className="mt-14">
          <Strip id="logbook-title" title="Logbook">
            {catches.length.toLocaleString()} {catches.length === 1 ? 'entry' : 'entries'}
          </Strip>
          <Logbook catches={catches} />
        </section>
      </div>
    </div>
  );
}

/**
 * A section's header: a dark strip like one on a controller's board, its name on the left and its
 * numbers on the right. It sticks to the top while you're in its section, so it says where you are.
 */
function Strip({ id, title, children }: { id: string; title: string; children?: ReactNode }) {
  return (
    <div className="sticky top-0 z-10 flex items-center gap-3 rounded bg-ink px-3.5 py-2.5 text-white">
      <span className="h-4 w-1 shrink-0 rounded-sm bg-jade-light" aria-hidden />
      <h2 id={id} className="font-mono text-sm uppercase leading-none tracking-wide text-white">
        {title}
      </h2>
      {children && <p className="ml-auto truncate font-mono text-xs uppercase text-white/75">{children}</p>}
    </div>
  );
}

/** A label over a big mono number, with its unit in small capitals. */
function Readout({ label, value, unit }: { label: string; value: number; unit?: string }) {
  return (
    <div>
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="mt-1 flex items-baseline gap-1.5 whitespace-nowrap">
        <span className="font-mono text-[28px] leading-none">{value.toLocaleString()}</span>
        {unit && <span className="text-xs font-semibold uppercase text-ink-muted">{unit}</span>}
      </dd>
    </div>
  );
}

function EmptyCollection() {
  return (
    <div className="mt-5 border-l-2 border-jade pl-4">
      <p className="font-medium">No catches yet.</p>
      <p className="mt-1 max-w-lg text-ink-muted">Catch a plane flying inside one of your active zones and it starts your collection, your XP and your ribbons.</p>
      <Link to="/" className={buttonClass('primary', 'md', 'mt-3 inline-flex')}>
        <Radar size={18} strokeWidth={2} aria-hidden /> Find a plane to catch
      </Link>
    </div>
  );
}

/** A catch's photo, or the rarity sky when there's none. */
function Photo({ c, tier = c.tier, className = '' }: { c: LocalCatch; tier?: RarityTier; className?: string }) {
  return (
    <span className={`relative block overflow-hidden bg-cloud-100 ${className}`}>
      {c.photoUrl ? <img src={c.photoUrl} alt="" className="size-full object-cover" /> : <NoPhoto tier={tier} typeCode={c.typeCode} size="sm" />}
    </span>
  );
}

const THUMB = 'h-[34px] w-[52px] shrink-0 border-2 border-white ring-1 ring-cloud-200';
const PLAIN_TAG = 'inline-flex rounded-[3px] px-1.5 py-0.5 font-display text-base font-semibold leading-tight ring-1 ring-inset ring-cloud-300';

/** One plane mark per catch, in the type's rarity colour. */
function CatchMarks({ entry }: { entry: TypeEntry }) {
  const MAX = 30;
  return (
    <span className="mt-2 flex flex-wrap items-center gap-0.5" aria-hidden>
      {Array.from({ length: Math.min(entry.count, MAX) }, (_, i) => (
        <svg key={i} viewBox="0 0 24 24" className="size-[15px] rotate-45" style={{ fill: TIER_HEX[entry.tier] }}>
          <path d={planePath(entry.code)} />
        </svg>
      ))}
      {entry.count > MAX && <span className="ml-1 font-mono text-xs text-ink-muted">+{entry.count - MAX}</span>}
    </span>
  );
}

function RibbonChip({ id }: { id: RibbonId }) {
  return (
    <span className="whitespace-nowrap px-1.5 py-0.5 font-mono text-xs tracking-wider text-white" style={{ background: RIBBONS[id].color }}>
      {RIBBONS[id].label}
    </span>
  );
}

type CollectionView = 'types' | 'all' | 'airlines';

/**
 * Your five most-caught types as prints with a mark per catch, then a list you can switch between
 * your types (filterable by ribbon), every airliner type (the ones you don't have outlined) and
 * the airlines you've caught.
 */
function Collection({
  types,
  airlines,
  view,
  setView,
}: {
  types: TypeEntry[];
  airlines: AirlineEntry[];
  view: CollectionView;
  setView: (v: CollectionView) => void;
}) {
  const [filter, setFilter] = useState<RibbonId | null>(null);
  const top = types.slice(0, 5);
  const counts = HANGAR_RIBBONS.map((id) => ({ id, n: types.filter((t) => t.ribbons.includes(id)).length })).filter((r) => r.n > 0);
  const shown = view === 'types' && filter ? types.filter((t) => t.ribbons.includes(filter)) : types;
  const missing = useMemo(() => {
    const have = new Set(types.map((t) => t.code));
    return AIRLINER_CODES.filter((c) => !have.has(c))
      .map((code) => ({ code, name: typeFullName(code) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [types]);
  const title =
    view === 'airlines' ? 'Airlines you have caught' : view === 'all' ? 'Every airliner type' : filter ? `Types with ${RIBBONS[filter].label}` : 'Every type you have';

  return (
    <>
      <h3 className="mt-6 text-xl">Most caught</h3>
      <ul className="mt-3 grid grid-cols-2 gap-x-5 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
        {top.map((t) => (
          <li key={t.code} className="min-w-0">
            <div className="bg-white p-1 pb-0 ring-1 ring-cloud-200">
              <Photo c={t.best} tier={t.tier} className="aspect-[3/2]" />
              <p className="flex items-center justify-between px-0.5 py-1.5 font-mono text-xs">
                <span>{t.code}</span>
                <span>×{t.count}</span>
              </p>
            </div>
            <CatchMarks entry={t} />
            <p className="mt-1.5 truncate text-sm font-semibold">{t.name}</p>
          </li>
        ))}
      </ul>

      <div className="mt-12 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h3 className="text-xl">{title}</h3>
        <Segmented
          label="Show"
          size="sm"
          value={view}
          onChange={(v) => {
            setView(v);
            setFilter(null);
          }}
          options={[
            { value: 'types', label: `Your types (${types.length})` },
            { value: 'all', label: `All ${AIRLINER_TYPES} types` },
            { value: 'airlines', label: `Airlines (${airlines.length})` },
          ]}
        />
      </div>

      {view === 'types' && counts.length > 0 && (
        <div data-tour="hangar-ribbons" className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2" role="group" aria-label="Filter by ribbon">
          {counts.map(({ id, n }) => (
            <button
              key={id}
              type="button"
              title={RIBBONS[id].meaning}
              aria-pressed={filter === id}
              onClick={() => setFilter((f) => (f === id ? null : id))}
              className={`inline-flex items-center gap-1.5 transition-opacity ${filter && filter !== id ? 'opacity-45 hover:opacity-80' : ''}`}
            >
              <RibbonChip id={id} />
              <span className="font-mono text-xs text-ink-muted">×{n}</span>
            </button>
          ))}
          {filter && (
            <button type="button" onClick={() => setFilter(null)} className={buttonClass('ghost', 'sm')}>
              Show all
            </button>
          )}
        </div>
      )}

      <ul className="mt-4 gap-x-12 border-t border-cloud-200 md:columns-2">
        {view === 'airlines'
          ? airlines.map((a) => <AirlineRow key={a.icao} a={a} />)
          : shown.map((t) => <TypeRow key={t.code} t={t} chip={filter ?? t.ribbons[0]} />)}
        {view === 'all' &&
          missing.map((m) => (
            <li key={m.code} className="flex break-inside-avoid items-center gap-3 border-b border-cloud-200 py-2 text-ink-faint">
              <span className="flex h-[34px] w-[52px] shrink-0 items-center justify-center ring-1 ring-inset ring-cloud-300" aria-hidden>
                <svg viewBox="0 0 24 24" className="size-5 rotate-45">
                  <path d={planePath(m.code)} fill="none" stroke="currentColor" strokeWidth="1.2" />
                </svg>
              </span>
              <span className="w-16 shrink-0">
                <span className={PLAIN_TAG}>{m.code}</span>
              </span>
              <span className="min-w-0 flex-1 truncate text-sm">
                {m.name}
                <span className="sr-only">, not caught yet</span>
              </span>
              <span className="w-7 shrink-0 text-right font-mono text-sm" aria-hidden>
                –
              </span>
            </li>
          ))}
      </ul>
    </>
  );
}

function TypeRow({ t, chip }: { t: TypeEntry; chip?: RibbonId }) {
  return (
    <li className="flex break-inside-avoid items-center gap-3 border-b border-cloud-200 py-2">
      <Photo c={t.best} tier={t.tier} className={THUMB} />
      <span className="w-16 shrink-0">
        <CallsignTag callsign={t.code} tier={t.tier} />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-semibold">
        {t.name}
        <span className="sr-only">, {TIER_LABEL[t.tier]}</span>
        {t.ribbons.length > 0 && <span className="sr-only">. Ribbons: {t.ribbons.map((r) => RIBBONS[r].label).join(', ')}</span>}
      </span>
      {chip && (
        <span className="hidden shrink-0 sm:inline" aria-hidden>
          <RibbonChip id={chip} />
        </span>
      )}
      <span className="w-7 shrink-0 text-right font-mono text-sm">{t.count}</span>
    </li>
  );
}

/** An airline: a photo of one of its planes, its code, its name and the types you've caught from it. */
function AirlineRow({ a }: { a: AirlineEntry }) {
  const MAX = 4;
  return (
    <li className="flex break-inside-avoid items-center gap-3 border-b border-cloud-200 py-2">
      <Photo c={a.best} className={THUMB} />
      <span className="w-16 shrink-0">
        <span className={`${PLAIN_TAG} text-ink-muted`}>{a.icao}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{a.name}</span>
        <span className="block truncate font-mono text-xs text-ink-faint">
          {a.types.slice(0, MAX).join(' · ')}
          {a.types.length > MAX && ` +${a.types.length - MAX}`}
        </span>
      </span>
      <span className="w-7 shrink-0 text-right font-mono text-sm">{a.count}</span>
    </li>
  );
}

/** Four bars, filled up to the set's difficulty, with the word beside them. */
function Difficulty({ level }: { level: keyof typeof DIFFICULTY_RANK }) {
  const n = DIFFICULTY_RANK[level];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase text-ink-muted">
      <span className="flex items-end gap-0.5" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={`w-1 rounded-sm ${i <= n ? 'bg-ink-muted' : 'bg-cloud-300'}`} style={{ height: 4 + i * 2 }} />
        ))}
      </span>
      {DIFFICULTY_LABEL[level]}
    </span>
  );
}

/**
 * Each set with its members as plane marks: jade when caught, outlined when not. Unfinished sets
 * first, easiest first; finished ones last.
 */
function Sets({ sets }: { sets: { set: (typeof COLLECTION_SETS)[number]; p: ReturnType<typeof setProgress> }[] }) {
  const sorted = [...sets].sort(
    (a, b) =>
      Number(a.p.complete) - Number(b.p.complete) ||
      DIFFICULTY_RANK[a.set.difficulty] - DIFFICULTY_RANK[b.set.difficulty] ||
      b.p.have / b.p.need - a.p.have / a.p.need,
  );
  return (
    <ul className="mt-5 grid gap-x-12 border-t border-cloud-200 md:grid-cols-2">
      {sorted.map(({ set, p }) => (
        <li key={set.id} className="border-b border-cloud-200 py-4">
          <div className="flex items-baseline justify-between gap-3">
            <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-display text-lg font-semibold leading-tight">{set.name}</span>
              <Difficulty level={set.difficulty} />
            </p>
            {p.complete ? (
              <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-caught">
                <Check size={15} strokeWidth={2.75} aria-hidden /> Done, {set.reward.xp} XP
              </span>
            ) : (
              <FlightData size="sm" text={`+${set.reward.xp}`} unit="XP" />
            )}
          </div>
          <p className="text-sm text-ink-muted">
            {p.have} of {p.need}. {set.description}
          </p>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-3">
            {p.members.map((m) => {
              const code = set.by === 'type' ? set.members.find((x) => x.label === m.label)?.codes[0] : undefined;
              return (
                <li key={m.label} className="flex flex-col items-center gap-1">
                  <svg viewBox="0 0 24 24" className="size-5 rotate-45" aria-hidden>
                    <path d={planePath(code)} fill={m.caught ? JADE : 'none'} stroke={m.caught ? 'none' : '#8590AA'} strokeWidth="1.2" />
                  </svg>
                  <span className={`font-mono text-xs ${m.caught ? 'text-ink' : 'text-ink-faint'}`}>
                    {m.label}
                    <span className="sr-only">{m.caught ? ', caught' : ', not yet'}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/** Two small charts (XP over 30 days, catches by rarity), then your catches, latest first. */
function Logbook({ catches }: { catches: LocalCatch[] }) {
  const [all, setAll] = useState(false);
  const series = useMemo(() => xpOverTime(catches, 30), [catches]);
  if (catches.length === 0) return <p className="mt-3 text-ink-muted">Nothing logged yet.</p>;
  const byTier = TIERS.map((t) => ({ t, n: catches.filter((c) => c.tier === t).length })).filter((x) => x.n > 0);
  const LIMIT = 5;
  const shown = all ? catches : catches.slice(0, LIMIT);

  return (
    <>
      <div className="mt-4 grid gap-x-12 gap-y-8 lg:grid-cols-2">
        <div>
          <h3 className="font-sans text-sm font-medium tracking-normal text-ink-muted">Total XP, last 30 days</h3>
          <XpChart data={series} />
        </div>
        <div>
          <h3 className="font-sans text-sm font-medium tracking-normal text-ink-muted">Catches by rarity</h3>
          <div className="mt-10 flex h-2.5 gap-0.5" role="img" aria-label={byTier.map((x) => `${x.n} ${TIER_LABEL[x.t]}`).join(', ')}>
            {byTier.map((x) => (
              <span key={x.t} className="rounded-sm" style={{ flexGrow: x.n, background: TIER_HEX[x.t] }} />
            ))}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1" aria-hidden>
            {byTier.map((x) => (
              <li key={x.t} className="flex items-center gap-1.5 font-mono text-xs text-ink-muted">
                <span className="size-2 rounded-sm" style={{ background: TIER_HEX[x.t] }} />
                {x.n} {TIER_LABEL[x.t].toUpperCase()}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <ul className="mt-8 flex flex-col divide-y divide-cloud-200 border-y border-cloud-200">
        {shown.map((c) => (
          <li key={`${c.hex}-${c.caughtAt}`} className="flex items-center gap-4 py-2.5">
            <span className="w-24 shrink-0">
              <CallsignTag callsign={c.callsign} tier={c.tier} />
            </span>
            <span className="min-w-0 flex-1 font-semibold leading-snug">
              <span className="block truncate">{c.airlineName ?? c.airlineIcao}</span>
              <span className="block truncate text-sm text-ink-muted">{c.typeName}</span>
            </span>
            <span className="shrink-0 text-right">
              <FlightData size="sm" text={`+${c.xp}`} unit="XP" />
              <span className="mt-1 block text-xs text-ink-faint">
                {fmtDate(c.caughtAt)}
                {c.isRemote ? ', remote' : ''}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {catches.length > LIMIT && (
        <button type="button" onClick={() => setAll((a) => !a)} className={buttonClass('secondary', 'sm', 'mt-4')}>
          {all ? 'Show fewer' : `Show the full logbook (${catches.length.toLocaleString()})`}
        </button>
      )}
    </>
  );
}
