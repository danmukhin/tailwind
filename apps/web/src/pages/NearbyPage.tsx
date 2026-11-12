import { LOW_ALTITUDE_FT, RARITY_TIERS, ZONE_RADIUS_KM, type NearbyAircraft } from '@tw/shared';
import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Button, buttonClass, Segmented } from '../components/Button.tsx';
import { GoalsStrip } from '../components/GoalsStrip.tsx';
import { HomeStatus } from '../components/HomeStatus.tsx';
import { InfoTip } from '../components/InfoTip.tsx';
import { nextUnlock } from '../components/LevelLadder.tsx';
import { StateTag } from '../components/StateTag.tsx';
import { IncomingList } from '../components/IncomingList.tsx';
import { PlaneRow } from '../components/PlaneRow.tsx';
import { Radar } from '../components/Radar.tsx';
import { TargetCard } from '../components/TargetCard.tsx';
import { TargetLink } from '../components/TargetLink.tsx';
import { useLive, useStats } from '../lib/api.ts';
import { fmtKm, TIER_HEX, TIER_LABEL, TIER_RANK } from '../lib/format.ts';
import { useReleaseEscapes } from '../lib/escapes.ts';
import { useGlide } from '../lib/glide.ts';
import { useSpot } from '../lib/spot.tsx';
import { usePageTour } from '../lib/tour.tsx';
import { RADAR_TOUR } from '../lib/tours.ts';
import { isActive, useZones } from '../lib/zones.ts';

const RADIUS_KM = 60;
type Filter = 'airborne' | 'all';

export function NearbyPage() {
  const { spot, status, locate } = useSpot();
  const live = useLive(spot?.lat ?? 0, spot?.lon ?? 0, RADIUS_KM, spot != null);
  const zoneState = useZones().data;
  // Zones left outside your coverage after a move are drawn like settling ones: not catching.
  const zones = (zoneState?.zones ?? []).map((z) => ({ ...z, active: isActive(z) && z.inCoverage }));
  const stats = useStats();
  const [targetHex, setTargetHex] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('airborne');
  const pairRef = useRef<HTMLDivElement>(null);
  usePageTour('radar', RADAR_TOUR, spot != null);

  const planes = live.data?.aircraft ?? [];
  const gliding = useGlide(planes);
  useReleaseEscapes(planes);
  const inRange = useMemo(() => planes.filter((p) => p.catchable).sort(byRarityThenDistance), [planes]);
  const airborne = planes.filter((p) => !p.onGround);
  const grounded = planes.length - airborne.length;

  // The target: what you picked, else the best plane in range, else the closest airborne one.
  const target = planes.find((p) => p.hex === targetHex) ?? inRange[0] ?? airborne[0] ?? null;
  const cycle = inRange.length > 1 && target && inRange.some((p) => p.hex === target.hex) ? inRange : [];
  const idx = target ? cycle.findIndex((p) => p.hex === target.hex) : -1;
  const step = (d: number) => cycle.length && setTargetHex(cycle[(idx + d + cycle.length) % cycle.length]!.hex);

  const list = (filter === 'airborne' ? airborne : planes).filter((p) => p.hex !== target?.hex).slice(0, 40);

  const pick = (hex: string) => {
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
    <div className="h-full overflow-y-auto">
      <div id="scope-top" className="mx-auto max-w-7xl px-4 pb-20 pt-6 lg:px-8">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <div data-tour="home-status">
            <HomeStatus />
          </div>
          <LiveStatus generatedAt={live.data?.generatedAt ?? null} online={!live.isError && live.data?.collectorOnline !== false} />
        </div>

        <Notice live={live} />
        <GoalsStrip />

        <div ref={pairRef} className="relative mt-8 grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          {/* The scope */}
          <section aria-label="Radar">
            <h1 className="text-4xl leading-none lg:text-5xl">{spot.source === 'gps' ? 'Above you' : 'Above your home'}</h1>
            <ZoneStatus active={zones.filter((z) => z.active).length} allowed={zoneState?.allowed ?? null} placed={zones.length} xp={zoneState?.verifiedXp ?? null} />
            <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-3">
              <Count label="catchable in your zones" value={inRange.length} />
              <Count label={`airborne within ${RADIUS_KM} km`} value={airborne.length} />
              <Count label="seen today" value={stats.data?.sightingsToday ?? 0} />
            </dl>

            <div data-tour="scope" className="mt-6 aspect-square w-full max-w-[540px]">
              <Radar planes={gliding} center={spot} radiusKm={RADIUS_KM} selected={target?.hex} onSelect={pick} zones={zones} />
            </div>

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
              index={idx}
              total={cycle.length}
              onPrev={() => step(-1)}
              onNext={() => step(1)}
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
        <section data-tour="incoming" className="mt-16 grid gap-x-14 gap-y-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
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
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <div>
              <h2 className="text-2xl">Nearby traffic</h2>
              <p className="mt-1 text-ink-muted">
                {inRange.length === 0 && airborne[0]
                  ? `Nothing in range yet. The closest airborne plane is ${fmtKm(airborne[0].distanceKm)} away.`
                  : `Everything within ${RADIUS_KM} km, closest first.`}
              </p>
            </div>
            <Segmented
              label="Show"
              size="sm"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'airborne', label: `Airborne (${airborne.length})` },
                { value: 'all', label: `All (${planes.length})` },
              ]}
            />
          </div>

          <div className="mt-4 grid grid-cols-[minmax(0,1fr)] border-t border-cloud-200 md:grid-cols-2 md:gap-x-12">
            {list.map((p) => (
              <PlaneRow key={p.hex} plane={p} onSelect={() => pick(p.hex)} />
            ))}
          </div>

          <p className="mt-6 max-w-2xl text-sm text-ink-faint">
            Only planes inside one of your active zones can be caught. Planes on the ground can't be caught
            {grounded > 0 ? ` (${grounded} parked or taxiing nearby)` : ''}. Below{' '}
            {LOW_ALTITUDE_FT.toLocaleString()} ft, planes are taking off or landing and give half XP. Catching the same airline and
            type again on the same day gives less.
          </p>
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
        <Link to="/profile#progression" className="text-sm text-ink-muted underline decoration-cloud-300 underline-offset-4 hover:text-ink">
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

function LiveStatus({ generatedAt, online }: { generatedAt: number | null; online: boolean }) {
  const secs = generatedAt ? Math.max(0, Math.round((Date.now() - generatedAt) / 1000)) : null;
  return (
    <p className="flex items-center gap-2 text-sm text-ink-muted" aria-live="off">
      <span className={`size-2 rounded-full ${online ? 'bg-tier-uncommon' : 'bg-tier-epic'}`} aria-hidden />
      {online ? (secs != null ? `Live, updated ${secs}s ago` : 'Live') : 'Offline'}
    </p>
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
