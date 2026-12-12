import type { CatchXp, NearbyAircraft } from '@tw/shared';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { RadarLock } from '../components/RadarLock.tsx';

interface OpenCatch {
  plane: NearbyAircraft;
  reward: CatchXp;
  onCaught: (xp: number) => void;
}

const CatchHostContext = createContext<((c: OpenCatch) => void) | null>(null);

/**
 * Holds the one open catch game at the top of the app. The list row or card that started it can
 * disappear mid-game (a caught plane leaves "Catchable now", a plane drops out of the feed), and
 * the game, its catch animation and the Done button still play out to the end.
 */
export function CatchHost({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<(OpenCatch & { id: number }) | null>(null);
  return (
    <CatchHostContext.Provider value={(c) => setOpen({ ...c, id: Date.now() })}>
      {children}
      {open && (
        <RadarLock key={open.id} plane={open.plane} reward={open.reward} onClose={() => setOpen(null)} onCaught={open.onCaught} />
      )}
    </CatchHostContext.Provider>
  );
}

export function useOpenCatch() {
  const open = useContext(CatchHostContext);
  if (!open) throw new Error('useOpenCatch must be used inside CatchHost');
  return open;
}
