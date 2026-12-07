import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { TourOverlay } from '../components/TourOverlay.tsx';
import { TOUR_LABEL, type TourId, type TourStep } from './tours.ts';

/**
 * First-visit walkthroughs, one per page (or profile tab). A page registers its tour with
 * `usePageTour`; the first time it's seen, the tour starts by itself once its first element is on
 * screen. Finishing or skipping is remembered in this browser, so it never starts by itself again.
 * The header's help button (and Settings) can replay it.
 */

// v2: the tours were cut to three steps each (2026-12-07), so everyone sees the new ones once.
const KEY = 'tailwind.tours.v2';
type TourStatus = 'done' | 'skipped';

/** Which tours you've finished or skipped in this browser. */
export function readStatus(): Partial<Record<TourId, TourStatus>> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Record<TourId, TourStatus>>;
  } catch {
    return {};
  }
}

function writeStatus(id: TourId, status: TourStatus) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readStatus(), [id]: status }));
  } catch {
    /* storage blocked: the tour may show again next visit */
  }
}

interface PageTour {
  id: TourId;
  steps: TourStep[];
}

interface TourContextValue {
  register: (tour: PageTour | null) => void;
  /** The tour for the page you're on, if it has one. */
  current: PageTour | null;
  replay: () => void;
  resetAll: () => void;
}

const TourContext = createContext<TourContextValue | null>(null);

const present = (target: string) => {
  const el = document.querySelector(`[data-tour="${target}"]`);
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};

export function TourProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<PageTour | null>(null);
  const [active, setActive] = useState<PageTour | null>(null);
  const currentRef = useRef(current);
  currentRef.current = current;

  const register = useCallback((tour: PageTour | null) => setCurrent(tour), []);

  // A new page tour: start it by itself the first time, once its first element has rendered.
  useEffect(() => {
    setActive(null);
    if (!current || readStatus()[current.id]) return;
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (currentRef.current?.id !== current.id) return clearInterval(timer);
      // Wait for the page's data (the first element), then go; give up quietly after ~10 s.
      if (present(current.steps[0]!.target) || (tries > 8 && current.steps.some((s) => present(s.target)))) {
        clearInterval(timer);
        setActive(current);
      } else if (tries > 33) clearInterval(timer);
    }, 300);
    return () => clearInterval(timer);
  }, [current]);

  const close = useCallback((how: TourStatus) => {
    setActive((t) => {
      if (t) writeStatus(t.id, how);
      return null;
    });
  }, []);

  const replay = useCallback(() => {
    if (currentRef.current) setActive({ ...currentRef.current });
  }, []);

  const resetAll = useCallback(() => {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* nothing to reset */
    }
  }, []);

  return (
    <TourContext.Provider value={{ register, current, replay, resetAll }}>
      {children}
      {active && <TourOverlay key={active.id} steps={active.steps} label={TOUR_LABEL[active.id]} onClose={close} />}
    </TourContext.Provider>
  );
}

export function useTour() {
  const ctx = useContext(TourContext);
  if (!ctx) throw new Error('useTour must be used inside TourProvider');
  return ctx;
}

/** Give the page you're on a walkthrough. `steps` must be a stable (module-level) array. */
export function usePageTour(id: TourId, steps: TourStep[], enabled = true) {
  const { register } = useTour();
  useEffect(() => {
    if (!enabled) return;
    register({ id, steps });
    return () => register(null);
  }, [id, steps, enabled, register]);
}
