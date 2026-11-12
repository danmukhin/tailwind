import { BOOSTS, levelUpBoost, REACH_BY_LEVEL_KM, RANKS, ZONE_SETTLE_MS, ZONES_BY_LEVEL } from '@tw/shared';
import { Crosshair, Trophy } from 'lucide-react';
import { useEffect, useRef } from 'react';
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
  out.push(`a ${BOOSTS[levelUpBoost(level)].name} boost`);
  return out;
}

/**
 * Mount once (in App). Announces level-ups with what they unlocked, and tells you when a zone
 * you placed or moved has finished settling and starts catching.
 */
export function useMilestoneToasts() {
  const { level, verified } = usePilot();
  const zones = useZones().data?.zones;
  const { show } = useToast();
  const navigate = useNavigate();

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
    const unlocked = Array.from({ length: level - last }, (_, k) => unlocksAt(last + k + 1)).flat();
    show({
      id: `level-${level}`,
      icon: Trophy,
      accent: '#EDA100',
      title: `Level ${level}: ${RANKS[level - 1]!.title}`,
      body: unlocked.length ? `Unlocked: ${listText(unlocked)}.` : 'Keep catching to unlock more zones.',
      action: unlocked.some((u) => u.includes('zone')) ? { label: 'Place a zone', onClick: () => navigate('/map?zones=1') } : undefined,
      durationMs: 15_000,
    });
  }, [level, verified, show, navigate]);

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
            accent: '#FF8E72',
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
}
