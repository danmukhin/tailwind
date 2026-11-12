import type { NearbyAircraft } from '@tw/shared';
import { ChevronDown, ChevronLeft, ChevronRight, Crosshair } from 'lucide-react';
import { useState } from 'react';
import { ageTag, compass, fmtAge, fmtAlt, fmtKm, PLANE_PATH, TIER_SOFT } from '../lib/format.ts';
import { LOCK_RULES } from '../lib/radarLock.ts';
import { statusLabel, useCatch } from '../lib/useCatch.tsx';
import { Button } from './Button.tsx';
import { PlaneDetail } from './PlaneDetail.tsx';
import { RarityMark } from './RarityMark.tsx';

interface TargetCardProps {
  plane: NearbyAircraft;
  /** Position among the planes you can flip through, e.g. 2 of 5. */
  index: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
}

/** The featured plane: big photo, what it is, where it's going, and a large Catch button. */
export function TargetCard({ plane, index, total, onPrev, onNext }: TargetCardProps) {
  const c = useCatch(plane);
  const [showDetails, setShowDetails] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const photo = !photoFailed ? plane.photo : null;
  const rules = LOCK_RULES[plane.tier];

  return (
    <section className="flex flex-col overflow-hidden rounded-card bg-white" aria-label="Selected plane">
      <div className="relative aspect-[16/9] bg-cloud-100" style={!photo ? { backgroundColor: TIER_SOFT[plane.tier] } : undefined}>
        {photo ? (
          <img
            key={plane.hex}
            src={photo.url}
            alt={`${plane.airlineName ?? plane.airlineIcao} ${plane.typeName}`}
            className="size-full animate-rise object-cover"
            onError={() => setPhotoFailed(true)}
          />
        ) : (
          <svg viewBox="0 0 24 24" className="absolute inset-0 m-auto size-20 rotate-45 fill-white/80" aria-hidden>
            <path d={PLANE_PATH} />
          </svg>
        )}
        <div className="absolute left-3 top-3">
          <RarityMark tier={plane.tier} className="shadow-soft" />
        </div>
        {total > 1 && (
          <div className="absolute right-3 top-3 flex items-center gap-1.5">
            <Button variant="secondary" size="sm" icon={ChevronLeft} onClick={onPrev} aria-label="Previous plane" className="!px-2" />
            <span className="tabular rounded-lg bg-white/90 px-2 py-1 text-xs font-semibold">
              {index + 1} of {total}
            </span>
            <Button variant="secondary" size="sm" icon={ChevronRight} onClick={onNext} aria-label="Next plane" className="!px-2" />
          </div>
        )}
        {photo?.credit && (
          <a
            href={photo.link ?? 'https://www.planespotters.net'}
            target="_blank"
            rel="noreferrer"
            className="absolute bottom-2 left-3 rounded-md bg-white/85 px-1.5 py-0.5 text-xs text-ink-muted hover:text-ink"
          >
            Photo: {photo.credit}
          </a>
        )}
      </div>

      <div className="flex flex-1 flex-col p-5">
        <p className="text-sm text-ink-muted">
          {plane.airlineName ?? plane.airlineIcao} <span className="text-ink-faint">{plane.callsign}</span>
        </p>
        <h2 className="text-2xl font-semibold leading-tight">{plane.typeCode ? plane.typeName : 'Model not broadcast'}</h2>

        {plane.route && (
          <p className="mt-3 flex items-center gap-3 font-display text-xl font-semibold" title={`${plane.route.fromName ?? ''} to ${plane.route.toName ?? ''}`}>
            {plane.route.from}
            <span className="relative h-0.5 flex-1 rounded-full bg-cloud-200">
              <svg viewBox="0 0 24 24" className="absolute left-1/2 top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rotate-90 fill-coral-dark" aria-hidden>
                <path d={PLANE_PATH} />
              </svg>
            </span>
            {plane.route.to}
          </p>
        )}

        <dl className="tabular mt-4 grid grid-cols-3 gap-2 text-sm">
          <Fact
            label="Age"
            value={fmtAge(plane.yearBuilt) ?? 'Unknown'}
            note={ageTag(plane.yearBuilt) ?? (plane.yearBuilt ? `Built ${plane.yearBuilt}` : 'Non-US plane')}
          />
          <Fact label="Altitude" value={fmtAlt(plane.altitudeFt, plane.onGround)} />
          <Fact label="Distance" value={`${fmtKm(plane.distanceKm)} ${compass(plane.bearingDeg)}`} />
        </dl>

        <div className="mt-5">
          {c.status === 'ready' ? (
            <>
              <Button size="lg" icon={Crosshair} onClick={c.start} block>
                Catch for {c.reward.xp} XP
              </Button>
              <p className="mt-2 text-center text-xs text-ink-muted">
                {rules.summary}
                {c.reward.modifiers.length > 0 && ` ${c.reward.modifiers.map((m) => m.label).join(', ')}: reduced XP.`}
              </p>
            </>
          ) : c.status === 'just-caught' ? (
            <p className="animate-rise rounded-xl bg-coral-soft py-3 text-center font-display text-lg font-semibold">
              Caught, +{c.justCaught} XP
            </p>
          ) : (
            <p className="rounded-xl bg-cloud py-3 text-center text-ink-muted">
              {c.status === 'out-of-range'
                ? 'Out of range. Catchable within 15 km.'
                : c.status === 'escaped'
                  ? 'Got away. Try again after it leaves your zone and comes back.'
                  : statusLabel[c.status]}
            </p>
          )}
        </div>

        <Button
          variant="ghost"
          size="sm"
          trailingIcon={ChevronDown}
          onClick={() => setShowDetails((v) => !v)}
          aria-expanded={showDetails}
          className={`mt-3 self-center [&>svg:last-child]:transition-transform ${showDetails ? '[&>svg:last-child]:rotate-180' : ''}`}
        >
          {showDetails ? 'Hide flight details' : 'Route, track and history'}
        </Button>
        {showDetails && <PlaneDetail hex={plane.hex} />}
      </div>
      {c.game}
    </section>
  );
}

function Fact({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-lg bg-cloud px-3 py-2">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="truncate font-medium">{value}</dd>
      {note && <dd className="truncate text-xs text-ink-faint">{note}</dd>}
    </div>
  );
}
