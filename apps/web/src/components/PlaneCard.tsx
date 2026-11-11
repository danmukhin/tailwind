import type { NearbyAircraft } from '@tw/shared';
import { useState } from 'react';
import { catchPlane, caughtToday, useCatches } from '../lib/catches.ts';
import { PLANE_PATH, TIER_HEX, whereIsIt } from '../lib/format.ts';
import { useSpot } from '../lib/spot.tsx';
import { RarityBadge } from './RarityBadge.tsx';

interface PlaneCardProps {
  plane: NearbyAircraft;
  highlighted?: boolean;
}

/**
 * Photo-first card, like a trading card: what the plane is, where it's going,
 * where it is, and one clear action.
 */
export function PlaneCard({ plane, highlighted = false }: PlaneCardProps) {
  const { spot } = useSpot();
  const catches = useCatches();
  const [justCaught, setJustCaught] = useState(false);
  const caught = caughtToday(catches, plane.hex);

  const onCatch = () => {
    if (catchPlane(plane, spot.isRemote)) {
      setJustCaught(true);
      setTimeout(() => setJustCaught(false), 1800);
    }
  };

  return (
    <article
      id={`plane-${plane.hex}`}
      className={`flex flex-col overflow-hidden rounded-2xl bg-cloud shadow-card transition-shadow ${
        highlighted ? 'shadow-lift ring-2 ring-windsock' : ''
      }`}
    >
      <Photo plane={plane} />

      <div className="flex flex-1 flex-col p-4">
        <p className="text-sm text-haze">{plane.airlineName ?? plane.airlineIcao}</p>
        <h3 className="text-lg font-bold leading-snug">
          {plane.typeCode ? plane.typeName : <span className="text-haze">Model not broadcast</span>}
        </h3>

        {plane.route && (
          <p className="mt-1 font-mono text-sm text-ink-soft" title={`${plane.route.fromName ?? ''} to ${plane.route.toName ?? ''}`}>
            {plane.route.from} → {plane.route.to}
          </p>
        )}

        <p className="tabular mt-2 text-sm text-haze">{whereIsIt(plane)}</p>

        <div className="mt-auto pt-4">
          <CatchAction plane={plane} caught={caught} justCaught={justCaught} onCatch={onCatch} />
        </div>
      </div>
    </article>
  );
}

function Photo({ plane }: { plane: NearbyAircraft }) {
  const [failed, setFailed] = useState(false);
  const showPhoto = plane.photo && !failed;

  return (
    <div className="relative aspect-[3/2] bg-air-deep">
      {showPhoto ? (
        <img
          src={plane.photo!.url}
          alt={`${plane.airlineName ?? plane.airlineIcao} ${plane.typeName}`}
          className="size-full object-cover"
          loading="lazy"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="flex size-full items-center justify-center">
          <svg viewBox="0 0 24 24" className="size-16 rotate-45 fill-ink/15" aria-hidden>
            <path d={PLANE_PATH} />
          </svg>
        </div>
      )}

      <div className="absolute left-3 top-3">
        <RarityBadge tier={plane.tier} />
      </div>
      <span className="absolute bottom-2 right-3 rounded bg-ink/60 px-1.5 py-0.5 font-mono text-xs text-cloud">
        {plane.callsign}
      </span>
      {showPhoto && plane.photo!.credit && (
        <a
          href={plane.photo!.link ?? 'https://www.planespotters.net'}
          target="_blank"
          rel="noreferrer"
          className="absolute bottom-2 left-3 text-[11px] text-cloud/90 drop-shadow hover:underline"
        >
          Photo by {plane.photo!.credit}
        </a>
      )}
    </div>
  );
}

interface CatchActionProps {
  plane: NearbyAircraft;
  caught: boolean;
  justCaught: boolean;
  onCatch: () => void;
}

function CatchAction({ plane, caught, justCaught, onCatch }: CatchActionProps) {
  if (justCaught) {
    return (
      <div
        className="flex animate-caught items-center justify-center rounded-xl py-2.5 font-bold text-cloud"
        style={{ backgroundColor: TIER_HEX[plane.tier] }}
      >
        Caught! +{plane.xp} XP
      </div>
    );
  }
  if (caught) {
    return <div className="rounded-xl bg-air py-2.5 text-center font-bold text-ink-soft">Caught today</div>;
  }
  if (!plane.catchable) {
    return (
      <div className="rounded-xl border border-dashed border-line py-2.5 text-center text-sm text-haze">
        Get within 15 km to catch
      </div>
    );
  }
  return (
    <button
      onClick={onCatch}
      className="w-full rounded-xl bg-windsock py-2.5 font-bold text-cloud transition-colors hover:bg-windsock-dark active:scale-[0.98]"
    >
      Catch for {plane.xp} XP
    </button>
  );
}
