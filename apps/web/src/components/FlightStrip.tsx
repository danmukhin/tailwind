import type { NearbyAircraft } from '@tw/shared';
import { useState, type MouseEvent } from 'react';
import { caughtToday, useCatches } from '../lib/catches.ts';
import { compass, fmtAlt, fmtKm, PLANE_PATH, TIER_HEX } from '../lib/format.ts';
import { LOCK_RULES } from '../lib/radarLock.ts';
import { RadarLock } from './RadarLock.tsx';
import { RarityMark } from './RarityMark.tsx';

interface FlightStripProps {
  plane: NearbyAircraft;
  selected?: boolean;
  /** Large photo on top instead of a thumbnail (used in the map's detail panel). */
  expanded?: boolean;
  onSelect?: () => void;
}

/**
 * One plane as an air traffic control flight strip: rarity band, photo, typed codes,
 * and a catch block on the right.
 */
export function FlightStrip({ plane, selected = false, expanded = false, onSelect }: FlightStripProps) {
  const catches = useCatches();
  const caught = caughtToday(catches, plane.hex);
  const [justCaught, setJustCaught] = useState<number | null>(null);
  // Snapshot when the game opens, so the target doesn't shift mid-game.
  const [locking, setLocking] = useState<NearbyAircraft | null>(null);

  const onCaught = (xp: number) => {
    setJustCaught(xp);
    setTimeout(() => setJustCaught(null), 2500);
  };

  return (
    <article
      id={`plane-${plane.hex}`}
      onClick={onSelect}
      className={`flex bg-white ${onSelect ? 'cursor-pointer' : ''} ${selected ? 'outline outline-2 -outline-offset-2 outline-magenta' : ''}`}
    >
      <div className="w-1.5 shrink-0" style={{ backgroundColor: TIER_HEX[plane.tier] }} aria-hidden />

      <div className={`flex min-w-0 flex-1 ${expanded ? 'flex-col' : ''}`}>
        <Photo plane={plane} expanded={expanded} />

        <div className="flex min-w-0 flex-1">
          <div className="min-w-0 flex-1 px-3 py-2.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-mono text-[15px] font-semibold">{plane.callsign}</span>
              <RarityMark tier={plane.tier} />
            </div>
            <p className="mt-0.5 truncate">
              {plane.airlineName ?? plane.airlineIcao}
              {plane.typeCode && <span className="text-ink-2"> {plane.typeName}</span>}
            </p>
            <p className="tabular mt-1 flex flex-wrap gap-x-4 font-mono text-[13px] text-ink-2">
              {plane.route && (
                <span className="text-ink" title={`${plane.route.fromName ?? ''} to ${plane.route.toName ?? ''}`}>
                  {plane.route.from}–{plane.route.to}
                </span>
              )}
              <span>{fmtAlt(plane.altitudeFt, plane.onGround)}</span>
              <span>
                {fmtKm(plane.distanceKm)} {compass(plane.bearingDeg)}
              </span>
            </p>
          </div>

          <CatchBlock
            plane={plane}
            caught={caught}
            justCaught={justCaught}
            onCatch={(e) => {
              e.stopPropagation();
              setLocking(plane);
            }}
          />
        </div>
      </div>

      {locking && <RadarLock plane={locking} onClose={() => setLocking(null)} onCaught={onCaught} />}
    </article>
  );
}

function Photo({ plane, expanded }: { plane: NearbyAircraft; expanded: boolean }) {
  const [failed, setFailed] = useState(false);
  const photo = !failed ? plane.photo : null;
  const size = expanded ? 'aspect-[3/2] w-full' : 'hidden w-28 shrink-0 sm:block';

  return (
    <div className={`relative bg-lowland ${size}`}>
      {photo ? (
        <img
          src={photo.url}
          alt={`${plane.airlineName ?? plane.airlineIcao} ${plane.typeName}`}
          className="absolute inset-0 size-full object-cover"
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <svg viewBox="0 0 24 24" className="absolute inset-0 m-auto size-8 rotate-45 fill-aero/40" aria-hidden>
          <path d={PLANE_PATH} />
        </svg>
      )}
      {expanded && photo?.credit && (
        <a
          href={photo.link ?? 'https://www.planespotters.net'}
          target="_blank"
          rel="noreferrer"
          className="absolute bottom-0 left-0 bg-black/60 px-2 py-1 text-xs text-white hover:underline"
        >
          Photo: {photo.credit}
        </a>
      )}
    </div>
  );
}

interface CatchBlockProps {
  plane: NearbyAircraft;
  caught: boolean;
  justCaught: number | null;
  onCatch: (e: MouseEvent) => void;
}

/** The right-hand box of the strip. */
function CatchBlock({ plane, caught, justCaught, onCatch }: CatchBlockProps) {
  const box = 'flex w-24 shrink-0 flex-col items-center justify-center px-2 text-center';

  if (justCaught != null) {
    return (
      <div className={`${box} animate-stamp bg-ink text-white`}>
        <span className="font-semibold">Caught</span>
        <span className="tabular text-sm">+{justCaught} XP</span>
      </div>
    );
  }
  if (caught) {
    return (
      <div className={`${box} border-l border-aero-light text-ink-2`}>
        <span className="text-sm font-semibold">Caught today</span>
      </div>
    );
  }
  if (!plane.catchable) {
    return (
      <div className={`${box} border-l border-aero-light text-ink-2`}>
        <span className="text-sm">Out of range</span>
      </div>
    );
  }
  const locks = LOCK_RULES[plane.tier].locks;
  return (
    <button onClick={onCatch} className={`${box} bg-magenta text-white transition-colors hover:bg-magenta-dark`}>
      <span className="font-semibold">Catch</span>
      <span className="text-sm opacity-90">
        {locks} {locks === 1 ? 'lock' : 'locks'}
      </span>
    </button>
  );
}
