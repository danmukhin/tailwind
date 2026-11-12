import { useEffect } from 'react';
import { NavLink, Route, Routes } from 'react-router';
import { usePilot } from './lib/catches.ts';
import { PLANE_PATH } from './lib/format.ts';
import { ensureRegistered } from './lib/pilot.ts';
import { HangarPage } from './pages/HangarPage.tsx';
import { LeaderboardPage } from './pages/LeaderboardPage.tsx';
import { MapPage } from './pages/MapPage.tsx';
import { NearbyPage } from './pages/NearbyPage.tsx';

export function App() {
  const pilot = usePilot();

  useEffect(() => {
    void ensureRegistered();
  }, []);

  const tab = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
      isActive ? 'bg-cloud-100 text-ink' : 'text-ink-muted hover:text-ink'
    }`;

  return (
    <div className="flex h-full flex-col">
      <header className="z-20 bg-white">
        <div className="flex items-center gap-4 px-4 py-2.5 lg:gap-8 lg:px-6">
          <NavLink to="/" className="flex items-center gap-2 font-display text-lg font-semibold">
            <svg viewBox="0 0 24 24" className="size-5 rotate-45 fill-coral" aria-hidden>
              <path d={PLANE_PATH} />
            </svg>
            Tailwind
          </NavLink>
          <nav className="flex gap-1 overflow-x-auto">
            <NavLink to="/" end className={tab}>
              Scope
            </NavLink>
            <NavLink to="/map" className={tab}>
              Map
            </NavLink>
            <NavLink to="/hangar" className={tab}>
              Hangar
            </NavLink>
            <NavLink to="/leaderboard" className={tab}>
              Leaderboard
            </NavLink>
          </nav>

          <NavLink to="/hangar" className="ml-auto hidden items-center gap-3 md:flex" title={`${pilot.xp.toLocaleString()} XP`}>
            <div className="text-right">
              <p className="text-sm font-medium leading-tight">{pilot.rank.title}</p>
              <p className="tabular text-xs leading-tight text-ink-faint">
                {pilot.next ? `${pilot.xpToNext.toLocaleString()} XP to ${pilot.next.title}` : 'Top rank'}
              </p>
            </div>
            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-cloud-100">
              <div className="h-full rounded-full bg-coral" style={{ width: `${Math.round(pilot.progress * 100)}%` }} />
            </div>
          </NavLink>
        </div>
      </header>

      <main className="min-h-0 flex-1">
        <Routes>
          <Route path="/" element={<NearbyPage />} />
          <Route path="/map" element={<MapPage />} />
          <Route path="/hangar" element={<HangarPage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
        </Routes>
      </main>
    </div>
  );
}
