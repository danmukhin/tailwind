import { CATCH_RADIUS_KM, RARITY_TIERS, type NearbyAircraft } from '@tw/shared';
import { useState, type ReactNode } from 'react';
import { FlightStrip } from '../components/FlightStrip.tsx';
import { Radar } from '../components/Radar.tsx';
import { SpotPicker } from '../components/SpotPicker.tsx';
import { useLive, useStats } from '../lib/api.ts';
import { fmtKm, MAGENTA, TIER_HEX, TIER_LABEL, TIER_RANK } from '../lib/format.ts';
import { useGlide } from '../lib/glide.ts';
import { useSpot } from '../lib/spot.tsx';

const RADIUS_KM = 60;

export function NearbyPage() {
  const { spot } = useSpot();
  const live = useLive(spot.lat, spot.lon, RADIUS_KM);
  const stats = useStats();
  const [selected, setSelected] = useState<string | null>(null);

  const planes = live.data?.aircraft ?? [];
  const gliding = useGlide(planes);
  const inRange = planes.filter((p) => p.catchable).sort(byRarityThenDistance);
  const further = planes.filter((p) => !p.catchable).slice(0, 30);
  const nearest = planes[0];

  const selectFromScope = (hex: string) => {
    setSelected(hex);
    document.getElementById(`plane-${hex}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)] overflow-y-auto lg:grid-cols-[minmax(0,1fr)_minmax(400px,540px)] lg:overflow-hidden">
      {/* Scope */}
      <section className="flex flex-col px-4 pb-6 pt-5 lg:min-h-0 lg:px-8">
        <SpotPicker />

        <h1 className="display mt-6 text-5xl font-extrabold leading-[0.95] lg:text-7xl">{headline(inRange.length, spot.label)}</h1>
        <p className="mt-3 max-w-lg text-lg text-ink-2">
          {inRange.length > 0
            ? 'Choose one from the strips and lock on to it with the radar.'
            : nearest
              ? `The closest airliner is ${fmtKm(nearest.distanceKm)} away. Anything inside the magenta ring can be caught.`
              : 'Anything inside the magenta ring can be caught.'}
        </p>

        <Notice live={live} />

        <div className="mt-4 flex min-h-0 flex-1 items-center justify-center">
          <div className="aspect-square w-full max-w-[620px] lg:h-full lg:w-auto lg:max-w-full">
            <Radar planes={gliding} center={spot} radiusKm={RADIUS_KM} selected={selected} onSelect={selectFromScope} />
          </div>
        </div>

        <Legend />
      </section>

      {/* Strip rack */}
      <section className="border-t-2 border-ink bg-lowland lg:min-h-0 lg:overflow-y-auto lg:border-l-2 lg:border-t-0">
        <Rack title="In range" count={inRange.length}>
          {inRange.length === 0 ? (
            <p className="bg-white px-4 py-5 text-ink-2">
              Nothing within {CATCH_RADIUS_KM} km. Try STL Airport, where planes land and take off all day.
            </p>
          ) : (
            inRange.map((p) => <FlightStrip key={p.hex} plane={p} selected={p.hex === selected} onSelect={() => setSelected(p.hex)} />)
          )}
        </Rack>

        <Rack title={`Within ${RADIUS_KM} km`} count={further.length}>
          {further.length === 0 ? (
            <p className="bg-white px-4 py-5 text-ink-2">{live.isLoading ? 'Loading traffic…' : 'No other airliners nearby.'}</p>
          ) : (
            further.map((p) => <FlightStrip key={p.hex} plane={p} selected={p.hex === selected} onSelect={() => setSelected(p.hex)} />)
          )}
        </Rack>

        {stats.data && (
          <p className="px-4 pb-6 pt-2 text-sm text-ink-2">
            {stats.data.sightingsToday.toLocaleString()} airliners logged over the St. Louis area today.
          </p>
        )}
      </section>
    </div>
  );
}

function headline(n: number, place: string) {
  if (n === 0) return `Nothing within ${CATCH_RADIUS_KM} km of ${place}`;
  return `${n} ${n === 1 ? 'plane' : 'planes'} within ${CATCH_RADIUS_KM} km of ${place}`;
}

function byRarityThenDistance(a: NearbyAircraft, b: NearbyAircraft) {
  return TIER_RANK[b.tier] - TIER_RANK[a.tier] || a.distanceKm - b.distanceKm;
}

function Rack({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <div className="px-2 pt-3 lg:px-3">
      <h2 className="display flex items-baseline justify-between px-1 pb-2 text-2xl font-bold">
        {title}
        <span className="tabular font-mono text-base font-normal text-ink-2">{count}</span>
      </h2>
      <div className="flex flex-col gap-1">{children}</div>
    </div>
  );
}

function Legend() {
  return (
    <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-2">
      {RARITY_TIERS.map((t) => (
        <li key={t} className="flex items-center gap-1.5">
          <span className="size-2.5" style={{ backgroundColor: t === 'common' ? '#000' : TIER_HEX[t] }} aria-hidden />
          {TIER_LABEL[t]}
        </li>
      ))}
      <li className="flex items-center gap-1.5">
        <span className="h-0.5 w-4" style={{ backgroundColor: MAGENTA }} aria-hidden />
        {CATCH_RADIUS_KM} km catch zone
      </li>
    </ul>
  );
}

function Notice({ live }: { live: ReturnType<typeof useLive> }) {
  if (live.isError) {
    return <p className="mt-4 bg-magenta-tint px-3 py-2">The Tailwind server isn't responding. Run <code className="font-mono">npm run dev</code>.</p>;
  }
  if (live.data && !live.data.collectorOnline) {
    return <p className="mt-4 bg-magenta-tint px-3 py-2">No live traffic. The collector isn't running; start it with <code className="font-mono">npm run dev</code>.</p>;
  }
  return null;
}
