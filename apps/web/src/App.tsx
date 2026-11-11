import { NavLink, Route, Routes } from 'react-router';
import { useCatches } from './lib/catches.ts';
import { PLANE_PATH } from './lib/format.ts';
import { MapPage } from './pages/MapPage.tsx';
import { NearbyPage } from './pages/NearbyPage.tsx';

export function App() {
  const catches = useCatches();
  const xp = catches.reduce((sum, c) => sum + c.xp, 0);

  const tab = ({ isActive }: { isActive: boolean }) =>
    `px-1 py-3 font-semibold ${isActive ? 'text-ink underline decoration-2 underline-offset-[14px]' : 'text-ink-2 hover:text-ink'}`;

  return (
    <div className="flex h-full flex-col">
      <header className="z-20 border-b-2 border-ink bg-paper">
        <div className="flex items-center gap-8 px-4 lg:px-6">
          <NavLink to="/" className="display flex items-center gap-1.5 py-2 text-2xl font-extrabold">
            <svg viewBox="0 0 24 24" className="size-5 rotate-90 fill-magenta" aria-hidden>
              <path d={PLANE_PATH} />
            </svg>
            Tailwind
          </NavLink>
          <nav className="flex gap-5">
            <NavLink to="/" end className={tab}>
              Scope
            </NavLink>
            <NavLink to="/map" className={tab}>
              Map
            </NavLink>
          </nav>
          <p className="tabular ml-auto text-sm">
            <span className="font-semibold">{xp.toLocaleString()} XP</span>
            <span className="hidden text-ink-2 sm:inline">, {catches.length} caught</span>
          </p>
        </div>
      </header>

      <main className="min-h-0 flex-1">
        <Routes>
          <Route path="/" element={<NearbyPage />} />
          <Route path="/map" element={<MapPage />} />
        </Routes>
      </main>
    </div>
  );
}
