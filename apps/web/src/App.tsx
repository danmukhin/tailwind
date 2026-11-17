import { Binoculars, CircleHelp, FileText, Gamepad2, House, Map as MapIcon, type LucideIcon } from 'lucide-react';
import { useEffect } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router';
import { AlertBell } from './components/AlertBell.tsx';
import { ProfileMenu } from './components/ProfileMenu.tsx';
import { useRareAlertToasts } from './lib/alerts.tsx';
import { useEventToasts } from './lib/goals.tsx';
import { useMilestoneToasts } from './lib/milestones.tsx';
import { useSpotterToasts } from './lib/spotter.tsx';
import { useTour } from './lib/tour.tsx';
import { PLANE_PATH } from './lib/format.ts';
import { ensureRegistered } from './lib/pilot.ts';
import { LeaderboardPage } from './pages/LeaderboardPage.tsx';
import { MapPage } from './pages/MapPage.tsx';
import { NearbyPage } from './pages/NearbyPage.tsx';
import { PracticePage } from './pages/PracticePage.tsx';
import { HangarPage } from './pages/HangarPage.tsx';
import { DisplayPage } from './pages/DisplayPage.tsx';
import { SkyPage } from './pages/SkyPage.tsx';
import { SkyReportPage } from './pages/SkyReportPage.tsx';
import { SpotterPage } from './pages/SpotterPage.tsx';
import { RidePage } from './ride/RidePage.tsx';

/** The game lives under Play: these pages share its tab row and keep "Play" highlighted. */
const PLAY: { to: string; label: string }[] = [
  { to: '/radar', label: 'Radar' },
  { to: '/hangar', label: 'Hangar' },
  { to: '/leaderboard', label: 'Leaderboard' },
  { to: '/practice', label: 'Practice' },
];
const inPlay = (path: string) => PLAY.some((p) => path === p.to || path.startsWith(`${p.to}/`));

const NAV: { to: string; label: string; icon: LucideIcon; end?: boolean; tour?: string; active?: (path: string) => boolean }[] = [
  { to: '/', label: 'Sky', icon: House, end: true },
  { to: '/sky/report', label: 'Report', icon: FileText },
  { to: '/map', label: 'Map', icon: MapIcon },
  { to: '/spotter', label: 'Spotter', icon: Binoculars },
  { to: '/radar', label: 'Play', icon: Gamepad2, tour: 'nav-play', active: inPlay },
];

export function App() {
  const location = useLocation();
  useRareAlertToasts();
  useMilestoneToasts();
  useEventToasts();
  useSpotterToasts();
  useEffect(() => {
    void ensureRegistered();
  }, []);

  // Ride Along takes over the whole screen: no header or tab bar.
  // (After all hooks: React needs the same hooks on every render.)
  if (location.pathname.startsWith('/ride/')) {
    return (
      <Routes>
        <Route path="/ride/:hex" element={<RidePage />} />
      </Routes>
    );
  }
  // Display mode is a full-screen ambient screen: no header or tab bar either.
  if (location.pathname === '/display') return <DisplayPage />;

  return (
    <div className="flex h-full flex-col print:block print:h-auto">
      <header className="z-20 border-b border-cloud-200 bg-cloud print:hidden">
        <div className="flex h-14 items-stretch gap-10 px-4 lg:px-8">
          <NavLink to="/" className="flex items-center gap-2 font-display text-xl font-semibold tracking-tight">
            <svg viewBox="0 0 24 24" className="size-5 rotate-45 fill-ink" aria-hidden>
              <path d={PLANE_PATH} />
            </svg>
            Tailwind
          </NavLink>

          {/* Desktop: tabs after the wordmark; the current page is underlined */}
          <nav aria-label="Main" className="hidden items-stretch gap-7 md:flex">
            {NAV.map(({ to, label, end, tour, active }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                data-tour={tour}
                className={({ isActive }) =>
                  `-mb-px flex items-center border-b-2 text-[15px] font-medium transition-colors duration-100 ${
                    (active ? active(location.pathname) : isActive) ? 'border-ink text-ink' : 'border-transparent text-ink-muted hover:text-ink'
                  }`
                }
              >
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <HelpButton />
            <div data-tour="header-alerts">
              <AlertBell />
            </div>
            <div data-tour="header-profile">
              <ProfileMenu />
            </div>
          </div>
        </div>
      </header>

      {inPlay(location.pathname) && <PlayTabs />}

      <main className="min-h-0 flex-1 pb-16 md:pb-0 print:pb-0">
        <Routes>
          <Route path="/" element={<SkyPage />} />
          {/* Sky used to live at /sky before it became the front page. */}
          <Route path="/sky" element={<Navigate to="/" replace />} />
          <Route path="/sky/report" element={<SkyReportPage />} />
          <Route path="/radar" element={<NearbyPage />} />
          <Route path="/map" element={<MapPage />} />
          <Route path="/spotter" element={<SpotterPage />} />
          <Route path="/hangar" element={<HangarPage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
          <Route path="/practice" element={<PracticePage />} />
          {/* Old profile links land in the Hangar, keeping their section. */}
          <Route path="/profile" element={<ProfileRedirect />} />
        </Routes>
      </main>

      {/* Mobile: bottom tab bar */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 print:hidden grid grid-cols-5 border-t border-cloud-200 bg-cloud pb-[env(safe-area-inset-bottom)] md:hidden">
        {NAV.map(({ to, label, icon: Icon, end, tour, active }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            data-tour={tour ? `${tour}-mobile` : undefined}
            className={({ isActive }) =>
              `-mt-px flex h-16 flex-col items-center justify-center gap-1 border-t-2 text-xs font-medium ${
                (active ? active(location.pathname) : isActive) ? 'border-ink text-ink' : 'border-transparent text-ink-faint'
              }`
            }
          >
            <Icon size={20} strokeWidth={2} aria-hidden />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

/** The game's own tab row, under the header on every Play page. Same underline style as the main tabs. */
function PlayTabs() {
  return (
    <nav aria-label="Play" className="border-b border-cloud-200 bg-cloud print:hidden">
      <div className="no-scrollbar flex h-11 items-stretch gap-6 overflow-x-auto px-4 lg:px-8">
        <span className="flex items-center text-sm font-medium text-ink-faint">Play</span>
        {PLAY.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `-mb-px flex shrink-0 items-center border-b-2 text-sm font-medium transition-colors duration-100 ${
                isActive ? 'border-ink text-ink' : 'border-transparent text-ink-muted hover:text-ink'
              }`
            }
          >
            {label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

/** Replays the walkthrough for the page you're on. */
function HelpButton() {
  const { current, replay } = useTour();
  return (
    <button
      type="button"
      data-tour="header-help"
      onClick={replay}
      disabled={!current}
      aria-label="Show this page's tutorial"
      title="Show this page's tutorial"
      className="flex size-10 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-cloud-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-dark disabled:opacity-40 disabled:hover:bg-transparent"
    >
      <CircleHelp size={20} strokeWidth={2} aria-hidden />
    </button>
  );
}

function ProfileRedirect() {
  const { hash } = useLocation();
  return <Navigate to={`/hangar${hash}`} replace />;
}
