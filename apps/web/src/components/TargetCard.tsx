import { catchChance, ZONE_SETTLE_MS, type NearbyAircraft } from '@tw/shared';
import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ChevronDown, Crosshair, Navigation2, Plane } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useRef, useState } from 'react';
import { ageTag, compass, fmtAge, fmtAlt, fmtKm, PLANE_PATH, TIER_SOFT } from '../lib/format.ts';
import { useCatchBonus } from '../lib/goals.tsx';
import { GAME_INFO, gameFor, gameSummary } from '../games/index.ts';
import { CaughtCorner } from './CaughtMark.tsx';
import { useCatch } from '../lib/useCatch.tsx';
import { Button } from './Button.tsx';
import { PlaneDetail } from './PlaneDetail.tsx';
import { RarityMark } from './RarityMark.tsx';

interface TargetCardProps {
  plane: NearbyAircraft;
  /** Position among the planes you can flip through, e.g. 2 of 5. */
  /** The planes you can flip between (in your zones), as callsign tags. */
  queue: { hex: string; callsign: string }[];
  onPick: (hex: string) => void;
  /** Which way we flipped to get here: +1 next, -1 previous, 0 a fresh pick. */
  direction: 1 | -1 | 0;
  /** Called when a catch starts, so the page keeps this plane as the target until it's done. */
  onEngage?: () => void;
}

const shortPlace = (name: string | null | undefined) =>
  name?.replace(/International Airport| International| Airport/g, '').split(/[/,–]/)[0]!.trim() || null;

/** The featured plane: photo, what it is, where it's going (big, like a departure board), and Catch. */
export function TargetCard({ plane, queue, onPick, direction, onEngage }: TargetCardProps) {
  const c = useCatch(plane);
  const bonus = useCatchBonus(plane);
  const navigate = useNavigate();
  const [showDetails, setShowDetails] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const photo = !photoFailed ? plane.photo : null;
  const kind = gameFor(plane.hex);
  const from = shortPlace(plane.route?.fromName);
  const to = shortPlace(plane.route?.toName);
  const rootRef = useRef<HTMLElement>(null);
  const swipe = useRef<number | null>(null);
  const flip = (d: 1 | -1) => {
    if (queue.length < 2) return;
    const i = queue.findIndex((q) => q.hex === plane.hex);
    onPick(queue[(i + d + queue.length) % queue.length]!.hex);
  };

  // Arriving: the photo wipes in from the side we flipped towards, the details slide after it.
  useGSAP(
    () => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
      if (direction) {
        tl.fromTo(
          '[data-flip-photo]',
          { clipPath: direction > 0 ? 'inset(0% 0% 0% 100%)' : 'inset(0% 100% 0% 0%)' },
          { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.55, ease: 'power3.inOut' },
        ).from('[data-flip-photo] img', { scale: 1.12, xPercent: direction * 6, duration: 0.8 }, 0);
      } else {
        tl.from('[data-flip-photo]', { opacity: 0, duration: 0.35 });
      }
      tl.from('[data-flip-text]', { x: direction * 22, y: direction ? 0 : 8, opacity: 0, duration: 0.45, stagger: 0.05 }, 0.12);
    },
    { scope: rootRef },
  );

  return (
    <section ref={rootRef} data-link-hover className="flex min-w-0 flex-col" aria-label="Selected plane">
      {/* Same tag as on the scope, so the two read as one thing */}
      <div className="mb-3">
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto" role={queue.length > 1 ? 'tablist' : undefined} aria-label="Planes in your zones">
          {(queue.length ? queue : [{ hex: plane.hex, callsign: plane.callsign }]).map((q) =>
            q.hex === plane.hex ? (
              <span
                key={q.hex}
                data-target-tag
                role={queue.length > 1 ? 'tab' : undefined}
                aria-selected={queue.length > 1 ? true : undefined}
                className="tabular shrink-0 rounded-[3px] bg-ink px-1.5 py-0.5 font-display text-[15px] font-semibold leading-tight text-white"
              >
                {q.callsign}
              </span>
            ) : (
              <button
                key={q.hex}
                type="button"
                role="tab"
                aria-selected={false}
                onClick={() => onPick(q.hex)}
                className="tabular shrink-0 rounded-[3px] px-1.5 py-0.5 font-display text-[15px] font-semibold leading-tight text-ink-muted ring-1 ring-inset ring-cloud-300 transition-colors hover:text-ink hover:ring-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-dark"
              >
                {q.callsign}
              </button>
            ),
          )}
        </div>
        <p className="mt-1.5 flex min-w-0 items-center gap-2 text-ink-muted">
          <Navigation2
            size={16}
            strokeWidth={2.25}
            className="shrink-0 fill-ink text-ink"
            style={{ transform: `rotate(${plane.bearingDeg}deg)` }}
            aria-hidden
          />
          <span className="tabular truncate">
            {fmtKm(plane.distanceKm)} {compass(plane.bearingDeg)} of you
            {queue.length > 1 && <span className="hidden text-ink-faint sm:inline">. Swipe or press ← → to flip</span>}
          </span>
        </p>
      </div>

      <div
        data-flip-photo
        className="relative aspect-[16/10] touch-pan-y overflow-hidden rounded-lg bg-cloud-100"
        style={!photo ? { backgroundColor: TIER_SOFT[plane.tier] } : undefined}
        onPointerDown={(e) => (swipe.current = e.clientX)}
        onPointerUp={(e) => {
          if (swipe.current == null) return;
          const dx = e.clientX - swipe.current;
          swipe.current = null;
          if (Math.abs(dx) > 40) flip(dx < 0 ? 1 : -1);
        }}
      >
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
        {(c.status === 'caught' || c.status === 'just-caught') && <CaughtCorner large />}
        {photo?.similar && <span className="absolute bottom-2 left-2 rounded-[3px] bg-white/90 px-1.5 py-0.5 text-xs font-medium text-ink">Similar plane</span>}
      </div>
      {photo?.credit && (
        <a
          href={photo.link ?? 'https://www.planespotters.net'}
          target="_blank"
          rel="noreferrer"
          className="mt-1.5 self-end text-xs text-ink-faint hover:text-ink-muted"
        >
          {photo.similar ? 'Same type, not this exact plane. ' : ''}Photo: {photo.credit}
        </a>
      )}

      <div data-flip-text className="mt-4 flex items-baseline justify-between gap-3">
        <p className="min-w-0 truncate text-ink-muted">
          {plane.airlineName ?? plane.airlineIcao} <span className="tabular text-ink-faint">{plane.callsign}</span>
        </p>
        <RarityMark tier={plane.tier} className="shrink-0" />
      </div>
      <h2 data-flip-text className="text-3xl leading-tight">{plane.typeCode ? plane.typeName : 'Model not broadcast'}</h2>

      {plane.route && (
        <div data-flip-text className="mt-5" title={`${plane.route.fromName ?? ''} to ${plane.route.toName ?? ''}`}>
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

      <dl data-flip-text className="mt-5 grid grid-cols-3 gap-4 border-t border-cloud-200 pt-3">
        <Fact
          label="Age"
          value={fmtAge(plane.yearBuilt) ?? 'Unknown'}
          note={ageTag(plane.yearBuilt) ?? (plane.yearBuilt ? `Built ${plane.yearBuilt}` : 'Non-US plane')}
        />
        <Fact label="Altitude" value={fmtAlt(plane.altitudeFt, plane.onGround)} />
        <Fact label="Speed" value={plane.groundSpeedKt != null ? `${Math.round(plane.groundSpeedKt)} kt` : 'Unknown'} />
      </dl>

      <div data-tour="target" data-flip-text className="mt-6">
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
              {GAME_INFO[kind].name}: {gameSummary(kind, plane.tier)} {Math.round(catchChance(plane.tier, 1, bonus.lure) * 100)}% catch chance, {Math.round(catchChance(plane.tier, 0, bonus.lure) * 100)}% with a clean lock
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
