import type { NearbyAircraft } from '@tw/shared';
import { Crosshair } from 'lucide-react';
import { useState } from 'react';
import { compass, fmtAge, fmtAlt, fmtKm, PLANE_PATH } from '../lib/format.ts';
import { statusLabel, useCatch } from '../lib/useCatch.tsx';
import { Button } from './Button.tsx';
import { PlaneDetail } from './PlaneDetail.tsx';
import { RarityMark } from './RarityMark.tsx';

interface PlaneRowProps {
  plane: NearbyAircraft;
  selected?: boolean;
  /** Large photo on top with route, track and history (the map's side panel). */
  expanded?: boolean;
  onSelect?: () => void;
}

/** One plane: photo, who and what it is, where it's going, and the catch action. */
export function PlaneRow({ plane, selected = false, expanded = false, onSelect }: PlaneRowProps) {
  const c = useCatch(plane);

  return (
    <article
      id={`plane-${plane.hex}`}
      className={`rounded-card bg-white transition-shadow ${selected ? 'ring-2 ring-coral' : ''}`}
    >
      <div
        onClick={onSelect}
        onKeyDown={(e) => onSelect && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect())}
        role={onSelect ? 'button' : undefined}
        tabIndex={onSelect ? 0 : undefined}
        className={`flex gap-3 rounded-card p-2.5 ${expanded ? 'flex-col' : 'items-center'} ${
          onSelect ? 'cursor-pointer hover:bg-cloud/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-dark' : ''
        }`}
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
              {plane.yearBuilt != null && <span>{fmtAge(plane.yearBuilt)} old</span>}
              <span>{fmtAlt(plane.altitudeFt, plane.onGround)}</span>
              <span>
                {fmtKm(plane.distanceKm)} {compass(plane.bearingDeg)}
              </span>
            </p>
            {c.status === 'ready' && c.reward.modifiers.length > 0 && (
              <p className="mt-0.5 text-xs text-tier-legendary-ink">
                {c.reward.modifiers.map((m) => m.label).join(', ')}: {c.reward.xp} of {c.reward.base} XP
              </p>
            )}
          </div>

          <div className="w-[6.5rem] shrink-0 text-center" onClick={(e) => e.stopPropagation()}>
            {c.status === 'ready' ? (
              <Button size="sm" icon={Crosshair} onClick={c.start} sublabel={`${c.reward.xp} XP`} block>
                Catch
              </Button>
            ) : c.status === 'just-caught' ? (
              <p className="animate-rise font-display font-semibold text-coral-dark">+{c.justCaught} XP</p>
            ) : (
              <p className="text-sm text-ink-faint">{statusLabel[c.status]}</p>
            )}
          </div>
        </div>
      </div>

      {expanded && (
        <div className="px-2.5 pb-1">
          <PlaneDetail hex={plane.hex} />
        </div>
      )}
      {c.game}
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
