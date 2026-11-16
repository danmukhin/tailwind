import { CircleHelp, House, Map as MapIcon, Radar, Trophy, Warehouse, type LucideIcon } from 'lucide-react';
import { useEffect } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router';
import { AlertBell } from './components/AlertBell.tsx';
import { ProfileMenu } from './components/ProfileMenu.tsx';
import { useRareAlertToasts } from './lib/alerts.tsx';
import { useEventToasts } from './lib/goals.tsx';
import { useMilestoneToasts } from './lib/milestones.tsx';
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
import { RidePage } from './ride/RidePage.tsx';

const NAV: { to: string; label: string; icon: LucideIcon; end?: boolean }[] = [
  { to: '/sky', label: 'Sky', icon: House },
  { to: '/', label: 'Radar', icon: Radar, end: true },
  { to: '/map', label: 'Map', icon: MapIcon },
  { to: '/hangar', label: 'Hangar', icon: Warehouse },
  { to: '/leaderboard', label: 'Leaderboard', icon: Trophy },
];

export function App() {
  const location = useLocation();
  useRareAlertToasts();
  useMilestoneToasts();
  useEventToasts();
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
            {NAV.map(({ to, label, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `-mb-px flex items-center border-b-2 text-[15px] font-medium transition-colors duration-100 ${
                    isActive ? 'border-ink text-ink' : 'border-transparent text-ink-muted hover:text-ink'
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

      <main className="min-h-0 flex-1 pb-16 md:pb-0 print:pb-0">
        <Routes>
          <Route path="/" element={<NearbyPage />} />
          <Route path="/sky" element={<SkyPage />} />
          <Route path="/sky/report" element={<SkyReportPage />} />
          <Route path="/map" element={<MapPage />} />
          <Route path="/hangar" element={<HangarPage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
          <Route path="/practice" element={<PracticePage />} />
          {/* Old profile links land in the Hangar, keeping their section. */}
          <Route path="/profile" element={<ProfileRedirect />} />
        </Routes>
      </main>

      {/* Mobile: bottom tab bar */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 print:hidden grid grid-cols-5 border-t border-cloud-200 bg-cloud pb-[env(safe-area-inset-bottom)] md:hidden">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `-mt-px flex h-16 flex-col items-center justify-center gap-1 border-t-2 text-xs font-medium ${
                isActive ? 'border-ink text-ink' : 'border-transparent text-ink-faint'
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
