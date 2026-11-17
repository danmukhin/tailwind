import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { Radar } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { AlertPreferences } from '../components/AlertBell.tsx';
import { BadgeGrid } from '../components/BadgeShelf.tsx';
import { BoostsPanel } from '../components/BoostsPanel.tsx';
import { Button, buttonClass, Segmented } from '../components/Button.tsx';
import { CollectionGrid } from '../components/CollectionGrid.tsx';
import { HangarMetrics } from '../components/HangarMetrics.tsx';
import { InfoTip } from '../components/InfoTip.tsx';
import { LevelLadder, nextUnlock } from '../components/LevelLadder.tsx';
import { PilotNameForm } from '../components/PilotNameForm.tsx';
import { Figure, HomeSettings, PhotoEditor, XpChart } from '../components/PilotParts.tsx';
import { RecordsPanel } from '../components/RecordsPanel.tsx';
import { SetsPanel } from '../components/SetsPanel.tsx';
import { useProgress } from '../lib/goals.tsx';
import { StateTag } from '../components/StateTag.tsx';
import { BADGES } from '../lib/badges.ts';
import { usePilot, type LocalCatch } from '../lib/catches.ts';
import { escapeCount } from '../lib/escapes.ts';
import { fmtDate, PLANE_PATH, TIER_HEX } from '../lib/format.ts';
import { usePilotName } from '../lib/pilot.ts';
import { useProfile } from '../lib/profile.ts';
import { usePageTour, useTour } from '../lib/tour.tsx';
import { PROFILE_TOUR, PROGRESSION_TOUR, SETTINGS_TOUR } from '../lib/tours.ts';
import { currentStreak, longestStreak, xpOverTime } from '../lib/stats.ts';
import { isActive, useZones } from '../lib/zones.ts';

gsap.registerPlugin(useGSAP);

const TABS = [
  { value: 'overview', label: 'Overview' },
  { value: 'progression', label: 'Progression' },
  { value: 'boosts', label: 'Boosts' },
  { value: 'badges', label: 'Badges' },
  { value: 'collection', label: 'Collection' },
  { value: 'stats', label: 'Stats' },
  { value: 'settings', label: 'Settings' },
] as const;
type Tab = (typeof TABS)[number]['value'];

/** Old section links (#unlocks, #records, …) still land on the right tab. */
const ALIASES: Record<string, Tab> = { unlocks: 'progression', progress: 'stats', records: 'stats', logbook: 'stats' };

/**
 * You as a pilot. Always visible: who you are and where you stand (level, XP, what's next).
 * Everything else sits in tabs: progression, badges, collection, stats and settings.
 */
export function HangarPage() {
  const pilot = usePilot();
  const { catches } = pilot;
  const name = usePilotName();
  const profile = useProfile().data;
  const zones = useZones().data;
  const { hash } = useLocation();
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);

  const key = hash.replace('#', '');
  const tab: Tab = TABS.some((t) => t.value === key) ? (key as Tab) : (ALIASES[key] ?? 'overview');
  const setTab = (t: Tab) => navigate({ hash: t === 'overview' ? '' : t }, { replace: true });
  const next = nextUnlock(pilot.xp);
  usePageTour(
    tab === 'progression' ? 'progression' : tab === 'settings' ? 'settings' : 'profile',
    tab === 'progression' ? PROGRESSION_TOUR : tab === 'settings' ? SETTINGS_TOUR : PROFILE_TOUR,
  );

  // One moment of motion: the XP bar fills to where you are.
  useGSAP(
    () => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      gsap.from('[data-xp-bar]', { scaleX: 0, transformOrigin: 'left center', duration: 1.1, ease: 'power3.out', delay: 0.15 });
    },
    { scope: rootRef },
  );

  return (
    <div className="h-full overflow-y-auto">
      <div ref={rootRef} className="mx-auto max-w-5xl px-4 pb-24 pt-8 lg:px-8">
        {/* Primary: who you are, your level, and what's next */}
        <header className="grid items-end gap-x-10 gap-y-6 sm:grid-cols-[auto_minmax(0,1fr)]">
          <PhotoEditor src={profile?.avatar ?? null} />
          <div data-tour="profile-level">
            <h1 className="text-5xl leading-none">{name}</h1>
            <p className="mt-2 flex flex-wrap items-center gap-x-2 text-ink-muted">
              <span>
                Level {pilot.level}, {pilot.rank.title}
                {profile && `. Flying since ${fmtDate(new Date(profile.joinedAt).getTime())}`}
              </span>
              <InfoTip topic="xp" />
            </p>
            <p className="mt-5 flex flex-wrap items-baseline gap-x-2">
              <span className="tabular font-display text-4xl font-semibold leading-none">{pilot.xp.toLocaleString()}</span>
              <span className="text-ink-muted">XP</span>
              {pilot.next && (
                <span className="text-ink-muted">
                  of {pilot.next.minXp.toLocaleString()} for level {pilot.level + 1}, {pilot.next.title}
                </span>
              )}
            </p>
            <div className="mt-3 h-1.5 max-w-lg overflow-hidden rounded-sm bg-cloud-200" role="progressbar" aria-valuenow={Math.round(pilot.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Progress to the next level">
              <div data-xp-bar className="h-full bg-coral" style={{ width: `${Math.max(2, Math.round(pilot.progress * 100))}%` }} />
            </div>
            <p data-tour="profile-next" className="mt-2">
              {next ? (
                <>
                  <span className="tabular font-semibold">{next.xpNeeded.toLocaleString()} more XP</span> to level {next.level}, which unlocks{' '}
                  {next.moreZones ? `zone ${next.zones} and ` : ''}zones up to {next.reachKm} km from home.{' '}
                  <button type="button" onClick={() => setTab('progression')} className="text-ink-muted underline decoration-cloud-300 underline-offset-4 hover:text-ink">
                    See every level
                  </button>
                </>
              ) : (
                'Every level is unlocked.'
              )}
            </p>
          </div>
        </header>

        {/* Secondary and detail: in tabs */}
        <div data-tour="profile-tabs" className="mt-10 border-b border-cloud-200">
          <Segmented label="Hangar sections" value={tab} onChange={setTab} options={[...TABS]} />
        </div>

        <div className="mt-8">
          {tab === 'overview' && <Overview catches={catches} zonesActive={zones ? zones.zones.filter((z) => z.inCoverage && isActive(z)).length : null} zonesAllowed={zones?.allowed ?? null} verifiedCatches={profile?.verifiedCatches ?? null} goTo={setTab} />}
          {tab === 'progression' && (
            <section>
              <h2 className="flex items-center gap-1 text-2xl">
                Levels and unlocks <InfoTip topic="zone" />
              </h2>
              <div className="mt-5">
                <LevelLadder xp={pilot.xp} />
              </div>
              <Link data-tour="manage-zones" to="/map?zones=1" className={buttonClass('secondary', 'md', 'mt-5')}>
                Manage zones on the map
              </Link>
            </section>
          )}
          {tab === 'boosts' && <BoostsPanel />}
          {tab === 'badges' && <BadgeGrid catches={catches} />}
          {tab === 'collection' && <Collection catches={catches} />}
          {tab === 'stats' && <Stats catches={catches} />}
          {tab === 'settings' && (
            <div className="grid max-w-2xl gap-10">
              <div data-tour="settings-name">
                <PilotNameForm />
              </div>
              <div data-tour="settings-home">
                <HomeSettings homeChangeAt={zones?.homeChangeAt ?? null} />
              </div>
              <div data-tour="settings-alerts">
                <AlertPreferences />
              </div>
              <TutorialSettings />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Overview({
  catches,
  zonesActive,
  zonesAllowed,
  verifiedCatches,
  goTo,
}: {
  catches: LocalCatch[];
  zonesActive: number | null;
  zonesAllowed: number | null;
  verifiedCatches: number | null;
  goTo: (t: Tab) => void;
}) {
  const stats = useMemo(() => {
    const escapes = escapeCount();
    return {
      airframes: new Set(catches.map((c) => c.hex)).size,
      streak: currentStreak(catches),
      longest: longestStreak(catches),
      rate: catches.length + escapes > 0 ? Math.round((catches.length / (catches.length + escapes)) * 100) : null,
      attempts: catches.length + escapes,
    };
  }, [catches]);
  const earned = BADGES.filter((b) => b.earned(catches)).length;
  const sets = useProgress().data?.sets;

  if (catches.length === 0) {
    return (
      <div className="border-l-2 border-coral pl-4">
        <p className="font-medium">No catches yet.</p>
        <p className="mt-1 max-w-lg text-ink-muted">
          Catch a plane flying inside one of your active zones and it starts your collection, your XP and your badges.
        </p>
        <Link to="/radar" className={buttonClass('primary', 'md', 'mt-3 inline-flex')}>
          <Radar size={18} strokeWidth={2} aria-hidden /> Find a plane to catch
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-12">
      <dl data-tour="profile-figures" className="flex flex-wrap gap-x-12 gap-y-5">
        <Figure value={stats.airframes} label={stats.airframes === 1 ? 'plane caught' : 'planes caught'} note="different airframes" />
        <Figure value={catches.length} label={catches.length === 1 ? 'successful catch' : 'successful catches'} note={stats.attempts > catches.length ? `of ${stats.attempts} tries` : undefined} />
        {stats.rate != null && <Figure value={`${stats.rate}%`} label="lock success" />}
        <Figure value={stats.streak} label="day streak" note={`best ${stats.longest}`} />
        {verifiedCatches != null && <Figure value={verifiedCatches} label="on the leaderboard" note="verified by the server" />}
      </dl>

      <div className="grid gap-x-12 gap-y-8 border-t border-cloud-200 pt-8 md:grid-cols-3">
        <Shortcut title="Detection zones" to="/map?zones=1">
          {zonesAllowed != null && (
            <StateTag state={zonesActive ? 'active' : 'inactive'}>
              {zonesActive} of {zonesAllowed} active
            </StateTag>
          )}
        </Shortcut>
        <Shortcut title="Badges" onClick={() => goTo('badges')}>
          <span className="text-ink-muted">
            {earned} of {BADGES.length} earned
          </span>
        </Shortcut>
        <Shortcut title="Collection" onClick={() => goTo('collection')}>
          <span className="text-ink-muted">
            {plural(new Set(catches.map((c) => c.typeCode).filter(Boolean)).size, 'type')} found
            {sets && `, ${sets.filter((s) => s.complete).length} of ${sets.length} sets complete`}
          </span>
        </Shortcut>
      </div>

      <section>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-2xl">Recent catches</h2>
          <button type="button" onClick={() => goTo('stats')} className="text-ink-muted underline decoration-cloud-300 underline-offset-4 hover:text-ink">
            Full logbook
          </button>
        </div>
        <div className="mt-3">
          <Logbook catches={catches} limit={5} />
        </div>
      </section>
    </div>
  );
}

/** Two ways to look at what you've caught: every aircraft type, or the sets you're working on. */
function Collection({ catches }: { catches: LocalCatch[] }) {
  const [view, setView] = useState<'types' | 'sets'>('types');
  return (
    <div>
      <Segmented
        label="Collection view"
        value={view}
        onChange={setView}
        options={[
          { value: 'types', label: 'Aircraft types' },
          { value: 'sets', label: 'Sets' },
        ]}
      />
      <div className="mt-6">{view === 'types' ? <CollectionGrid catches={catches} /> : <SetsPanel />}</div>
    </div>
  );
}

/** Bring back every page's walkthrough. */
function TutorialSettings() {
  const { resetAll, replay } = useTour();
  const [done, setDone] = useState(false);
  return (
    <section data-tour="settings-tutorials">
      <h2 className="text-2xl">Tutorials</h2>
      <p className="mt-1 text-ink-muted">Each page has a short walkthrough the first time you open it. The ? button at the top replays the one for the page you're on.</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          onClick={() => {
            resetAll();
            setDone(true);
          }}
        >
          Show all tutorials again
        </Button>
        <Button variant="ghost" onClick={replay}>
          Replay this one
        </Button>
        {done && (
          <span role="status" className="text-sm text-ink-muted">
            Done. They'll appear as you visit each page.
          </span>
        )}
      </div>
    </section>
  );
}

/** A labeled jump to another part of the app, with its current state. */
function Shortcut({ title, children, onClick, to }: { title: string; children: React.ReactNode; onClick?: () => void; to?: string }) {
  const inner = (
    <>
      <span className="block font-display text-xl font-semibold group-hover:underline group-hover:decoration-cloud-300 group-hover:underline-offset-4">{title}</span>
      <span className="mt-1 block">{children}</span>
    </>
  );
  return to ? (
    <Link to={to} className="group block">
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className="group block text-left">
      {inner}
    </button>
  );
}

function Stats({ catches }: { catches: LocalCatch[] }) {
  const series = useMemo(() => xpOverTime(catches, 30), [catches]);
  return (
    <div className="grid gap-14">
      <section>
        <h2 className="text-2xl">Progress</h2>
        <div className="mt-4 grid gap-x-12 gap-y-10 lg:grid-cols-2">
          <div>
            <h3 className="font-sans text-sm font-medium tracking-normal text-ink-muted">Total XP, last 30 days</h3>
            <XpChart data={series} />
          </div>
          <HangarMetrics catches={catches} />
        </div>
      </section>
      <section>
        <h2 className="text-2xl">Records</h2>
        <div className="mt-4">
          <RecordsPanel catches={catches} />
        </div>
      </section>
      <section>
        <h2 className="text-2xl">Logbook</h2>
        <div className="mt-3">
          <Logbook catches={catches} limit={50} />
        </div>
      </section>
    </div>
  );
}

function Logbook({ catches, limit }: { catches: LocalCatch[]; limit: number }) {
  if (catches.length === 0) return <p className="text-ink-muted">Nothing logged yet.</p>;
  return (
    <ul className="flex flex-col divide-y divide-cloud-200 border-t border-cloud-200">
      {catches.slice(0, limit).map((c) => (
        <li key={`${c.hex}-${c.caughtAt}`} className="flex items-center gap-4 py-2.5">
          <Thumb c={c} className="h-11 w-14 rounded" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">
              {c.airlineName ?? c.airlineIcao} <span className="font-normal text-ink-muted">{c.typeName}</span>
            </p>
            <p className="text-sm text-ink-faint">
              {fmtDate(c.caughtAt)}, {c.callsign}
              {c.isRemote ? ', remote' : ''}
            </p>
          </div>
          <span className="tabular font-display text-lg font-semibold">+{c.xp} XP</span>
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

const plural = (n: number, word: string) => `${n.toLocaleString()} ${n === 1 ? word : `${word}s`}`;
