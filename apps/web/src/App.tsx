import { useEffect } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router';
import { AlertBell } from './components/AlertBell.tsx';
import { HelpMenu } from './components/HelpMenu.tsx';
import { TodayMenu } from './components/TodayMenu.tsx';
import { HereMark } from './components/HereMark.tsx';
import { ProfileMenu } from './components/ProfileMenu.tsx';
import { useRareAlertToasts } from './lib/alerts.tsx';
import { useMilestones } from './lib/milestones.tsx';
import { LevelUpScreen } from './components/LevelUpScreen.tsx';
import { PLANE_PATH } from './lib/format.ts';
import { ensureRegistered } from './lib/pilot.ts';
import { useCatchSync } from './lib/catches.ts';
import { LinkPage } from './pages/LinkPage.tsx';
import { LeaderboardPage } from './pages/LeaderboardPage.tsx';
import { MapPage } from './pages/MapPage.tsx';
import { NearbyPage } from './pages/NearbyPage.tsx';
import { PracticePage } from './pages/PracticePage.tsx';
import { HangarPage } from './pages/HangarPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { RidePage } from './ride/RidePage.tsx';
import { WelcomePage } from './pages/WelcomePage.tsx';
import { hasWelcomed } from './lib/welcome.ts';

const NAV: { to: string; label: string; end?: boolean }[] = [
  { to: '/', label: 'Radar', end: true },
  { to: '/map', label: 'Map' },
  { to: '/hangar', label: 'Hangar' },
  { to: '/leaderboard', label: 'Leaderboard' },
];

/** Header text: the departure-board font, like a terminal sign. */
const SIGN = 'font-mono text-[13px] uppercase tracking-[0.05em]';


export function App() {
  const location = useLocation();
  useRareAlertToasts();
  const { levelUp, dismissLevelUp, placeZone } = useMilestones();
  useEffect(() => {
    void ensureRegistered();
  }, []);
  useCatchSync();

  // Ride Along takes over the whole screen: no header or tab bar.
  // (After all hooks: React needs the same hooks on every render.)
  if (location.pathname.startsWith('/ride/')) {
    return (
      <Routes>
        <Route path="/ride/:hex" element={<RidePage />} />
      </Routes>
    );
  }
  // The welcome is full-screen too. First visit anywhere else: see it once, then come back here.
  if (location.pathname === '/welcome') return <WelcomePage />;
  // Signing this device in with a code from another one: full-screen, and before the welcome.
  if (location.pathname === '/link') return <LinkPage />;
  if (!hasWelcomed()) return <Navigate to={`/welcome?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`} replace />;

  return (
    <div className="flex h-full flex-col">
      <header className="z-20 border-b border-cloud-200 bg-cloud">
        <div className="flex h-14 items-stretch gap-10 px-4 lg:px-8">
          {/* The wordmark is set in Departure Mono, the departure-board font. */}
          {/* Phones show just the plane, to leave room for Today, Help, Alerts and the profile. */}
          <NavLink to="/" aria-label="Tailwind" className="flex items-center gap-2 font-mono text-xl uppercase">
            <svg viewBox="0 0 24 24" className="size-6 rotate-45 fill-ink" aria-hidden>
              <path d={PLANE_PATH} />
            </svg>
            <span className="hidden sm:inline">Tailwind</span>
          </NavLink>

          {/* Desktop: tabs after the wordmark, set like a terminal sign; a jade plane points at the current page */}
          <nav aria-label="Main" className="hidden items-stretch gap-7 md:flex">
            {NAV.map(({ to, label, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex items-center gap-2 ${SIGN} transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink ${
                    isActive ? 'text-ink' : 'text-ink-muted hover:text-ink'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <HereMark on={isActive} />
                    {label}
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <TodayMenu />
            <HelpMenu />
            <div data-tour="header-alerts">
              <AlertBell />
            </div>
            <div data-tour="header-profile">
              <ProfileMenu />
            </div>
          </div>
        </div>
      </header>

      <main className="min-h-0 flex-1 pb-16 md:pb-0">
        <Routes>
          <Route path="/" element={<NearbyPage />} />
          <Route path="/map" element={<MapPage />} />
          <Route path="/hangar" element={<HangarPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
          <Route path="/practice" element={<PracticePage />} />
          {/* Old profile links land in the Hangar, keeping their section. */}
          <Route path="/profile" element={<ProfileRedirect />} />
        </Routes>
      </main>

      {/* Mobile: bottom tab bar, the same words with the jade plane over the current one */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-cloud-200 bg-cloud pb-[env(safe-area-inset-bottom)] md:hidden">
        {NAV.map(({ to, label, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex h-16 flex-col items-center justify-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.05em] ${isActive ? 'text-ink' : 'text-ink-faint'}`
            }
          >
            {({ isActive }) => (
              <>
                <HereMark on={isActive} up />
                {label}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      {levelUp && <LevelUpScreen key={levelUp.to} from={levelUp.from} to={levelUp.to} onClose={dismissLevelUp} onPlaceZone={placeZone} />}
    </div>
  );
}

/** Replays the walkthrough for the page you're on. */
function ProfileRedirect() {
  const { hash } = useLocation();
  return <Navigate to={hash === '#settings' ? '/settings' : `/hangar${hash}`} replace />;
}
