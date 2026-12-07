import { AIRCRAFT_TYPES, catchChance, ZONE_SETTLE_MS, type NearbyAircraft, type RarityTier } from '@tw/shared';
import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ArrowLeft, Check } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useMemo, useRef, useState } from 'react';
import { ageTag, ageYears, compass, PLANE_PATH, planePath, TIER_HEX, TIER_INK, TIER_LABEL, TIER_SOFT } from '../lib/format.ts';
import { CatchTicket, CaughtTicket, OutOfRangeTicket } from './CatchTicket.tsx';
import { useCatches } from '../lib/catches.ts';
import { useCatch } from '../lib/useCatch.tsx';
import { Button } from './Button.tsx';
import { FlightData } from './FlightData.tsx';
import { NoPhoto } from './NoPhoto.tsx';
import { Ribbons } from './Ribbons.tsx';
import { planeRibbons } from '../lib/ribbons.ts';

interface TargetCardProps {
  plane: NearbyAircraft;
  /** The planes you can flip between (in your zones), as callsign tags coloured by rarity. */
  queue: { hex: string; callsign: string; tier: RarityTier; caught?: boolean }[];
  /**
   * When you're looking at a plane outside your zones: how many in your zones you could catch, and
   * how to go back to them.
   */
  backToZones?: { count: number; go: () => void };
  onPick: (hex: string) => void;
  /** Which way we flipped to get here: +1 next, -1 previous, 0 a fresh pick. */
  direction: 1 | -1 | 0;
  /** Called when a catch starts, so the page keeps this plane as the target until it's done. */
  onEngage?: () => void;
  /** Nothing in your zones: go back to the countdown to the next plane. */
  onShowCountdown?: () => void;
}

/** The featured plane: photo, what it is, where it's going (big, like a departure board), and Catch. */
export function TargetCard({ plane, queue, onPick, direction, onEngage, backToZones, onShowCountdown }: TargetCardProps) {
  const c = useCatch(plane);
  const caught = c.status === 'caught' || c.status === 'just-caught';
  // New to your Hangar: a type you've never caught (the Hangar collects aircraft types).
  const catches = useCatches();
  const inHangar = plane.typeCode == null ? 0 : catches.filter((x) => x.typeCode === plane.typeCode).length;
  const isNew = !caught && plane.typeCode != null && inHangar === 0;
  // Maker and model apart, so the model can be the headline ("Bombardier" over "CRJ-700").
  const type = plane.typeCode ? AIRCRAFT_TYPES[plane.typeCode] : undefined;
  const ribbons = useMemo(() => planeRibbons(plane, catches, caught), [plane, catches, caught]);
  const navigate = useNavigate();
  const [photoFailed, setPhotoFailed] = useState(false);
  // Planespotters' image server can be slow: show the silhouette until the photo has arrived.
  const [photoLoaded, setPhotoLoaded] = useState(false);
  const photo = !photoFailed ? plane.photo : null;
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
      // The rarity stamp lands on the print once the photo is in.
      tl.from('[data-stamp]', { scale: 1.6, opacity: 0, duration: 0.3, ease: 'back.out(2)' }, direction ? 0.45 : 0.2);
    },
    { scope: rootRef },
  );

  return (
    <section ref={rootRef} data-link-hover className="flex min-w-0 flex-col" aria-label="Selected plane">
      {/* Same tag as on the scope, so the two read as one thing */}
      <div className="mb-3">
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto" role={queue.length > 1 ? 'tablist' : undefined} aria-label="Planes in your zones">
          {(queue.length ? queue : [{ hex: plane.hex, callsign: plane.callsign, tier: plane.tier }]).map((q) =>
            q.hex === plane.hex ? (
              <span
                key={q.hex}
                data-target-tag
                role={queue.length > 1 ? 'tab' : undefined}
                aria-selected={queue.length > 1 ? true : undefined}
                // Rarity at a glance: the selected tag filled in its tier's dark shade (white text passes
                // on all five), the others outlined in their tier colour.
                className="tabular shrink-0 rounded-[3px] px-1.5 py-0.5 font-display text-base font-semibold leading-tight text-white"
                style={{ backgroundColor: TIER_INK[q.tier] }}
              >
                {caught && <Check size={14} strokeWidth={3} className="-ml-0.5 mr-1 inline-block align-[-2px]" aria-label="Caught" />}
                {q.callsign}
              </span>
            ) : (
              <button
                key={q.hex}
                type="button"
                role="tab"
                aria-selected={false}
                onClick={() => onPick(q.hex)}
                className="tabular shrink-0 rounded-[3px] px-1.5 py-0.5 font-display text-base font-semibold leading-tight transition-shadow hover:![box-shadow:inset_0_0_0_2px_currentColor] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-jade-dark"
                style={{ color: TIER_INK[q.tier], boxShadow: `inset 0 0 0 1.5px ${TIER_HEX[q.tier]}`, opacity: q.caught ? 0.6 : undefined }}
              >
                {q.caught && <Check size={14} strokeWidth={3} className="-ml-0.5 mr-1 inline-block align-[-2px]" aria-label="Caught" />}
                {q.callsign}
              </button>
            ),
          )}
        </div>
      </div>

      {/* Where it is, in the departure-board font. */}
      <p data-flip-text className="mb-3 flex items-center gap-2 text-ink-muted">
        <svg viewBox="0 0 24 24" className="size-4 shrink-0 fill-ink" style={{ transform: `rotate(${plane.bearingDeg}deg)` }} aria-hidden>
          <path d={PLANE_PATH} />
        </svg>
        <FlightData
          size="sm"
          text={`${plane.distanceKm < 10 ? plane.distanceKm.toFixed(1) : Math.round(plane.distanceKm)} KM ${compass(plane.bearingDeg)} OF YOU`}
        />
      </p>

      {/* A spotter's print: the photo in a white border with a caption (tail number, photographer).
          Planespotters' thumbnails arrive pre-cropped to 420×280, so a nose or tail can be cut; the
          print framing makes that read as the photographer's framing, and the full photo is a tap away. */}
      <div className="flex flex-col items-center">
        <figure
          data-flip-photo
          className="relative w-full max-w-[436px] -rotate-1 touch-pan-y bg-white p-2 pb-0 shadow-float"
          onPointerDown={(e) => (swipe.current = e.clientX)}
          onPointerUp={(e) => {
            if (swipe.current == null) return;
            const dx = e.clientX - swipe.current;
            swipe.current = null;
            if (Math.abs(dx) > 40) flip(dx < 0 ? 1 : -1);
          }}
        >
          <div className="relative aspect-[3/2] w-full overflow-hidden">
            {(!photo || !photoLoaded) && <NoPhoto tier={plane.tier} typeCode={plane.typeCode} />}
            {photo && (
              <img
                key={plane.hex}
                // A cached photo can finish before React listens for "load", so check on mount too.
                ref={(el) => {
                  if (el?.complete && el.naturalWidth > 0) setPhotoLoaded(true);
                }}
                src={photo.url}
                alt={`${plane.airlineName ?? plane.airlineIcao} ${plane.typeName}`}
                className={`relative size-full object-cover transition-opacity duration-300 ${photoLoaded ? 'opacity-100' : 'opacity-0'}`}
                onLoad={() => setPhotoLoaded(true)}
                onError={() => setPhotoFailed(true)}
              />
            )}
            {/* Up to two ribbons across the photo's top corner, inside the print (lib/ribbons.ts). */}
            <Ribbons ids={ribbons} />
            {/* Into the plane: the 3D ride along, from the corner of its photo. */}
            <button
              type="button"
              onClick={() => navigate(`/ride/${plane.hex}`)}
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute bottom-2 right-2 rounded-[3px] bg-white/90 px-2 py-1 text-xs font-semibold text-ink transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-jade-dark"
            >
              Ride along in 3D
            </button>
            {photo?.similar && (
              <span className="absolute left-2 top-2 rounded-[3px] bg-white/90 px-1.5 py-0.5 text-xs font-medium text-ink">Similar plane</span>
            )}
            <RarityStamp tier={plane.tier} />
          </div>
          {/* Written on the print like a spotter would: airline and tail number, the credit under them. */}
          <figcaption className="px-0.5 pb-1.5 pt-2">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate font-display text-[17px] font-semibold leading-tight">
                {plane.airlineName ?? plane.airlineIcao ?? 'Unknown airline'}
              </span>
              <FlightData size="sm" text={plane.registration ?? plane.callsign} />
            </div>
            <p className="mt-0.5 truncate text-right text-[11px] text-ink-muted">
              {photo?.credit ? `Photo ${photo.credit}` : 'No photo yet'}
            </p>
          </figcaption>
        </figure>
      </div>

      {/* What you're collecting: the model as the headline, its maker small above it (the rarity is
          stamped on the print). Under it, the Hangar count as a readout. */}
      <div data-flip-text className="mt-5 text-center">
        {type ? (
          <>
            <p className="font-mono text-xs uppercase tracking-[0.06em] text-ink-muted">{type.manufacturer}</p>
            <h2 className="mt-1 font-display text-5xl font-bold leading-none [text-wrap:balance]">{type.name}</h2>
          </>
        ) : (
          <h2 className={`font-display font-bold leading-none ${plane.typeCode ? 'text-5xl' : 'text-2xl text-ink-muted'}`}>
            {plane.typeCode ? plane.typeName : 'Model not broadcast'}
          </h2>
        )}
        {plane.typeCode != null && (
          <p className="mt-2.5">
            {isNew ? (
              <FlightData size="sm" className="text-[#C2462E]" text="NEW TYPE" />
            ) : (
              <FlightData size="sm" className="text-ink-muted" text={`×${inHangar} IN HANGAR`} />
            )}
          </p>
        )}
      </div>

      <dl data-flip-text className="mt-4 flex flex-wrap justify-between gap-x-4 gap-y-3 border-t border-cloud-200 pt-3">
        <Fact
          label="Altitude"
          value={plane.onGround ? 'GND' : plane.altitudeFt.toLocaleString()}
          unit={plane.onGround ? undefined : 'ft'}
        />
        <Fact label="Speed" value={plane.groundSpeedKt != null ? String(Math.round(plane.groundSpeedKt)) : null} unit="kt" />
        <Fact
          label="Age"
          value={plane.yearBuilt != null ? String(ageYears(plane.yearBuilt)) : null}
          unit="yrs"
          note={
            ageTag(plane.yearBuilt) ??
            (plane.yearBuilt
              ? `Built ${plane.yearBuilt}`
              : // US registrations start with N; the FAA leaves the year blank on some of them
                /^N\d/.test(plane.registration ?? '')
                ? 'No year on FAA file'
                : 'Non-US plane')
          }
        />
      </dl>

      <div data-tour="target" data-flip-text className="mt-6">
        {c.status === 'ready' ? (
          <>
            <CatchTicket
              tier={plane.tier}
              typeCode={plane.typeCode}
              xp={c.reward.xp}
              onClick={() => {
                onEngage?.();
                c.start();
              }}
            />
            <p className="mt-2 text-center font-mono text-xs uppercase tracking-wide text-ink-muted">
              {Math.round(catchChance(plane.tier, 0) * 100)}% catch chance
            </p>
          </>
        ) : backToZones ? (
          // Can't catch this one, but others are waiting: going back is the main action here.
          <>
            {c.status === 'just-caught' && (
              <p className="mb-3 animate-rise font-display text-2xl font-semibold">Caught, +{c.justCaught} XP</p>
            )}
            <Button
              size="lg"
              variant="secondary"
              icon={ArrowLeft}
              block
              onClick={backToZones.go}
              className="!text-jade-dark !ring-[1.5px] !ring-jade hover:!bg-jade-soft/50"
            >
              Back to {backToZones.count} {backToZones.count === 1 ? 'plane' : 'planes'} in your zones
            </Button>
            {c.status !== 'just-caught' && <p className="mt-2 text-center text-sm text-ink-muted">{shortStatus(c.status, c.startsIn, c.label)}</p>}
          </>
        ) : c.status === 'just-caught' ? (
          <p className="animate-rise font-display text-2xl font-semibold">Caught, +{c.justCaught} XP</p>
        ) : c.status === 'caught' ? (
          <CaughtTicket xp={catches.find((x) => x.hex === plane.hex && new Date(x.caughtAt).toDateString() === new Date().toDateString())?.xp ?? null} />
        ) : c.status === 'out-of-range' ? (
          // Where Catch would be: the ticket, greyed, and the way to change that.
          <>
            <OutOfRangeTicket />
          </>
        ) : (
          <p className="text-center text-sm text-ink-muted">
            {c.status === 'settling'
                ? `It's in one of your zones, but that zone was just placed or moved. It starts catching in ${c.startsIn} min (zones settle for ${ZONE_SETTLE_MS / 60_000} minutes so they can't chase planes).`
                : c.status === 'escaped'
                  ? 'Got away. Try again after it leaves your zone and comes back.'
                  : c.label}
          </p>
        )}
        {/* Your zones are empty: from any plane you open, the way back to the countdown. */}
        {onShowCountdown && c.status !== 'ready' && (
          <Button
            size="lg"
            variant="secondary"
            icon={ArrowLeft}
            block
            onClick={onShowCountdown}
            className="mt-3 !text-jade-dark !ring-[1.5px] !ring-jade hover:!bg-jade-soft/50"
          >
            Back to the countdown
          </Button>
        )}
      </div>

      {c.game}
    </section>
  );
}

/**
 * The rarity as an ink stamp on the print's corner, as if the photo had been graded: a double border
 * and the plane mark in the tier colour, the tier name in its darker ink.
 */
function RarityStamp({ tier }: { tier: RarityTier }) {
  const ink = TIER_INK[tier];
  return (
    <div
      data-stamp
      className="pointer-events-none absolute bottom-3 left-3 -rotate-[7deg] border-2 bg-white/90 px-2.5 pb-1 pt-0.5 text-center"
      style={{ borderColor: ink, color: ink, outline: `1px solid ${ink}`, outlineOffset: 2 }}
    >
      <span className="block font-mono text-[9px] uppercase leading-tight tracking-[0.08em]">Rarity</span>
      <span className="flex items-center gap-1.5 font-mono text-base uppercase leading-tight tracking-[0.05em]">
        <svg viewBox="0 0 24 24" className="size-3.5 shrink-0 rotate-45" style={{ fill: TIER_HEX[tier] }} aria-hidden>
          <path d={PLANE_PATH} />
        </svg>
        {TIER_LABEL[tier]}
      </span>
    </div>
  );
}

/** One short line for why this plane can't be caught right now (under the "back" button). */
function shortStatus(status: string, startsIn: number | null | undefined, label: string) {
  if (status === 'out-of-range') return 'This one is outside your zones';
  if (status === 'caught') return "You've caught this one today";
  if (status === 'escaped') return 'This one got away';
  if (status === 'settling') return `Its zone starts catching in ${startsIn} min`;
  return label;
}

/** A figure in the departure-board font with its unit: "Altitude 38,000 FT". */
function Fact({ label, value, unit, note }: { label: string; value: string | null; unit?: string; note?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="mt-1">
        {value != null ? <FlightData text={value} unit={unit} /> : <span className="text-ink-muted">Unknown</span>}
      </dd>
      {note && <dd className="mt-1 truncate text-sm text-ink-faint">{note}</dd>}
    </div>
  );
}
