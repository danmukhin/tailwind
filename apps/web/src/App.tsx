import { NavLink, Route, Routes } from 'react-router';
import { useCatches } from './lib/catches.ts';
import { PLANE_PATH } from './lib/format.ts';
import { MapPage } from './pages/MapPage.tsx';
import { NearbyPage } from './pages/NearbyPage.tsx';

export function App() {
  const catches = useCatches();
  const xp = catches.reduce((sum, c) => sum + c.xp, 0);

  const tab = ({ isActive }: { isActive: boolean }) =>
    `border-b-2 px-1 py-4 font-bold transition-colors ${
      isActive ? 'border-windsock text-ink' : 'border-transparent text-haze hover:text-ink'
    }`;

  return (
    <div className="flex h-full flex-col">
      <header className="z-20 border-b border-line bg-cloud">
        <div className="mx-auto flex max-w-6xl items-center gap-8 px-4">
          <NavLink to="/" className="flex items-center gap-2 py-3">
            <svg viewBox="0 0 24 24" className="size-6 rotate-45 fill-windsock" aria-hidden>
              <path d={PLANE_PATH} />
            </svg>
            <span className="text-xl font-bold">Tailwind</span>
          </NavLink>
          <nav className="flex gap-6">
            <NavLink to="/" end className={tab}>
              Nearby
            </NavLink>
            <NavLink to="/map" className={tab}>
              Map
            </NavLink>
          </nav>
          <p className="tabular ml-auto text-sm text-haze">
            <span className="font-bold text-ink">{xp.toLocaleString()} XP</span>
            <span className="hidden sm:inline">
              {' '}
              from {catches.length} {catches.length === 1 ? 'catch' : 'catches'}
            </span>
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
