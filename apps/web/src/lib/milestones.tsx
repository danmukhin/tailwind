import { REACH_BY_LEVEL_KM, ZONE_SETTLE_MS, ZONES_BY_LEVEL } from '@tw/shared';
import { Crosshair } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useToast } from '../components/Toaster.tsx';
import { usePilot } from './catches.ts';
import { useZones } from './zones.ts';

const LEVEL_KEY = 'tailwind.lastLevel.v1';
const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

/** "a, b and c" */
export const listText = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

/** What reaching a level adds, from the real unlock tables. */
export function unlocksAt(level: number): string[] {
  const i = level - 1;
  if (i <= 0) return [];
  const out: string[] = [];
  if (ZONES_BY_LEVEL[i]! > ZONES_BY_LEVEL[i - 1]!) out.push(`a ${ordinal(ZONES_BY_LEVEL[i]!)} detection zone`);
  if (REACH_BY_LEVEL_KM[i]! > REACH_BY_LEVEL_KM[i - 1]!) out.push(`zones up to ${REACH_BY_LEVEL_KM[i]} km from home`);
  return out;
}

export interface LevelUp {
  from: number;
  to: number;
}

/**
 * Mount once (in App). Catches level-ups (shown by App as the level-up screen, once any catch
 * screen has closed), and tells you when a zone you placed or moved has finished settling.
 */
export function useMilestones(): { levelUp: LevelUp | null; dismissLevelUp: () => void; placeZone: () => void } {
  const { level, verified } = usePilot();
  const zones = useZones().data?.zones;
  const { show } = useToast();
  const navigate = useNavigate();
  const [pending, setPending] = useState<LevelUp | null>(null);
  const [levelUp, setLevelUp] = useState<LevelUp | null>(null);

  // Level up (only once the server's XP is known, so the first load doesn't count as one).
  useEffect(() => {
    if (!verified) return;
    let last = 0;
    try {
      last = Number(localStorage.getItem(LEVEL_KEY) ?? 0);
      localStorage.setItem(LEVEL_KEY, String(level));
    } catch {
      return;
    }
    if (!last || level <= last) return;
    setPending((p) => ({ from: p?.from ?? last, to: level }));
  }, [level, verified]);

  // Dev only: /?levelup=2-3 shows the level-up screen from level 2 to 3, to try it out.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const m = /^(\d+)-(\d+)$/.exec(new URLSearchParams(window.location.search).get('levelup') ?? '');
    if (m) setPending({ from: Number(m[1]), to: Number(m[2]) });
  }, []);

  // Wait until no other screen (like the catch you just made) is open, then show it.
  useEffect(() => {
    if (!pending) return;
    const t = window.setInterval(() => {
      if (document.querySelector('[aria-modal]')) return;
      setLevelUp(pending);
      setPending(null);
    }, 400);
    return () => clearInterval(t);
  }, [pending]);

  const dismissLevelUp = () => setLevelUp(null);
  const placeZone = () => {
    setLevelUp(null);
    navigate('/map?zones=1');
  };

  // A settling zone becomes active.
  const timers = useRef(new Map<string, number>());
  useEffect(() => {
    const now = Date.now();
    const keep = new Set<string>();
    (zones ?? []).forEach((z, i) => {
      const at = new Date(z.activeAt).getTime();
      const key = `${z.id}:${z.activeAt}`;
      if (at <= now || at - now > ZONE_SETTLE_MS + 60_000 || !z.inCoverage) return;
      keep.add(key);
      if (timers.current.has(key)) return;
      timers.current.set(
        key,
        window.setTimeout(() => {
          show({
            id: `zone-active-${key}`,
            icon: Crosshair,
            accent: '#0F7A68',
            title: `Zone ${i + 1} is active`,
            body: 'Planes inside it can be caught now.',
            action: { label: 'Show on map', onClick: () => navigate('/map?zones=1') },
          });
          timers.current.delete(key);
        }, at - now + 500),
      );
    });
    for (const [key, t] of timers.current) {
      if (!keep.has(key)) {
        clearTimeout(t);
        timers.current.delete(key);
      }
    }
  }, [zones, show, navigate]);

  return { levelUp, dismissLevelUp, placeZone };
}
