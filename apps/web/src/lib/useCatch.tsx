import type { CatchXp, NearbyAircraft } from '@tw/shared';
import { useState } from 'react';
import { RadarLock } from '../components/RadarLock.tsx';
import { caughtToday, useCatches, xpFor } from './catches.ts';
import { useEscapes } from './escapes.ts';
import { LOCK_RULES } from './radarLock.ts';

/**
 * Everything a "Catch" button needs: what it's worth, whether it's allowed, and the radar
 * lock game. Render `game` somewhere in the component; call `start()` from the button.
 */
export function useCatch(plane: NearbyAircraft) {
  const catches = useCatches();
  const caught = caughtToday(catches, plane.hex);
  const escaped = plane.hex in useEscapes();
  const reward = xpFor(catches, plane);
  const [justCaught, setJustCaught] = useState<number | null>(null);
  // Snapshot when the game opens, so the target and reward don't shift mid-game.
  const [locking, setLocking] = useState<{ plane: NearbyAircraft; reward: CatchXp } | null>(null);

  const status: 'just-caught' | 'caught' | 'escaped' | 'grounded' | 'out-of-range' | 'ready' =
    justCaught != null
      ? 'just-caught'
      : caught
        ? 'caught'
        : escaped && plane.catchable
          ? 'escaped'
        : !plane.catchable
          ? plane.onGround
            ? 'grounded'
            : 'out-of-range'
          : 'ready';

  const game = locking ? (
    <RadarLock
      plane={locking.plane}
      reward={locking.reward}
      onClose={() => setLocking(null)}
      onCaught={(xp) => {
        setJustCaught(xp);
        setTimeout(() => setJustCaught(null), 2500);
      }}
    />
  ) : null;

  return {
    status,
    reward,
    justCaught,
    locks: LOCK_RULES[plane.tier].locks,
    start: () => setLocking({ plane, reward }),
    game,
  };
}

export const statusLabel = {
  caught: 'Caught today',
  escaped: 'Got away',
  grounded: 'On the ground',
  'out-of-range': 'Out of range',
} as const;
