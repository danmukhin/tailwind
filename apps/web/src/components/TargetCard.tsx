import { ZONE_SETTLE_MS, type NearbyAircraft } from '@tw/shared';
import { GAME_INFO, gameFor, gameSummary } from '../games/index.ts';
import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ArrowLeft, RotateCw } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CatchTicket, CaughtTicket, OutOfRangeTicket } from './CatchTicket.tsx';
import { useCatches } from '../lib/catches.ts';
import { useCatch } from '../lib/useCatch.tsx';
import { Button } from './Button.tsx';
import { CardHand, type HandCard } from './CardHand.tsx';
import { liveMetrics, PlaneCard } from './PlaneCard.tsx';
import { planeRibbons } from '../lib/ribbons.ts';

interface TargetCardProps {
  plane: NearbyAircraft;
  /** The planes you can flip between (in your zones), shown as a hand of small cards. */
  queue: HandCard[];
  /** The plane pointed at on the radar or in the hand (they ring and lift together). */
  hovered?: string | null;
  onHover?: (hex: string | null) => void;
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
  /** Shown straight on the map: short notes get a white backing so they read over the streets. */
  onMap?: boolean;
}

/** The featured plane: the hand of planes in your zones, the plane as a trading card, and Catch. */
export function TargetCard({ plane, queue, hovered, onHover, onPick, direction, onEngage, backToZones, onShowCountdown, onMap }: TargetCardProps) {
  const note = onMap ? 'mx-auto w-fit max-w-full rounded-[3px] bg-white px-2.5 py-1 ' : '';
  const c = useCatch(plane);
  const caught = c.status === 'caught' || c.status === 'just-caught';
  // How many of this type are in your Hangar (the Hangar collects aircraft types).
  const catches = useCatches();
  const inHangar = plane.typeCode == null ? 0 : catches.filter((x) => x.typeCode === plane.typeCode).length;
  // What's special about it (NEW TYPE, CAUGHT, …): bookmark tabs on the card.
  const ribbons = useMemo(() => planeRibbons(plane, catches, caught), [plane, catches, caught]);
  // Face up for every new plane.
  const [flipped, setFlipped] = useState(false);
  useEffect(() => setFlipped(false), [plane.hex]);
  const navigate = useNavigate();
  const rootRef = useRef<HTMLElement>(null);
  const swipe = useRef<number | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const ticketRef = useRef<HTMLDivElement>(null);

  // Phones: when the Catch ticket is scrolled out of sight, a copy floats above the tab bar, so the
  // catch is always one thumb away (2026-12-13 mobile redesign). Not on the map, which has no scroll.
  const [ticketHidden, setTicketHidden] = useState(false);
  useEffect(() => {
    const el = ticketRef.current;
    if (!el || onMap) return;
    const io = new IntersectionObserver(([e]) => setTicketHidden(!e!.isIntersecting), { rootMargin: '0px 0px -72px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [onMap]);

  // A two-finger sideways swipe on a trackpad turns the card over too: once per swipe (the swipe's
  // own momentum keeps sending scroll events for a moment, so wait for a pause before the next).
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    let sum = 0;
    let done = false;
    let pause = 0;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; // up and down still scrolls the page
      e.preventDefault();
      window.clearTimeout(pause);
      pause = window.setTimeout(() => ((sum = 0), (done = false)), 250);
      if (done) return;
      sum += e.deltaX;
      if (Math.abs(sum) > 50) {
        done = true;
        setFlipped((f) => !f);
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      window.clearTimeout(pause);
    };
  }, []);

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
        ).from('[data-flip-zoom]', { scale: 1.12, xPercent: direction * 6, duration: 0.8 }, 0);
      } else {
        tl.from('[data-flip-photo]', { opacity: 0, duration: 0.35 });
      }
      tl.from('[data-flip-text]', { x: direction * 22, y: direction ? 0 : 8, opacity: 0, duration: 0.45, stagger: 0.05 }, 0.12);
    },
    { scope: rootRef },
  );

  return (
    <section ref={rootRef} data-link-hover className="flex min-w-0 flex-col lg:self-center" aria-label="Selected plane">
      {/* The other planes in your zones, as a hand of small cards to pick from */}
      {queue.length > 1 && (
        <div className="mb-4">
          <CardHand cards={queue} selected={plane.hex} onPick={onPick} hovered={hovered} onHover={onHover} />
        </div>
      )}

      {/* The plane as a trading card (components/PlaneCard.tsx). Swipe it sideways (a finger, a
          mouse drag or two fingers on a trackpad), click or tap it to turn it over; the hand above
          picks another plane. From the keyboard, a hidden "Turn over" button appears when tabbed to. */}
      <div
        ref={cardRef}
        data-main-card
        className="cursor-pointer touch-pan-y"
        onPointerDown={(e) => (swipe.current = e.clientX)}
        onPointerUp={(e) => {
          if (swipe.current == null) return;
          const dx = e.clientX - swipe.current;
          swipe.current = null;
          if (Math.abs(dx) > 40 || (Math.abs(dx) < 8 && !(e.target as HTMLElement).closest('button'))) setFlipped((f) => !f);
        }}
      >
        <PlaneCard
          plane={plane}
          metrics={liveMetrics(plane)}
          flipped={flipped}
          inHangar={inHangar}
          ribbons={ribbons}
          photoAction={
            <button
              type="button"
              onClick={() => navigate(`/ride/${plane.hex}`)}
              onPointerDown={(e) => e.stopPropagation()}
              className="rounded-[3px] bg-white/90 px-2 py-1 text-xs font-semibold text-ink transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-jade-dark"
            >
              Ride along in 3D
            </button>
          }
        />
      </div>
      <div className="flex justify-center">
        <Button
          size="sm"
          variant="ghost"
          icon={RotateCw}
          onClick={() => setFlipped((f) => !f)}
          aria-pressed={flipped}
          className="sr-only focus-visible:not-sr-only focus-visible:mt-3"
        >
          {flipped ? 'Turn back over' : 'Turn over'}
        </Button>
      </div>

      <div ref={ticketRef} data-tour="target" data-flip-text className="mx-auto mt-6 w-full max-w-[340px]">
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
            <p className={`${note}mt-2 text-center font-mono text-xs uppercase tracking-wide text-ink-muted`}>
              {GAME_INFO[gameFor(plane.hex)].name} · {gameSummary(gameFor(plane.hex), plane.tier)}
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
          <p className={`${note}animate-rise font-display text-2xl font-semibold`}>Caught, +{c.justCaught} XP</p>
        ) : c.status === 'caught' ? (
          <CaughtTicket xp={catches.find((x) => x.hex === plane.hex && new Date(x.caughtAt).toDateString() === new Date().toDateString())?.xp ?? null} />
        ) : c.status === 'out-of-range' ? (
          // Where Catch would be: the ticket, greyed, and the way to change that.
          <>
            <OutOfRangeTicket />
          </>
        ) : (
          <p className={`${note}text-center text-sm text-ink-muted`}>
            {c.status === 'settling'
                ? `It's in one of your zones, but that zone was just placed or moved. It starts catching in ${c.startsIn} min (zones settle for ${ZONE_SETTLE_MS / 60_000} minutes so they can't chase planes).`
                : c.status === 'escaped'
                  ? 'Got away. Try again after it leaves your zone and comes back.'
                  : c.label}
          </p>
        )}
        {/* In a portal: the card's entrance animation leaves a transform here, which would pin a
            fixed element to the card instead of the screen. */}
        {c.status === 'ready' && ticketHidden && !onMap && createPortal(
          <div className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 animate-rise rounded-lg shadow-float md:hidden">
            <CatchTicket
              tier={plane.tier}
              typeCode={plane.typeCode}
              xp={c.reward.xp}
              onClick={() => {
                onEngage?.();
                c.start();
              }}
            />
          </div>,
          document.body,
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
    </section>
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
