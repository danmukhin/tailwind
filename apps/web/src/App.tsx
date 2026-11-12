import { Map as MapIcon, Radar, Trophy, Warehouse, type LucideIcon } from 'lucide-react';
import { useEffect } from 'react';
import { NavLink, Route, Routes, useLocation } from 'react-router';
import { AlertBell } from './components/AlertBell.tsx';
import { useRareAlertToasts } from './lib/alerts.tsx';
import { usePilot } from './lib/catches.ts';
import { PLANE_PATH } from './lib/format.ts';
import { ensureRegistered } from './lib/pilot.ts';
import { HangarPage } from './pages/HangarPage.tsx';
import { LeaderboardPage } from './pages/LeaderboardPage.tsx';
import { MapPage } from './pages/MapPage.tsx';
import { NearbyPage } from './pages/NearbyPage.tsx';

const NAV: { to: string; label: string; icon: LucideIcon; end?: boolean }[] = [
  { to: '/', label: 'Scope', icon: Radar, end: true },
  { to: '/map', label: 'Map', icon: MapIcon },
  { to: '/hangar', label: 'Hangar', icon: Warehouse },
  { to: '/leaderboard', label: 'Leaderboard', icon: Trophy },
];

export function App() {
  const pilot = usePilot();
  const location = useLocation();
  useRareAlertToasts();

  useEffect(() => {
    void ensureRegistered();
  }, []);

  return (
    <div className="flex h-full flex-col">
      <header className="z-20 bg-white">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 px-4 py-2.5 lg:px-6">
          <NavLink to="/" className="flex items-center gap-2 justify-self-start font-display text-lg font-semibold">
            <span className="flex size-8 items-center justify-center rounded-lg bg-coral shadow-lip-coral">
              <svg viewBox="0 0 24 24" className="size-[18px] rotate-45 fill-ink" aria-hidden>
                <path d={PLANE_PATH} />
              </svg>
            </span>
            Tailwind
          </NavLink>

          {/* Desktop: centered tab switcher */}
          <nav aria-label="Main" className="hidden gap-1 rounded-xl bg-cloud-100 p-1 md:inline-flex">
            {NAV.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `inline-flex h-9 items-center gap-2 rounded-lg px-3.5 font-display text-sm font-semibold transition-colors duration-100 ${
                    isActive ? 'bg-white text-ink shadow-lip-white' : 'text-ink-muted hover:text-ink'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon size={17} strokeWidth={2.25} className={isActive ? 'text-coral-dark' : ''} aria-hidden />
                    {label}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
          <span className="md:hidden" />

          <div className="flex items-center gap-2 justify-self-end sm:gap-3">
          <AlertBell />
          <NavLink to="/hangar" className="flex items-center gap-3" title={`${pilot.xp.toLocaleString()} XP`}>
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium leading-tight">{pilot.rank.title}</p>
              <p className="tabular text-xs leading-tight text-ink-faint">
                {pilot.next ? `${pilot.xpToNext.toLocaleString()} XP to ${pilot.next.title}` : 'Top rank'}
              </p>
            </div>
            <ProgressRing value={pilot.progress} level={pilot.level} />
          </NavLink>
          </div>
        </div>
      </header>

      <main className="min-h-0 flex-1 pb-16 md:pb-0">
        {/* Keyed by path so each page plays a short fade-and-rise when you switch tabs. */}
        <div key={location.pathname} className="h-full animate-page">
        <Routes>
          <Route path="/" element={<NearbyPage />} />
          <Route path="/map" element={<MapPage />} />
          <Route path="/hangar" element={<HangarPage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
        </Routes>
        </div>
      </main>

      {/* Mobile: bottom tab bar */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex h-16 flex-col items-center justify-center gap-1 text-xs font-semibold ${isActive ? 'text-ink' : 'text-ink-faint'}`
            }
          >
            {({ isActive }) => (
              <>
                <span className={`flex h-7 w-12 items-center justify-center rounded-lg ${isActive ? 'bg-coral-soft' : ''}`}>
                  <Icon size={20} strokeWidth={2.25} className={isActive ? 'text-coral-dark' : ''} aria-hidden />
                </span>
                {label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

/** Circular XP progress to the next rank, with the level number inside. */
function ProgressRing({ value, level }: { value: number; level: number }) {
  const r = 15;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative flex size-10 items-center justify-center" aria-label={`Level ${level}, ${Math.round(value * 100)}% to next rank`}>
      <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90">
        <circle cx="18" cy="18" r={r} fill="none" stroke="#E8EDFA" strokeWidth="3.5" />
        <circle
          cx="18"
          cy="18"
          r={r}
          fill="none"
          stroke="#FF8E72"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={`${c * value} ${c}`}
          style={{ transition: 'stroke-dasharray 0.9s cubic-bezier(0.2, 0.8, 0.2, 1)' }}
        />
      </svg>
      <span className="tabular font-display text-sm font-semibold">{level}</span>
    </span>
  );
}
