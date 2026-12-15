import { haversineKm, RARITY_TIERS, ZONE_RADIUS_KM, type NearbyAircraft } from '@tw/shared';
import { X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { Button, buttonClass } from '../components/Button.tsx';
import { PilotNameForm } from '../components/PilotNameForm.tsx';
import { nextUnlock } from '../components/LevelLadder.tsx';
import { StateTag } from '../components/StateTag.tsx';
import { NextPlaneBoard } from '../components/NextPlaneBoard.tsx';
import { CountdownLink } from '../components/CountdownLink.tsx';
import { Radar } from '../components/Radar.tsx';
import { TargetCard } from '../components/TargetCard.tsx';
import { SkyList } from '../components/SkyList.tsx';
import { useLive, useStats } from '../lib/api.ts';
import { fmtKm, TIER_HEX, TIER_LABEL, TIER_RANK } from '../lib/format.ts';
import { useReleaseEscapes } from '../lib/escapes.ts';
import { useSmoothScroll } from '../lib/smoothScroll.ts';
import { useCaughtToday } from '../lib/catches.ts';
import { useNextIntoZones } from '../lib/alerts.tsx';
import { useSpot, WAITING_HINT } from '../lib/spot.tsx';
import { isActive, useZones } from '../lib/zones.ts';
import { ZonesAway } from '../components/ZonesAway.tsx';
import { useMedia } from '../lib/useMedia.ts';

/** The close-up scope range, and the distance the traffic list covers. */
const RADIUS_KM = 60;

/** Radar radii you can pick, closest first; "ALL" (fits every zone) joins them when it's farther. */
const RANGE_STEPS = [25, 60, 120] as const;

/** A scope range that fits everything out to `km`, in thirds that make round ring labels. */
function rangeFor(km: number) {
  const third = [20, 25, 50, 75, 100, 150, 200].find((s) => s * 3 >= km) ?? 200;
  return third * 3;
}

export function NearbyPage() {
  const { spot, status, slow, locate, locError } = useSpot();
  const zoneState = useZones().data;
  // Zones left outside your coverage after a move are drawn like settling ones: not catching.
  const zones = (zoneState?.zones ?? []).map((z, i) => ({ ...z, active: isActive(z) && z.inCoverage, label: String(i + 1) }));
  // The scope opens on every zone you've placed; the range readout under it zooms to 25/60/120 km.
  // (Zones left behind after a move don't count: they'd zoom the scope out to another city.)
  const farthest = spot ? Math.max(0, ...zones.filter((z) => z.inCoverage).map((z) => haversineKm(spot.lat, spot.lon, z.lat, z.lon) + z.radiusKm)) : 0;
  const zonesRange = rangeFor(farthest * 1.05);
  const [range, setRange] = useState<number | 'all'>('all');
  const allKm = zonesRange > RANGE_STEPS[2] ? zonesRange : null;
  // Opens on the radius that fits every zone: ALL when they're far, else the step that covers them.
  const scopeKm = range === 'all' ? (allKm ?? RANGE_STEPS.find((s) => s >= zonesRange) ?? RADIUS_KM) : range;
  // Always fetch out to your farthest zone, so zooming in never hides a plane you could catch.
  const live = useLive(spot?.lat ?? 0, spot?.lon ?? 0, Math.max(zonesRange, RADIUS_KM, scopeKm), spot != null);
  const stats = useStats();
  const [targetHex, setTargetHex] = useState<string | null>(null);
  // The plane pointed at, on the radar or in the hand of cards: both show it.
  const [hoverHex, setHoverHex] = useState<string | null>(null);
  const [flipDir, setFlipDir] = useState<1 | -1 | 0>(0);
  // The plane the countdown is waiting for (nothing in your zones), marked on the radar.
  const [watch, setWatch] = useState<{ hex: string; arriveAt: number } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scopeRef = useRef<HTMLDivElement>(null);
  const targetColRef = useRef<HTMLDivElement>(null);
  const pairRef = useRef<HTMLDivElement>(null);
  // Phones put the plane first: the radar shrinks to a corner thumbnail that opens full screen.
  // Desktop and wide tablets keep the big scope beside the card.
  const phone = !useMedia('(min-width: 768px)');
  const [radarOpen, setRadarOpen] = useState(false);
  useCentreOn(scopeRef, targetColRef, phone);

  const planes = live.data?.aircraft ?? [];
  useReleaseEscapes(planes);
  const caughtSet = useCaughtToday();
  // Planes you can catch now, and every plane in your zones (caught ones too, after the rest):
  // caught planes stay in the list while they're overhead, so the countdown only shows when
  // your zones are really empty.
  const inRange = useMemo(() => planes.filter((p) => p.catchable && !caughtSet.has(p.hex)).sort(byRarityThenDistance), [planes, caughtSet]);
  const zonePlanes = useMemo(
    () => [...inRange, ...planes.filter((p) => p.catchable && caughtSet.has(p.hex)).sort(byRarityThenDistance)],
    [inRange, planes, caughtSet],
  );
  // The list and counts stay close by: within 60 km, plus anything inside one of your zones.
  const airborne = planes.filter((p) => !p.onGround && (p.distanceKm <= RADIUS_KM || p.catchable));
  useSmoothScroll(scrollRef, spot != null, [airborne.length]);

  // The target: what you picked, else the best plane in range. Nothing in range: a countdown instead.
  // Nothing picked: the best plane in your zones, held while it stays in them, so the card doesn't
  // swap every time two planes trade places by distance (that also rebuilt the hand of cards and
  // threw it back to its first page, 2026-12-15). A rarer plane flying in still takes over.
  const autoRef = useRef<string | null>(null);
  const held = zonePlanes.find((p) => p.hex === autoRef.current);
  const best = zonePlanes[0];
  const auto = held && !(best && TIER_RANK[best.tier] > TIER_RANK[held.tier]) && !caughtSet.has(held.hex) ? held : best;
  autoRef.current = auto?.hex ?? null;
  const target = planes.find((p) => p.hex === targetHex) ?? auto ?? null;
  // Forecasts feed the countdown (zones empty) and the list's SOON rows.
  const nextQuery = useNextIntoZones(true);
  // Includes planes the forecast already sees inside (etaS 0): the live positions can be a few
  // seconds behind, so the countdown holds on them until the card takes over.
  const upcoming = (nextQuery.data?.alerts ?? []).filter((a) => !caughtSet.has(a.hex));
  // The list's SOON rows: still on their way (planes already inside are under NOW), soonest first.
  const soon = upcoming
    .filter((a) => a.etaS > 0 && !zonePlanes.some((p) => p.hex === a.hex))
    .sort((a, b) => a.seenAt + a.etaS * 1000 - (b.seenAt + b.etaS * 1000))
    .slice(0, 5);
  const inZones = target != null && zonePlanes.some((p) => p.hex === target.hex);
  const cycle = zonePlanes.length > 1 && inZones ? zonePlanes : [];
  const idx = target ? cycle.findIndex((p) => p.hex === target.hex) : -1;
  // Looking at a plane outside your zones: a way back to the ones in them.
  const backToZones = !inZones && zonePlanes.length > 0 ? { count: zonePlanes.length, go: () => (setFlipDir(-1), setTargetHex(zonePlanes[0]!.hex)) } : undefined;
  const step = (d: 1 | -1) => {
    if (backToZones) return backToZones.go();
    if (cycle.length < 2) return;
    setFlipDir(d);
    setTargetHex(cycle[(idx + d + cycle.length) % cycle.length]!.hex);
  };
  /** Pick from the tags: flip in the direction of where it sits in the queue. */
  const pickInQueue = (hex: string) => {
    const j = cycle.findIndex((p) => p.hex === hex);
    setFlipDir(j > idx ? 1 : -1);
    setTargetHex(hex);
  };
  // The plane you were looking at flies out of your zones: move on to one you can still catch.
  // Only when it left on its own (not caught, not a plane you picked from outside your zones),
  // and never while a catch game or another dialog is open.
  const lastInZone = useRef<string | null>(null);
  useEffect(() => {
    if (!target) return;
    if (inZones) {
      lastInZone.current = target.hex;
      return;
    }
    if (lastInZone.current !== target.hex || !zonePlanes.length) return;
    if (document.querySelector('[role=dialog]')) return;
    lastInZone.current = null;
    setFlipDir(1);
    setTargetHex(zonePlanes[0]!.hex);
  }, [target, inZones, zonePlanes]);

  const stepRef = useRef(step);
  stepRef.current = step;
  // ← → flip between planes in your zones (not while typing or while a game is open).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const el = document.activeElement;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || document.querySelector('[role=dialog]')) return;
      stepRef.current(e.key === 'ArrowRight' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);


  const pick = (hex: string) => {
    setFlipDir(0);
    setTargetHex(hex);
    setRadarOpen(false);
    document.getElementById('scope-top')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // No location yet: say so plainly and offer the two real ways to get one.
  if (!spot) {
    return (
      <div className="h-full overflow-y-auto">
        <div className="page">
          <h1 className="text-4xl leading-tight lg:text-5xl">{status === 'locating' ? 'Finding your location…' : 'Where are you spotting from?'}</h1>
          <p className="mt-4 max-w-lg text-ink-muted">
            Tailwind centers the scope on where you are, and your first detection zone goes around it. Your location is rounded to
            about 1 km and only used for that.
          </p>
          {/* New here (e.g. a friend's invite link): name yourself first, it's what the leaderboard shows */}
          <div className="mt-8 max-w-md border-y border-cloud-200 py-5">
            <PilotNameForm />
          </div>
          {/* The buttons stay while locating: the browser may wait on a prompt indefinitely. */}
          <div aria-live="polite">
            {status === 'locating'
              ? slow && <p className="mt-4 max-w-2xl">{WAITING_HINT}</p>
              : locError && <p className="mt-4 max-w-2xl">{locError}</p>}
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button onClick={() => void locate()} loading={status === 'locating'}>
              Use my location
            </Button>
            <Link to="/map?home=pick" className={buttonClass('secondary')}>
              Pick my home on the map
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={scrollRef} className="h-full overflow-y-auto overscroll-contain">
      <div id="scope-top" className="page">
        <Notice live={live} />

        {/* The heading sits above both columns, so the card centres on the radar itself. */}
        <div className="mt-1 sm:mt-8">
          <div className="flex items-start gap-4">
            <div className="min-w-0 flex-1">
              <h1 className="text-[2rem] leading-none md:text-4xl lg:text-5xl">{spot.source === 'gps' ? 'Above you' : 'Above your home'}</h1>
              <ZoneStatus active={zones.filter((z) => z.active).length} allowed={zoneState?.allowed ?? null} placed={zones.filter((z) => z.inCoverage).length} catchable={inRange.length} caught={zonePlanes.length - inRange.length} />
            </div>
            {phone && (
              <button
                type="button"
                onClick={() => setRadarOpen(true)}
                aria-label="Open the radar"
                className="flex shrink-0 flex-col items-center gap-1 rounded-lg transition-transform duration-100 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-jade-dark"
              >
                <span className="block size-[76px]">
                  <Radar compact planes={planes} center={spot} radiusKm={scopeKm} selected={target?.hex ?? watch?.hex} zones={zones} watch={target ? null : watch} />
                </span>
                <span className="font-mono text-[10px] uppercase tracking-wider text-jade-dark">Radar</span>
              </button>
            )}
          </div>
          <ZonesAway className="mt-4 max-w-md" />
        </div>

        {/* The second row is 1fr so the target column (which spans both rows) never stretches the
            radar's row and pushes the range readout down. */}
        <div ref={pairRef} className="relative mt-2 grid md:mt-6 grid-cols-[minmax(0,1fr)] gap-x-14 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
          {/* The scope (phones open it full screen from the corner thumbnail instead) */}
          {!phone && (
            <>
              <section aria-label="Radar" className="lg:col-start-1 lg:row-start-1">
                <div ref={scopeRef} data-tour="scope" data-link-hover className="aspect-square w-full max-w-[540px]">
                  <Radar planes={planes} center={spot} radiusKm={scopeKm} selected={target?.hex ?? watch?.hex} onSelect={pick} hovered={hoverHex} onHover={setHoverHex} zones={zones} watch={target ? null : watch} />
                </div>
              </section>
              <div className="lg:col-start-1 lg:row-start-2">
                <RangeReadout steps={RANGE_STEPS} allKm={allKm} value={scopeKm} onChange={(km) => setRange(km === allKm ? 'all' : km)} />
              </div>
            </>
          )}

          {/* Target: the big card's middle sits level with the radar's middle (useCentreOn), with
              the hand of cards above it and the catch button below, free to run past the radar. */}
          <div ref={targetColRef} className="relative min-w-0 md:mt-12 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0 lg:self-start">
            {target ? (
              <TargetCard
                key={target.hex}
                plane={target}
                queue={cycle.map((p) => ({ ...p, caught: caughtSet.has(p.hex) }))}
                onPick={pickInQueue}
                hovered={hoverHex}
                onHover={setHoverHex}
                direction={flipDir}
                backToZones={backToZones}
                // Pin it: a rarer plane flying in mid-catch mustn't swap the target and close the game.
                onEngage={() => setTargetHex(target.hex)}
                onShowCountdown={zonePlanes.length === 0 ? () => setTargetHex(null) : undefined}
              />
            ) : (
              <NextPlaneBoard upcoming={upcoming} loading={live.isLoading} onNext={setWatch} />
            )}
          </div>
          {/* Countdown only: a line from its plane on the scope to its tag (none for the card) */}
          {!target && <CountdownLink container={pairRef} />}
        </div>

        {/* Everything around you as one list, in time order: now, soon, nearby */}
        <section className="mt-12 sm:mt-16">
          {/* Same size as "Above you" at the top of the page */}
          <h2 data-reveal className="text-4xl leading-none lg:text-5xl">
            Around you
          </h2>
          <div className="mt-5">
            <SkyList
              soon={soon}
              nearby={airborne.filter((p) => !p.catchable && !soon.some((a) => a.hex === p.hex))}
              planes={planes}
              zoneLabel={(id) => {
                const i = zones.findIndex((z) => z.id === id);
                return i === -1 ? 'YOUR ZONE' : `ZONE ${i + 1}`;
              }}
              targetHex={target?.hex ?? null}
              onPick={pick}
            />
          </div>
        </section>
      </div>

      {phone && radarOpen && (
        <RadarSheet onClose={() => setRadarOpen(false)}>
          <div className="mx-auto aspect-square w-full max-w-[540px]">
            <Radar planes={planes} center={spot} radiusKm={scopeKm} selected={target?.hex ?? watch?.hex} onSelect={pick} zones={zones} watch={target ? null : watch} />
          </div>
          <RangeReadout steps={RANGE_STEPS} allKm={allKm} value={scopeKm} onChange={(km) => setRange(km === allKm ? 'all' : km)} />
        </RadarSheet>
      )}
    </div>
  );
}

/** Phones: the radar full screen, over everything. Tap a plane to pick it; × or Escape closes. */
function RadarSheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Radar" className="fixed inset-0 z-50 flex animate-rise flex-col bg-cloud pt-[env(safe-area-inset-top)]">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-cloud-200 pl-5 pr-2">
        <h2 className="text-2xl leading-none">Radar</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close the radar"
          className="grid size-11 place-items-center rounded-full text-ink transition-transform duration-100 active:scale-95 active:bg-cloud-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-jade-dark"
        >
          <X className="size-6" aria-hidden />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto overscroll-contain px-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <p className="mt-4 text-center text-ink-muted">Tap a plane to see its card.</p>
        <div className="mt-3">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * One line under the heading: how many you can catch, in the departure-board font, and a link to your zones.
 * A second line only when something needs you: a new zone to place, or zones still settling.
 */
function ZoneStatus({ active, allowed, placed, catchable, caught }: { active: number; allowed: number | null; placed: number; catchable: number; caught: number }) {
  if (allowed == null) return null;
  const settling = placed - active;
  const zonesLink = (
    <Link to="/map?zones=1" className="text-ink hover:text-jade-dark">
      {active > 0 ? `your ${active} ${active === 1 ? 'zone' : 'zones'}` : 'your zones'}
    </Link>
  );
  return (
    <div data-tour="zone-status" className="mt-4">
      {catchable > 0 ? (
        <p className="text-xl text-ink-muted">
          <strong className="font-semibold text-jade">
            {catchable} {catchable === 1 ? 'plane' : 'planes'}
          </strong>{' '}
          to catch in {zonesLink}
        </p>
      ) : (
        <p className="text-xl text-ink-muted">{caught > 0 ? <>You've caught everything in {zonesLink}.</> : <>Nothing in {zonesLink} right now.</>}</p>
      )}
      {settling > 0 && (
        <p className="mt-2 text-sm">
          <StateTag state="pending">
            {settling} {settling === 1 ? 'zone' : 'zones'} settling
          </StateTag>
        </p>
      )}
    </div>
  );
}

function byRarityThenDistance(a: NearbyAircraft, b: NearbyAircraft) {
  return TIER_RANK[b.tier] - TIER_RANK[a.tier] || a.distanceKm - b.distanceKm;
}

/**
 * The radar's radius as a flight-data readout: "RANGE 25 · 60 · 120 · ALL". The one showing is ink
 * with its unit; tap another to zoom. ALL fits every zone you've placed.
 */
function RangeReadout({
  steps,
  allKm,
  value,
  onChange,
}: {
  steps: readonly number[];
  allKm: number | null;
  value: number;
  onChange: (km: number) => void;
}) {
  const opts = [...steps.map((km) => ({ km, text: String(km) })), ...(allKm != null ? [{ km: allKm, text: 'ALL' }] : [])];
  return (
    <div role="radiogroup" aria-label="Radar range" className="mt-1 flex max-w-[540px] items-baseline justify-center gap-1 font-mono text-sm sm:mt-3 sm:gap-2.5">
      <span className="text-ink-faint" aria-hidden>
        RANGE
      </span>
      {opts.map((o, i) => {
        const on = o.km === value;
        return (
          <span key={o.text} className="contents">
            {i > 0 && (
              <span className="text-cloud-300" aria-hidden>
                ·
              </span>
            )}
            <button
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={o.text === 'ALL' ? `All zones, ${o.km} km` : `${o.km} km`}
              onClick={() => onChange(o.km)}
              className={`rounded-sm px-2 py-3 transition-colors active:bg-cloud-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-jade-dark sm:px-0.5 sm:py-0 ${on ? 'text-ink' : 'text-ink-faint hover:text-ink'}`}
            >
              {o.text}
              {on && o.text !== 'ALL' && ' KM'}
            </button>
          </span>
        );
      })}
    </div>
  );
}

/** A figure with its label beside it, read as a short phrase: "1 in catch range". */
function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-baseline gap-2">
      <dt className="order-2 text-ink-muted">{label}</dt>
      <dd className="tabular order-1 font-display text-3xl font-semibold leading-none">{value.toLocaleString()}</dd>
    </div>
  );
}

function Notice({ live }: { live: ReturnType<typeof useLive> }) {
  const line = 'mt-4 text-ink';
  if (live.isError) return <p className={line}>The Tailwind server isn't responding. Run <code>npm.cmd run dev</code>.</p>;
  if (live.data && !live.data.collectorOnline) {
    return <p className={line}>No live traffic. The collector isn't running; start it with <code>npm.cmd run dev</code>.</p>;
  }
  return null;
}

/**
 * On wide screens, shift the target column so the big plane card (or, with no card, the whole
 * column) is centred on the radar. Re-measures whenever either one changes size, so the hand of
 * cards appearing above the card or the catch button below it never pulls it off centre.
 */
function useCentreOn(scopeRef: RefObject<HTMLDivElement | null>, colRef: RefObject<HTMLDivElement | null>, phone: boolean) {
  useEffect(() => {
    const scope = scopeRef.current;
    const col = colRef.current;
    if (!scope || !col) return;
    const wide = window.matchMedia('(min-width: 1024px)');
    const place = () => {
      if (!wide.matches) {
        col.style.marginTop = '';
        return;
      }
      const card = col.querySelector<HTMLElement>('[data-main-card]');
      // Offsets, not bounding boxes, so the card's entrance and flip transforms don't count.
      let mid = col.offsetHeight / 2;
      if (card) {
        let top = 0;
        for (let el: HTMLElement | null = card; el && el !== col; el = el.offsetParent as HTMLElement | null) top += el.offsetTop;
        mid = top + card.offsetHeight / 2;
      }
      const colTop = col.offsetTop - (parseFloat(col.style.marginTop) || 0);
      col.style.marginTop = `${Math.round(scope.offsetTop + scope.offsetHeight / 2 - colTop - mid)}px`;
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(scope);
    ro.observe(col);
    // The card can be swapped for another plane without the column changing size.
    const mo = new MutationObserver(place);
    mo.observe(col, { childList: true, subtree: true });
    wide.addEventListener('change', place);
    return () => {
      ro.disconnect();
      mo.disconnect();
      wide.removeEventListener('change', place);
      col.style.marginTop = '';
    };
  }, [scopeRef, colRef, phone]);
}
