import type { CatchXp, NearbyAircraft } from '@tw/shared';
import { useState, type MouseEvent } from 'react';
import { caughtToday, useCatches, xpFor } from '../lib/catches.ts';
import { compass, fmtAlt, fmtKm, PLANE_PATH } from '../lib/format.ts';
import { LOCK_RULES } from '../lib/radarLock.ts';
import { PlaneDetail } from './PlaneDetail.tsx';
import { RadarLock } from './RadarLock.tsx';
import { RarityMark } from './RarityMark.tsx';

interface PlaneRowProps {
  plane: NearbyAircraft;
  /** Selected rows expand to show route, track and history. */
  selected?: boolean;
  /** Large photo on top and details always open (the map's side panel). */
  expanded?: boolean;
  onSelect?: () => void;
}

/** One plane: photo, who and what it is, where it's going, and the catch action. */
export function PlaneRow({ plane, selected = false, expanded = false, onSelect }: PlaneRowProps) {
  const catches = useCatches();
  const caught = caughtToday(catches, plane.hex);
  const reward = xpFor(catches, plane);
  const [justCaught, setJustCaught] = useState<number | null>(null);
  // Snapshot when the game opens, so the target and reward don't shift mid-game.
  const [locking, setLocking] = useState<{ plane: NearbyAircraft; reward: CatchXp } | null>(null);
  const open = expanded || selected;

  const onCaught = (xp: number) => {
    setJustCaught(xp);
    setTimeout(() => setJustCaught(null), 2500);
  };

  return (
    <article
      id={`plane-${plane.hex}`}
      className={`rounded-card bg-white transition-shadow ${selected ? 'shadow-soft ring-1 ring-cloud-300' : ''}`}
    >
      <div
        onClick={onSelect}
        className={`flex gap-3 p-2.5 ${expanded ? 'flex-col' : 'items-center'} ${onSelect ? 'cursor-pointer' : ''}`}
        aria-expanded={onSelect ? open : undefined}
      >
        <Photo plane={plane} expanded={expanded} />

        <div className={`flex min-w-0 flex-1 items-center gap-3 ${expanded ? 'px-1' : ''}`}>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h3 className="truncate font-semibold">{plane.airlineName ?? plane.callsign}</h3>
              <RarityMark tier={plane.tier} className="shrink-0" />
            </div>
            <p className="truncate text-sm text-ink-muted">
              {plane.typeCode ? plane.typeName : 'Model not broadcast'}
              {plane.route && (
                <span className="text-ink">
                  {' '}
                  {plane.route.from} → {plane.route.to}
                </span>
              )}
            </p>
            <p className="tabular mt-0.5 flex flex-wrap gap-x-3 text-xs text-ink-faint">
              <span>{plane.callsign}</span>
              <span>{fmtAlt(plane.altitudeFt, plane.onGround)}</span>
              <span>
                {fmtKm(plane.distanceKm)} {compass(plane.bearingDeg)}
              </span>
            </p>
            {plane.catchable && !caught && reward.modifiers.length > 0 && (
              <p className="mt-0.5 text-xs text-tier-legendary-ink">
                {reward.modifiers.map((m) => m.label).join(', ')}: {reward.xp} of {reward.base} XP
              </p>
            )}
          </div>

          <CatchAction
            plane={plane}
            reward={reward}
            caught={caught}
            justCaught={justCaught}
            onCatch={(e) => {
              e.stopPropagation();
              setLocking({ plane, reward });
            }}
          />
        </div>
      </div>

      {open && (
        <div className="px-2.5 pb-1">
          <PlaneDetail hex={plane.hex} />
        </div>
      )}

      {locking && (
        <RadarLock plane={locking.plane} reward={locking.reward} onClose={() => setLocking(null)} onCaught={onCaught} />
      )}
    </article>
  );
}

function Photo({ plane, expanded }: { plane: NearbyAircraft; expanded: boolean }) {
  const [failed, setFailed] = useState(false);
  const photo = !failed ? plane.photo : null;

  return (
    <div
      className={`relative shrink-0 overflow-hidden bg-cloud-100 ${
        expanded ? 'aspect-[3/2] w-full rounded-lg' : 'hidden h-14 w-20 rounded-lg sm:block'
      }`}
    >
      {photo ? (
        <img
          src={photo.url}
          alt={`${plane.airlineName ?? plane.airlineIcao} ${plane.typeName}`}
          className="size-full object-cover"
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <svg viewBox="0 0 24 24" className="absolute inset-0 m-auto size-6 rotate-45 fill-cloud-300" aria-hidden>
          <path d={PLANE_PATH} />
        </svg>
      )}
      {expanded && photo?.credit && (
        <a
          href={photo.link ?? 'https://www.planespotters.net'}
          target="_blank"
          rel="noreferrer"
          className="absolute bottom-2 left-2 rounded-md bg-white/85 px-1.5 py-0.5 text-xs text-ink-muted hover:text-ink"
        >
          Photo: {photo.credit}
        </a>
      )}
    </div>
  );
}

interface CatchActionProps {
  plane: NearbyAircraft;
  reward: CatchXp;
  caught: boolean;
  justCaught: number | null;
  onCatch: (e: MouseEvent) => void;
}

function CatchAction({ plane, reward, caught, justCaught, onCatch }: CatchActionProps) {
  const base = 'w-[5.5rem] shrink-0 text-center';

  if (justCaught != null) {
    return (
      <div className={`${base} animate-rise`}>
        <p className="font-display font-semibold text-coral-dark">+{justCaught} XP</p>
        <p className="text-xs text-ink-muted">Caught</p>
      </div>
    );
  }
  if (caught) return <p className={`${base} text-sm text-ink-faint`}>Caught today</p>;
  if (!plane.catchable) {
    return <p className={`${base} text-sm text-ink-faint`}>{plane.onGround ? 'On the ground' : 'Out of range'}</p>;
  }

  const locks = LOCK_RULES[plane.tier].locks;
  return (
    <button
      onClick={onCatch}
      className={`${base} rounded-lg bg-coral px-2 py-1.5 text-ink transition-colors hover:bg-coral-dark hover:text-white`}
    >
      <span className="block font-display font-semibold leading-tight">Catch</span>
      <span className="block text-xs leading-tight">
        {reward.xp} XP, {locks} {locks === 1 ? 'lock' : 'locks'}
      </span>
    </button>
  );
}
