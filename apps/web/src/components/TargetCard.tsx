import { catchChance, ZONE_SETTLE_MS, type NearbyAircraft } from '@tw/shared';
import { ChevronDown, ChevronLeft, ChevronRight, Crosshair, Navigation2, Plane } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useState } from 'react';
import { ageTag, compass, fmtAge, fmtAlt, fmtKm, PLANE_PATH, TIER_SOFT } from '../lib/format.ts';
import { useCatchBonus } from '../lib/goals.tsx';
import { LOCK_RULES } from '../lib/radarLock.ts';
import { useCatch } from '../lib/useCatch.tsx';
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
  /** Called when a catch starts, so the page keeps this plane as the target until it's done. */
  onEngage?: () => void;
}

const shortPlace = (name: string | null | undefined) =>
  name?.replace(/International Airport| International| Airport/g, '').split(/[/,–]/)[0]!.trim() || null;

/** The featured plane: photo, what it is, where it's going (big, like a departure board), and Catch. */
export function TargetCard({ plane, index, total, onPrev, onNext, onEngage }: TargetCardProps) {
  const c = useCatch(plane);
  const bonus = useCatchBonus(plane);
  const navigate = useNavigate();
  const [showDetails, setShowDetails] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const photo = !photoFailed ? plane.photo : null;
  const rules = LOCK_RULES[plane.tier];
  const from = shortPlace(plane.route?.fromName);
  const to = shortPlace(plane.route?.toName);

  return (
    <section className="flex min-w-0 flex-col" aria-label="Selected plane">
      {/* Same tag as on the scope, so the two read as one thing */}
      <div className="mb-3 flex h-8 items-center justify-between gap-3">
        <p className="flex min-w-0 items-center gap-2 text-ink-muted">
          <span data-target-tag className="tabular shrink-0 rounded-[3px] bg-ink px-1.5 py-0.5 font-display text-[15px] font-semibold leading-tight text-white">
            {plane.callsign}
          </span>
          <Navigation2
            size={16}
            strokeWidth={2.25}
            className="shrink-0 fill-ink text-ink"
            style={{ transform: `rotate(${plane.bearingDeg}deg)` }}
            aria-hidden
          />
          <span className="tabular truncate">
            {fmtKm(plane.distanceKm)} {compass(plane.bearingDeg)} of you
            {total > 1 && <span className="text-ink-faint">, target {index + 1} of {total} in range</span>}
          </span>
        </p>
        {total > 1 && (
          <div className="flex shrink-0 items-center gap-1">
            <Button variant="ghost" size="sm" icon={ChevronLeft} onClick={onPrev} aria-label="Previous plane" className="!px-1.5" />
            <Button variant="ghost" size="sm" icon={ChevronRight} onClick={onNext} aria-label="Next plane" className="!px-1.5" />
          </div>
        )}
      </div>

      <div className="relative aspect-[16/10] overflow-hidden rounded-lg bg-cloud-100" style={!photo ? { backgroundColor: TIER_SOFT[plane.tier] } : undefined}>
        {photo ? (
          <img
            key={plane.hex}
            src={photo.url}
            alt={`${plane.airlineName ?? plane.airlineIcao} ${plane.typeName}`}
            className="size-full object-cover"
            onError={() => setPhotoFailed(true)}
          />
        ) : (
          <svg viewBox="0 0 24 24" className="absolute inset-0 m-auto size-20 rotate-45 fill-white/80" aria-hidden>
            <path d={PLANE_PATH} />
          </svg>
        )}
      </div>
      {photo?.credit && (
        <a
          href={photo.link ?? 'https://www.planespotters.net'}
          target="_blank"
          rel="noreferrer"
          className="mt-1.5 self-end text-xs text-ink-faint hover:text-ink-muted"
        >
          Photo: {photo.credit}
        </a>
      )}

      <div className="mt-4 flex items-baseline justify-between gap-3">
        <p className="min-w-0 truncate text-ink-muted">
          {plane.airlineName ?? plane.airlineIcao} <span className="tabular text-ink-faint">{plane.callsign}</span>
        </p>
        <RarityMark tier={plane.tier} className="shrink-0" />
      </div>
      <h2 className="text-3xl leading-tight">{plane.typeCode ? plane.typeName : 'Model not broadcast'}</h2>

      {plane.route && (
        <div className="mt-5" title={`${plane.route.fromName ?? ''} to ${plane.route.toName ?? ''}`}>
          <p className="flex items-center gap-4 font-display text-5xl font-semibold leading-none tracking-tight">
            {plane.route.from}
            <span className="relative h-px flex-1 bg-cloud-300">
              <svg viewBox="0 0 24 24" className="absolute left-1/2 top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rotate-90 fill-ink" aria-hidden>
                <path d={PLANE_PATH} />
              </svg>
            </span>
            {plane.route.to}
          </p>
          {(from || to) && (
            <p className="mt-1.5 flex justify-between gap-4 text-sm text-ink-muted">
              <span className="truncate">{from}</span>
              <span className="truncate text-right">{to}</span>
            </p>
          )}
        </div>
      )}

      <dl className="mt-5 grid grid-cols-3 gap-4 border-t border-cloud-200 pt-3">
        <Fact
          label="Age"
          value={fmtAge(plane.yearBuilt) ?? 'Unknown'}
          note={ageTag(plane.yearBuilt) ?? (plane.yearBuilt ? `Built ${plane.yearBuilt}` : 'Non-US plane')}
        />
        <Fact label="Altitude" value={fmtAlt(plane.altitudeFt, plane.onGround)} />
        <Fact label="Speed" value={plane.groundSpeedKt != null ? `${Math.round(plane.groundSpeedKt)} kt` : 'Unknown'} />
      </dl>

      <div data-tour="target" className="mt-6">
        {c.status === 'ready' ? (
          <>
            <Button
              size="lg"
              icon={Crosshair}
              onClick={() => {
                onEngage?.();
                c.start();
              }}
              block
            >
              Catch for {Math.round(c.reward.xp * bonus.factor)} XP
            </Button>
            <p className="mt-2 text-sm text-ink-muted">
              {rules.summary} {Math.round(catchChance(plane.tier, 1, bonus.lure) * 100)}% catch chance, {Math.round(catchChance(plane.tier, 0, bonus.lure) * 100)}% with a clean lock
              {bonus.lure ? ' (Lure on)' : ''}.
              {c.reward.modifiers.length > 0 && ` ${c.reward.modifiers.map((m) => m.label).join(', ')}: reduced XP.`}
            </p>
          </>
        ) : c.status === 'just-caught' ? (
          <p className="animate-rise font-display text-2xl font-semibold">Caught, +{c.justCaught} XP</p>
        ) : (
          <p className="border-l-2 border-cloud-300 pl-3 text-ink-muted">
            {c.status === 'out-of-range'
              ? 'Outside your active zones. Place or move a zone on the map to catch planes here.'
              : c.status === 'settling'
                ? `It's in one of your zones, but that zone was just placed or moved. It starts catching in ${c.startsIn} min (zones settle for ${ZONE_SETTLE_MS / 60_000} minutes so they can't chase planes).`
                : c.status === 'escaped'
                  ? 'Got away. Try again after it leaves your zone and comes back.'
                  : c.label}
          </p>
        )}
      </div>

      {bonus.bonuses.length > 0 && (
        <p className="mt-2 text-sm font-medium text-ink">
          {bonus.bonuses.map((b) => `${b.label} ×${b.factor}`).join(', ')}
          {bonus.factor < bonus.bonuses.reduce((f, b) => f * b.factor, 1) ? ` (capped at ×${bonus.factor})` : ''}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-2">
        <Button variant="secondary" icon={Plane} onClick={() => navigate(`/ride/${plane.hex}`)}>
          Ride along in 3D
        </Button>
        <Button
          variant="ghost"
          trailingIcon={ChevronDown}
          onClick={() => setShowDetails((v) => !v)}
          aria-expanded={showDetails}
          className={`[&>svg:last-child]:transition-transform ${showDetails ? '[&>svg:last-child]:rotate-180' : ''}`}
        >
          {showDetails ? 'Hide flight details' : 'Flight details'}
        </Button>
      </div>
      {showDetails && <PlaneDetail hex={plane.hex} />}
      {c.game}
    </section>
  );
}

function Fact({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="tabular truncate font-display text-xl font-semibold">{value}</dd>
      {note && <dd className="truncate text-sm text-ink-faint">{note}</dd>}
    </div>
  );
}
