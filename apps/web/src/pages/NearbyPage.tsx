import { CATCH_RADIUS_KM, LOW_ALTITUDE_FT, RARITY_TIERS, type NearbyAircraft } from '@tw/shared';
import { PlaneLanding } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button, Segmented } from '../components/Button.tsx';
import { IncomingList } from '../components/IncomingList.tsx';
import { PlaneRow } from '../components/PlaneRow.tsx';
import { Radar } from '../components/Radar.tsx';
import { SpotPicker } from '../components/SpotPicker.tsx';
import { TargetCard } from '../components/TargetCard.tsx';
import { useLive, useStats } from '../lib/api.ts';
import { fmtKm, TIER_HEX, TIER_LABEL, TIER_RANK } from '../lib/format.ts';
import { useReleaseEscapes } from '../lib/escapes.ts';
import { useGlide } from '../lib/glide.ts';
import { PRESET_SPOTS, useSpot } from '../lib/spot.tsx';

const RADIUS_KM = 60;
type Filter = 'airborne' | 'all';

export function NearbyPage() {
  const { spot, setSpot } = useSpot();
  const live = useLive(spot.lat, spot.lon, RADIUS_KM);
  const stats = useStats();
  const [targetHex, setTargetHex] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('airborne');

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

  return (
    <div className="h-full overflow-y-auto">
      <div id="scope-top" className="mx-auto max-w-7xl px-4 pb-12 pt-5 lg:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SpotPicker />
          <LiveBadge generatedAt={live.data?.generatedAt ?? null} online={!live.isError && live.data?.collectorOnline !== false} />
        </div>

        <Notice live={live} />

        <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          {/* Radar card */}
          <section className="flex flex-col rounded-card bg-white p-5" aria-label="Radar">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h1 className="text-3xl font-semibold tracking-tight lg:text-4xl">Over {spot.label}</h1>
                <p className="mt-1 text-ink-muted">Tap a plane on the radar to make it your target.</p>
              </div>
              <dl className="flex gap-2">
                <Count label="In range" value={inRange.length} highlight />
                <Count label="Airborne" value={airborne.length} />
                <Count label="Today" value={stats.data?.sightingsToday ?? 0} />
              </dl>
            </div>

            <div className="mx-auto mt-4 aspect-square w-full max-w-[520px]">
              <Radar planes={gliding} center={spot} radiusKm={RADIUS_KM} selected={target?.hex} onSelect={pick} />
            </div>

            <ul className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm text-ink-muted">
              {RARITY_TIERS.map((t) => (
                <li key={t} className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full" style={{ backgroundColor: TIER_HEX[t] }} aria-hidden />
                  {TIER_LABEL[t]}
                </li>
              ))}
              <li className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full border-2 border-coral" aria-hidden />
                {CATCH_RADIUS_KM} km catch zone
              </li>
            </ul>
          </section>

          {/* Target */}
          {target ? (
            <TargetCard key={target.hex} plane={target} index={idx} total={cycle.length} onPrev={() => step(-1)} onNext={() => step(1)} />
          ) : (
            <section className="flex flex-col items-center justify-center gap-4 rounded-card bg-white p-8 text-center">
              <p className="text-lg font-semibold">{live.isLoading ? 'Scanning the sky…' : 'The sky is quiet here right now.'}</p>
              {spot.id !== 'stl' && (
                <Button variant="secondary" icon={PlaneLanding} onClick={() => setSpot(PRESET_SPOTS.find((s) => s.id === 'stl')!)}>
                  Spot from STL Airport
                </Button>
              )}
            </section>
          )}
        </div>

        {/* Rare planes on their way in */}
        <section className="mt-5 rounded-card bg-white p-5">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-xl font-semibold">Incoming</h2>
            <p className="text-sm text-ink-muted">Rare planes forecast to pass within 15 km in the next 20 minutes</p>
          </div>
          <IncomingList />
        </section>

        {/* Traffic list */}
        <section className="mt-10">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold">Nearby traffic</h2>
              <p className="text-sm text-ink-muted">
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

          <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-2 md:grid-cols-2">
            {list.map((p) => (
              <PlaneRow key={p.hex} plane={p} onSelect={() => pick(p.hex)} />
            ))}
          </div>

          <p className="mt-4 max-w-3xl text-xs text-ink-faint">
            Planes on the ground can't be caught{grounded > 0 ? ` (${grounded} parked or taxiing nearby)` : ''}. Below{' '}
            {LOW_ALTITUDE_FT.toLocaleString()} ft, planes are taking off or landing and give half XP. Catching the same airline and
            type again on the same day gives less.
          </p>
        </section>
      </div>
    </div>
  );
}

function byRarityThenDistance(a: NearbyAircraft, b: NearbyAircraft) {
  return TIER_RANK[b.tier] - TIER_RANK[a.tier] || a.distanceKm - b.distanceKm;
}

function Count({ label, value, highlight = false }: { label: string; value: number; highlight?: boolean }) {
  return (
    <div className={`min-w-[4.5rem] rounded-xl px-3 py-2 text-center ${highlight ? 'bg-coral-soft' : 'bg-cloud'}`}>
      <dd className="tabular font-display text-2xl font-semibold leading-none">{value.toLocaleString()}</dd>
      <dt className="mt-1 text-xs text-ink-muted">{label}</dt>
    </div>
  );
}

function LiveBadge({ generatedAt, online }: { generatedAt: number | null; online: boolean }) {
  const secs = generatedAt ? Math.max(0, Math.round((Date.now() - generatedAt) / 1000)) : null;
  return (
    <p className="flex items-center gap-2 text-sm text-ink-muted" aria-live="off">
      <span className="relative flex size-2.5">
        {online && <span className="absolute inline-flex size-full animate-ping rounded-full bg-tier-uncommon opacity-60" />}
        <span className={`relative inline-flex size-2.5 rounded-full ${online ? 'bg-tier-uncommon' : 'bg-tier-epic'}`} />
      </span>
      {online ? (secs != null ? `Live, updated ${secs}s ago` : 'Live') : 'Offline'}
    </p>
  );
}

function Notice({ live }: { live: ReturnType<typeof useLive> }) {
  const box = 'mt-4 rounded-card bg-white px-4 py-3 text-sm';
  if (live.isError) return <p className={box}>The Tailwind server isn't responding. Run <code>npm run dev</code>.</p>;
  if (live.data && !live.data.collectorOnline) {
    return <p className={box}>No live traffic. The collector isn't running; start it with <code>npm run dev</code>.</p>;
  }
  return null;
}
