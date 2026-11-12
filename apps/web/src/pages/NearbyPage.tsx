import { haversineKm, RARITY_TIERS, ZONE_RADIUS_KM, type NearbyAircraft } from '@tw/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Button, buttonClass, Segmented } from '../components/Button.tsx';
import { ActiveBoosts, GoalsStrip } from '../components/GoalsStrip.tsx';
import { HomeStatus } from '../components/HomeStatus.tsx';
import { PilotNameForm } from '../components/PilotNameForm.tsx';
import { InfoTip } from '../components/InfoTip.tsx';
import { nextUnlock } from '../components/LevelLadder.tsx';
import { StateTag } from '../components/StateTag.tsx';
import { IncomingList } from '../components/IncomingList.tsx';
import { Radar } from '../components/Radar.tsx';
import { TargetCard } from '../components/TargetCard.tsx';
import { TargetLink } from '../components/TargetLink.tsx';
import { TrafficTable } from '../components/TrafficTable.tsx';
import { useLive, useStats } from '../lib/api.ts';
import { fmtKm, TIER_HEX, TIER_LABEL, TIER_RANK } from '../lib/format.ts';
import { useReleaseEscapes } from '../lib/escapes.ts';
import { useSmoothScroll } from '../lib/smoothScroll.ts';
import { useCaughtToday } from '../lib/catches.ts';
import { useSpot } from '../lib/spot.tsx';
import { usePageTour } from '../lib/tour.tsx';
import { RADAR_TOUR } from '../lib/tours.ts';
import { isActive, useZones } from '../lib/zones.ts';

/** The close-up scope range, and the distance the traffic list covers. */
const RADIUS_KM = 60;

/** A scope range that fits everything out to `km`, in thirds that make round ring labels. */
function rangeFor(km: number) {
  const third = [20, 25, 50, 75, 100, 150, 200].find((s) => s * 3 >= km) ?? 200;
  return third * 3;
}

export function NearbyPage() {
  const { spot, status, locate } = useSpot();
  const zoneState = useZones().data;
  // Zones left outside your coverage after a move are drawn like settling ones: not catching.
  const zones = (zoneState?.zones ?? []).map((z, i) => ({ ...z, active: isActive(z) && z.inCoverage, label: String(i + 1) }));
  // The scope zooms out to show every zone you've placed; "Close up" goes back to 60 km.
  const farthest = spot ? Math.max(0, ...zones.map((z) => haversineKm(spot.lat, spot.lon, z.lat, z.lon) + z.radiusKm)) : 0;
  const zonesRange = rangeFor(farthest * 1.05);
  const [rangeMode, setRangeMode] = useState<'zones' | 'near'>('zones');
  const scopeKm = rangeMode === 'zones' && zonesRange > RADIUS_KM ? zonesRange : RADIUS_KM;
  const live = useLive(spot?.lat ?? 0, spot?.lon ?? 0, scopeKm, spot != null);
  const stats = useStats();
  const [targetHex, setTargetHex] = useState<string | null>(null);
  const [flipDir, setFlipDir] = useState<1 | -1 | 0>(0);
  const pairRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  usePageTour('radar', RADAR_TOUR, spot != null);

  const planes = live.data?.aircraft ?? [];
  useReleaseEscapes(planes);
  const caughtSet = useCaughtToday();
  const inRange = useMemo(() => planes.filter((p) => p.catchable && !caughtSet.has(p.hex)).sort(byRarityThenDistance), [planes, caughtSet]);
  // The list and counts stay close by: within 60 km, plus anything inside one of your zones.
  const airborne = planes.filter((p) => !p.onGround && (p.distanceKm <= RADIUS_KM || p.catchable));
  useSmoothScroll(scrollRef, spot != null, [airborne.length]);
  const grounded = planes.filter((p) => p.onGround && p.distanceKm <= RADIUS_KM).length;

  // The target: what you picked, else the best plane in range, else the closest airborne one.
  const target = planes.find((p) => p.hex === targetHex) ?? inRange[0] ?? airborne[0] ?? null;
  const cycle = inRange.length > 1 && target && inRange.some((p) => p.hex === target.hex) ? inRange : [];
  const idx = target ? cycle.findIndex((p) => p.hex === target.hex) : -1;
  const step = (d: 1 | -1) => {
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
    document.getElementById('scope-top')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // No location yet: say so plainly and offer the two real ways to get one.
  if (!spot) {
    return (
      <div className="h-full overflow-y-auto">
        <div className="mx-auto max-w-2xl px-4 pb-20 pt-16 lg:px-8">
          <h1 className="text-4xl leading-tight lg:text-5xl">{status === 'locating' ? 'Finding your location…' : 'Where are you spotting from?'}</h1>
          <p className="mt-4 max-w-lg text-ink-muted">
            Tailwind centers the scope on where you are, and your first detection zone goes around it. Your location is rounded to
            about 1 km and only used for that.
          </p>
          {/* New here (e.g. a friend's invite link): name yourself first, it's what the leaderboard shows */}
          <div className="mt-8 max-w-md border-y border-cloud-200 py-5">
            <PilotNameForm />
          </div>
          {status !== 'locating' && (
            <>
              {status === 'denied' && (
                <p className="mt-4 border-l-2 border-tier-epic pl-3">
                  Location permission is blocked. Allow it for this site in your browser's address bar, then try again, or pick your home on the
                  map instead.
                </p>
              )}
              <div className="mt-6 flex flex-wrap gap-3">
                <Button onClick={locate}>Use my location</Button>
                <Link to="/map?home=pick" className={buttonClass('secondary')}>
                  Pick my home on the map
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div ref={scrollRef} className="h-full overflow-y-auto overscroll-contain">
      <div id="scope-top" className="mx-auto max-w-7xl px-4 pb-20 pt-6 lg:px-8">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <div data-tour="home-status">
            <HomeStatus />
          </div>
          <LiveStatus generatedAt={live.data?.generatedAt ?? null} fetchedAt={live.dataUpdatedAt} online={!live.isError && live.data?.collectorOnline !== false} />
        </div>

        <Notice live={live} />
        <GoalsStrip />

        <div ref={pairRef} className="relative mt-8 grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          {/* The scope */}
          <section aria-label="Radar">
            <h1 className="text-4xl leading-none lg:text-5xl">{spot.source === 'gps' ? 'Above you' : 'Above your home'}</h1>
            <ZoneStatus active={zones.filter((z) => z.active).length} allowed={zoneState?.allowed ?? null} placed={zones.length} xp={zoneState?.verifiedXp ?? null} />
            <ActiveBoosts />
            <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-3">
              <Count label="catchable in your zones" value={inRange.length} />
              <Count label={`airborne within ${RADIUS_KM} km`} value={airborne.length} />
              <Count label="seen today" value={stats.data?.sightingsToday ?? 0} />
            </dl>

            <div data-tour="scope" data-link-hover className="mt-6 aspect-square w-full max-w-[540px]">
              <Radar planes={planes} center={spot} radiusKm={scopeKm} selected={target?.hex} onSelect={pick} zones={zones} />
            </div>
            {zonesRange > RADIUS_KM && (
              <div className="mt-3">
                <Segmented
                  label="Scope range"
                  size="sm"
                  value={rangeMode}
                  onChange={setRangeMode}
                  options={[
                    { value: 'zones', label: `All zones (${zonesRange} km)` },
                    { value: 'near', label: `Close up (${RADIUS_KM} km)` },
                  ]}
                />
              </div>
            )}

            <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-muted">
              {RARITY_TIERS.map((t) => (
                <li key={t} className="flex items-center gap-1.5">
                  <span className="size-2 rounded-[2px]" style={{ backgroundColor: TIER_HEX[t] }} aria-hidden />
                  {TIER_LABEL[t]}
                </li>
              ))}
              <li className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full border-2 border-coral" aria-hidden />
                Your zones ({ZONE_RADIUS_KM} km)
              </li>
            </ul>
          </section>

          {/* Target */}
          {target ? (
            <TargetCard
              key={target.hex}
              plane={target}
              queue={cycle.map((p) => ({ hex: p.hex, callsign: p.callsign }))}
              onPick={pickInQueue}
              direction={flipDir}
              // Pin it: a rarer plane flying in mid-catch mustn't swap the target and close the game.
              onEngage={() => setTargetHex(target.hex)}
            />
          ) : (
            <section data-tour="target" className="self-center">
              <p className="font-display text-2xl font-semibold">{live.isLoading ? 'Scanning the sky…' : 'The sky is quiet here right now.'}</p>
              <Link to="/map?zones=1" className={buttonClass('secondary', 'md', 'mt-4')}>
                Manage your zones
              </Link>
            </section>
          )}
          {/* On top of both, so the line reaches the tags */}
          <TargetLink container={pairRef} targetKey={target?.hex ?? null} />
        </div>

        {/* Rare planes on their way in: heading beside the list */}
        <section data-tour="incoming" data-reveal className="mt-16 grid gap-x-14 gap-y-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <div>
            <h2 className="flex items-center gap-1 text-2xl">
              Incoming <InfoTip topic="alerts" />
            </h2>
            <p className="mt-1 max-w-xs text-ink-muted">Rare planes forecast to fly into one of your zones in the next 20 minutes.</p>
          </div>
          <IncomingList />
        </section>

        {/* Traffic list */}
        <section className="mt-16">
          <h2 data-reveal className="text-2xl">Nearby traffic</h2>
          <p className="mt-1 text-ink-muted">
            Airborne within {RADIUS_KM} km, closest first. Pick one to make it your target.
            {grounded > 0 && ` ${grounded} on the ground aren't listed.`}
          </p>
          <div className="mt-5">
            <TrafficTable planes={airborne} targetHex={target?.hex ?? null} onPick={pick} />
          </div>
        </section>
      </div>
    </div>
  );
}

/** One line: are your zones working, and what the next level adds. */
function ZoneStatus({ active, allowed, placed, xp }: { active: number; allowed: number | null; placed: number; xp: number | null }) {
  if (allowed == null) return null;
  const next = xp != null ? nextUnlock(xp) : null;
  return (
    <p data-tour="zone-status" className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
      <span className="inline-flex items-center gap-1">
        <StateTag state={active > 0 ? 'active' : placed > 0 ? 'pending' : 'inactive'}>
          {active} of {allowed} {allowed === 1 ? 'zone' : 'zones'} active
        </StateTag>
        <InfoTip topic="zone" />
      </span>
      {placed < allowed && (
        <Link to="/map?zones=1" className="text-sm font-medium text-coral-dark underline decoration-coral-soft underline-offset-4">
          {allowed - placed} {allowed - placed === 1 ? 'zone' : 'zones'} ready to place
        </Link>
      )}
      <Link to="/map?zones=1" className="text-sm text-ink-muted underline decoration-cloud-300 underline-offset-4 hover:text-ink">
        Manage zones
      </Link>
      {next && (
        <Link to="/hangar#progression" className="text-sm text-ink-muted underline decoration-cloud-300 underline-offset-4 hover:text-ink">
          {next.xpNeeded.toLocaleString()} XP to {next.moreZones ? `zone ${next.zones}` : `${next.reachKm} km reach`}
        </Link>
      )}
    </p>
  );
}

function byRarityThenDistance(a: NearbyAircraft, b: NearbyAircraft) {
  return TIER_RANK[b.tier] - TIER_RANK[a.tier] || a.distanceKm - b.distanceKm;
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

/**
 * When the sky was last read, as a clock time, with a hairline that fills until the next read
 * (every 10 s). Restarts whenever new data lands.
 */
function LiveStatus({ generatedAt, fetchedAt, online }: { generatedAt: number | null; fetchedAt: number; online: boolean }) {
  if (!online) return <p className="text-sm font-medium text-ink">No live data</p>;
  return (
    <div className="text-right" aria-live="off">
      <p className="tabular text-sm text-ink-muted">
        Sky as of{' '}
        <time className="font-medium text-ink" dateTime={generatedAt ? new Date(generatedAt).toISOString() : undefined}>
          {generatedAt ? new Date(generatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' }) : '…'}
        </time>
      </p>
      <div className="ml-auto mt-1 h-px w-full max-w-[9rem] bg-cloud-200" title="Next update" aria-hidden>
        <div key={fetchedAt} className="h-full origin-left bg-ink/50 motion-safe:animate-refill" />
      </div>
    </div>
  );
}

function Notice({ live }: { live: ReturnType<typeof useLive> }) {
  const line = 'mt-4 border-l-2 border-tier-epic pl-3 text-ink';
  if (live.isError) return <p className={line}>The Tailwind server isn't responding. Run <code>npm.cmd run dev</code>.</p>;
  if (live.data && !live.data.collectorOnline) {
    return <p className={line}>No live traffic. The collector isn't running; start it with <code>npm.cmd run dev</code>.</p>;
  }
  return null;
}
