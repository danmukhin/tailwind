import type { NearbyAircraft } from '@tw/shared';
import { Crosshair } from 'lucide-react';
import { useState } from 'react';
import { compass, fmtAge, fmtAlt, fmtKm, PLANE_PATH } from '../lib/format.ts';
import { useCatch } from '../lib/useCatch.tsx';
import { Button } from './Button.tsx';
import { PlaneDetail } from './PlaneDetail.tsx';
import { RarityMark } from './RarityMark.tsx';

interface PlaneRowProps {
  plane: NearbyAircraft;
  selected?: boolean;
  /** Large photo on top with route and details (the map's side panel). */
  expanded?: boolean;
  onSelect?: () => void;
}

/** One plane: photo, who and what it is, where it's going, and the catch action. */
export function PlaneRow({ plane, selected = false, expanded = false, onSelect }: PlaneRowProps) {
  const c = useCatch(plane);

  return (
    <article id={`plane-${plane.hex}`} className={expanded ? '' : `border-b border-cloud-200 ${selected ? 'bg-white' : ''}`}>
      <div
        onClick={onSelect}
        onKeyDown={(e) => onSelect && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect())}
        role={onSelect ? 'button' : undefined}
        tabIndex={onSelect ? 0 : undefined}
        className={`flex gap-4 ${expanded ? 'flex-col' : 'items-center py-3'} ${
          onSelect
            ? '-mx-2 rounded-md px-2 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-dark cursor-pointer'
            : ''
        }`}
      >
        <Photo plane={plane} expanded={expanded} />

        <div className="flex min-w-0 flex-1 items-center gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2.5">
              <h3 className={`truncate font-sans font-semibold tracking-normal ${expanded ? 'text-lg' : 'text-[15px]'}`}>
                {plane.airlineName ?? plane.callsign}
              </h3>
              <RarityMark tier={plane.tier} className="shrink-0" />
            </div>
            <p className="truncate text-ink-muted">
              {plane.typeCode ? plane.typeName : 'Model not broadcast'}
              {plane.route && (
                <span className="font-display font-semibold text-ink">
                  {' '}
                  {plane.route.from} → {plane.route.to}
                </span>
              )}
            </p>
            <p className="tabular mt-0.5 flex flex-wrap gap-x-3 text-sm text-ink-faint">
              <span>{plane.callsign}</span>
              {plane.yearBuilt != null && <span>{fmtAge(plane.yearBuilt)} old</span>}
              <span>{fmtAlt(plane.altitudeFt, plane.onGround)}</span>
              <span>
                {fmtKm(plane.distanceKm)} {compass(plane.bearingDeg)}
              </span>
            </p>
            {c.status === 'ready' && c.reward.modifiers.length > 0 && (
              <p className="mt-0.5 text-sm text-tier-legendary-ink">
                {c.reward.modifiers.map((m) => m.label).join(', ')}: {c.reward.xp} of {c.reward.base} XP
              </p>
            )}
          </div>

          <div className="w-[6.5rem] shrink-0 text-right" onClick={(e) => e.stopPropagation()}>
            {c.status === 'ready' ? (
              <Button size="sm" icon={Crosshair} onClick={c.start} sublabel={`${c.reward.xp} XP`} block>
                Catch
              </Button>
            ) : c.status === 'just-caught' ? (
              <p className="animate-rise font-display text-lg font-semibold">+{c.justCaught} XP</p>
            ) : (
              <p className="text-sm text-ink-faint">{c.label}</p>
            )}
          </div>
        </div>
      </div>

      {expanded && <PlaneDetail hex={plane.hex} />}
      {c.game}
    </article>
  );
}

function Photo({ plane, expanded }: { plane: NearbyAircraft; expanded: boolean }) {
  const [failed, setFailed] = useState(false);
  const photo = !failed ? plane.photo : null;

  return (
    <div className={expanded ? '' : 'hidden shrink-0 sm:block'}>
      <div className={`relative overflow-hidden bg-cloud-100 ${expanded ? 'aspect-[3/2] w-full rounded-md' : 'h-14 w-20 rounded'}`}>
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
      </div>
      {expanded && photo?.credit && (
        <a
          href={photo.link ?? 'https://www.planespotters.net'}
          target="_blank"
          rel="noreferrer"
          className="mt-1 block text-right text-xs text-ink-faint hover:text-ink-muted"
        >
          Photo: {photo.credit}
        </a>
      )}
    </div>
  );
}
