import { airportBoost, type NearbyAircraft } from '@tw/shared';
import { useState } from 'react';
import { useGrounded } from './api.ts';
import { useAirport } from './airport.ts';
import { useOpenCatch } from './catchHost.tsx';
import { caughtToday, useCatches, xpFor } from './catches.ts';
import { useEscapes } from './escapes.ts';
import { LOCK_RULES } from './radarLock.ts';
import { waitText } from './zones.ts';

/**
 * Everything a "Catch" button needs: what it's worth, whether it's allowed, and the radar
 * lock game. Call `start()` from the button; the game opens at the top of the app (`CatchHost`).
 */
export function useCatch(plane: NearbyAircraft) {
  const catches = useCatches();
  const caught = caughtToday(catches, plane.hex);
  const escaped = plane.hex in useEscapes();
  // A friend's Ground stop (Airlines record perk) on this airline: no catching it for now.
  const stop = useGrounded().data?.items.find((g) => g.airline === plane.airlineIcao && new Date(g.until).getTime() > Date.now()) ?? null;
  // Your airport boosts the catches that fit it (the server applies the same boost).
  const airport = useAirport().data;
  const reward = xpFor(catches, plane, airport ? airportBoost(airport.builds, airport.parked, plane).pct : 0);
  const [justCaught, setJustCaught] = useState<number | null>(null);
  const openCatch = useOpenCatch();

  const status: 'just-caught' | 'caught' | 'stopped' | 'escaped' | 'grounded' | 'settling' | 'out-of-range' | 'ready' =
    justCaught != null
      ? 'just-caught'
      : caught
        ? 'caught'
        : stop && plane.catchable
          ? 'stopped'
        : escaped && plane.catchable
          ? 'escaped'
        : !plane.catchable
          ? plane.onGround
            ? 'grounded'
            : plane.zoneStartsAt
              ? 'settling'
              : 'out-of-range'
          : 'ready';

  // How long until the zone it's in can catch it: new and moved zones settle for 5 minutes, and take
  // root for rarer planes (rare 1 h, epic 3 h, legendary 12 h).
  const startsIn = plane.zoneStartsAt ? waitText(new Date(plane.zoneStartsAt).getTime() - Date.now()) : '';
  const label = status === 'settling' ? `Zone ready in ${startsIn}` : status in statusLabel ? statusLabel[status as keyof typeof statusLabel] : '';

  return {
    status,
    label,
    startsIn,
    reward,
    justCaught,
    /** The ground stop on this airline, when status is 'stopped'. */
    stop,
    locks: LOCK_RULES[plane.tier].locks,
    // The plane and reward are snapshotted here, so they don't shift mid-game.
    start: () =>
      openCatch({
        plane,
        reward,
        onCaught: (xp) => {
          setJustCaught(xp);
          setTimeout(() => setJustCaught(null), 2500);
        },
      }),
  };
}

export const statusLabel = {
  caught: 'Caught today',
  stopped: 'Ground stop',
  escaped: 'Got away',
  grounded: 'On the ground',
  'out-of-range': 'Outside your zones',
  settling: 'Zone starting soon',
} as const;
