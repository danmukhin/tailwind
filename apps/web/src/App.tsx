import { useEffect } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router';
import { AlertBell } from './components/AlertBell.tsx';
import { ChatButton } from './components/ChatButton.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { PageMenu, PAGES } from './components/PageMenu.tsx';
import { HereMark } from './components/HereMark.tsx';
import { OutageBanner } from './components/OutageBanner.tsx';
import { ProfileMenu } from './components/ProfileMenu.tsx';
import { PerksLeft } from './components/PerksLeft.tsx';
import { useCalloutToasts, useRareAlertToasts } from './lib/alerts.tsx';
import { usePerkNewsToasts } from './lib/perkNews.tsx';
import { useMilestones } from './lib/milestones.tsx';
import { LevelUpScreen } from './components/LevelUpScreen.tsx';
import { PLANE_PATH } from './lib/format.ts';
import { ensureRegistered } from './lib/pilot.ts';
import { useCatchSync } from './lib/catches.ts';
import { LinkPage } from './pages/LinkPage.tsx';
import { AirportPage } from './pages/AirportPage.tsx';
import { LeaderboardPage } from './pages/LeaderboardPage.tsx';
import { MapPage } from './pages/MapPage.tsx';
import { NearbyPage } from './pages/NearbyPage.tsx';
import { PracticePage } from './pages/PracticePage.tsx';
import { HangarPage } from './pages/HangarPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { RanksPage } from './pages/RanksPage.tsx';
import { RidePage } from './ride/RidePage.tsx';
import { WelcomePage } from './pages/WelcomePage.tsx';
import { hasWelcomed } from './lib/welcome.ts';

/** Header text: the departure-board font, like a terminal sign. */
const SIGN = 'font-mono text-[13px] uppercase tracking-[0.05em]';


export function App() {
  const location = useLocation();
  useRareAlertToasts();
  useCalloutToasts();
  usePerkNewsToasts();
  const { levelUp, dismissLevelUp, placeZone } = useMilestones();
  useEffect(() => {
    void ensureRegistered();
  }, []);
  useCatchSync();

  // Ride Along takes over the whole screen: no header.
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
      <header className="z-20 border-b border-cloud-200 bg-cloud pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-stretch gap-10 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] lg:px-8">
          {/* The wordmark is set in Departure Mono, the departure-board font. */}
          <NavLink to="/" aria-label="Tailwind" className="hidden items-center gap-2 font-mono text-xl uppercase md:flex">
            <svg viewBox="0 0 24 24" className="size-6 rotate-45 fill-ink" aria-hidden>
              <path d={PLANE_PATH} />
            </svg>
            Tailwind
          </NavLink>
          {/* Phones: the plane is the menu. Tap it, it turns, and the pages drop down. */}
          <div className="flex md:hidden">
            <PageMenu />
          </div>

          {/* Desktop: tabs after the wordmark, set like a terminal sign; a jade plane points at the current page */}
          <nav aria-label="Main" className="hidden items-stretch gap-7 md:flex">
            {PAGES.map(({ to, label, end }) => (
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

          {/* Alerts, chat and your badge (simplified 2026-12-13; chat added the same day): Today and
              Help are in your badge's menu. */}
          <div className="ml-auto flex items-center gap-1 sm:gap-3">
            {/* Perks left today, for record holders (2026-12-16). */}
            <PerksLeft />
            <div data-tour="header-alerts">
              <AlertBell />
            </div>
            <ChatButton />
            <div data-tour="header-profile">
              <ProfileMenu />
            </div>
          </div>
        </div>
      </header>
      <OutageBanner />

      <main className="min-h-0 flex-1">
        <ErrorBoundary resetKey={location.pathname}>
        <Routes>
          <Route path="/" element={<NearbyPage />} />
          <Route path="/map" element={<MapPage />} />
          <Route path="/hangar" element={<HangarPage />} />
          <Route path="/airport" element={<AirportPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/ranks" element={<RanksPage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
          <Route path="/practice" element={<PracticePage />} />
          {/* Old profile links land in the Hangar, keeping their section. */}
          <Route path="/profile" element={<ProfileRedirect />} />
        </Routes>
        </ErrorBoundary>
      </main>

      {levelUp && <LevelUpScreen key={levelUp.to} from={levelUp.from} to={levelUp.to} onClose={dismissLevelUp} onPlaceZone={placeZone} />}
    </div>
  );
}

/** Replays the walkthrough for the page you're on. */
function ProfileRedirect() {
  const { hash } = useLocation();
  return <Navigate to={hash === '#settings' ? '/settings' : `/hangar${hash}`} replace />;
}
