import type { CatchXp, NearbyAircraft } from '@tw/shared';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../components/Button.tsx';
import { RadarLock } from '../components/RadarLock.tsx';
import { ZonesAway } from '../components/ZonesAway.tsx';
import { useSpot } from './spot.tsx';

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
 *
 * Before the game, if your location is over an hour old, it checks where you are (2026-12-16, the
 * user picked "check at the moment you catch": phones stop following you in the background). Small
 * moves just update home. If you've moved and your zones are now out of reach, you get the move
 * instead of the game: "Bring them home".
 */
export function CatchHost({ children }: { children: ReactNode }) {
  const { needsCheck, checkHere } = useSpot();
  const [open, setOpen] = useState<(OpenCatch & { id: number }) | null>(null);
  const [checking, setChecking] = useState(false);
  const [moved, setMoved] = useState<{ km: number } | null>(null);
  const busy = useRef(false);

  const start = async (c: OpenCatch) => {
    if (busy.current) return;
    busy.current = true;
    try {
      if (await needsCheck()) {
        setChecking(true);
        const r = await checkHere();
        setChecking(false);
        if (r && r.zonesAway > 0) {
          setMoved({ km: r.movedKm });
          return;
        }
      }
      setOpen({ ...c, id: Date.now() });
    } finally {
      busy.current = false;
    }
  };

  return (
    <CatchHostContext.Provider value={(c) => void start(c)}>
      {children}
      {open && (
        <RadarLock key={open.id} plane={open.plane} reward={open.reward} onClose={() => setOpen(null)} onCaught={open.onCaught} />
      )}
      {checking && (
        <Sheet label="Checking where you are">
          <p className="font-display text-2xl font-semibold leading-tight">Checking where you are…</p>
          <p className="mt-1 text-sm text-ink-muted">It&rsquo;s been a while, so the catch counts from where you are now.</p>
        </Sheet>
      )}
      {moved && (
        <Sheet label="You've moved" onClose={() => setMoved(null)}>
          <p className="font-display text-2xl font-semibold leading-tight">You&rsquo;ve moved</p>
          <p className="mt-1 text-sm text-ink-muted">
            You&rsquo;re about {moved.km < 10 ? Math.round(moved.km) : Math.round(moved.km / 10) * 10} km from where Tailwind last had you, so
            your home is here now and this plane is out of reach.
          </p>
          <ZonesAway className="mt-4" />
          <Button variant="secondary" size="sm" className="mt-3" onClick={() => setMoved(null)}>
            Close
          </Button>
        </Sheet>
      )}
    </CatchHostContext.Provider>
  );
}

/** A small sheet over the page, the catch game's size on phones. Escape or the backdrop closes it. */
function Sheet({ label, onClose, children }: { label: string; onClose?: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal aria-label={label}>
      <div className="absolute inset-0 bg-ink/60 backdrop-blur-sm dark:bg-black/70" onClick={onClose} />
      <div className="relative w-full max-w-md border-t-2 border-ink bg-paper px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 sm:rounded-lg sm:border-2" aria-live="polite">
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function useOpenCatch() {
  const open = useContext(CatchHostContext);
  if (!open) throw new Error('useOpenCatch must be used inside CatchHost');
  return open;
}
