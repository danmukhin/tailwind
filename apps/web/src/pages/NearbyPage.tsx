import { CATCH_RADIUS_KM, LOW_ALTITUDE_FT, RARITY_TIERS, type NearbyAircraft } from '@tw/shared';
import { useState, type ReactNode } from 'react';
import { PlaneRow } from '../components/PlaneRow.tsx';
import { Radar } from '../components/Radar.tsx';
import { SpotPicker } from '../components/SpotPicker.tsx';
import { useLive, useStats } from '../lib/api.ts';
import { fmtKm, TIER_HEX, TIER_LABEL, TIER_RANK } from '../lib/format.ts';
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
  const grounded = planes.filter((p) => p.onGround && p.distanceKm <= CATCH_RADIUS_KM).length;
  const further = planes.filter((p) => !p.catchable).slice(0, 30);
  const nearestAirborne = planes.find((p) => !p.onGround);

  const selectFromScope = (hex: string) => {
    setSelected(hex);
    document.getElementById(`plane-${hex}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)] overflow-y-auto lg:grid-cols-[minmax(0,1fr)_minmax(400px,520px)] lg:overflow-hidden">
      <section className="flex flex-col px-4 pb-6 pt-4 lg:min-h-0 lg:px-8">
        <SpotPicker />

        <h1 className="mt-6 max-w-2xl text-4xl font-semibold leading-tight tracking-tight lg:text-5xl">{headline(inRange.length, spot.label)}</h1>
        <p className="mt-2 max-w-xl text-ink-muted">
          {inRange.length > 0
            ? 'Pick a plane and lock on with the radar. Tap any plane to see where it’s flying and where it’s been.'
            : nearestAirborne
              ? `The closest airborne plane is ${fmtKm(nearestAirborne.distanceKm)} away. Anything inside the coral ring can be caught.`
              : 'Anything inside the coral ring can be caught.'}
        </p>

        <Notice live={live} />

        <div className="mt-4 flex min-h-0 flex-1 items-center justify-center">
          <div className="aspect-square w-full max-w-[600px] lg:h-full lg:w-auto lg:max-w-full">
            <Radar planes={gliding} center={spot} radiusKm={RADIUS_KM} selected={selected} onSelect={selectFromScope} />
          </div>
        </div>

        <Legend />
      </section>

      <section className="bg-cloud-100/60 lg:min-h-0 lg:overflow-y-auto">
        <List title="In range" count={inRange.length}>
          {inRange.length === 0 ? (
            <Empty>Nothing airborne within {CATCH_RADIUS_KM} km right now.</Empty>
          ) : (
            inRange.map((p) => <PlaneRow key={p.hex} plane={p} selected={p.hex === selected} onSelect={() => setSelected((cur) => (cur === p.hex ? null : p.hex))} />)
          )}
          <p className="px-1 pt-1 text-xs text-ink-faint">
            Planes on the ground can't be caught{grounded > 0 ? ` (${grounded} parked or taxiing nearby)` : ''}. Planes below{' '}
            {LOW_ALTITUDE_FT.toLocaleString()} ft are taking off or landing and give half XP. Repeats of the same airline and
            type on the same day give less.
          </p>
        </List>

        <List title={`Within ${RADIUS_KM} km`} count={further.length}>
          {further.length === 0 ? (
            <Empty>{live.isLoading ? 'Loading traffic…' : 'No other airliners nearby.'}</Empty>
          ) : (
            further.map((p) => <PlaneRow key={p.hex} plane={p} selected={p.hex === selected} onSelect={() => setSelected((cur) => (cur === p.hex ? null : p.hex))} />)
          )}
        </List>

        {stats.data && (
          <p className="px-5 pb-8 pt-2 text-sm text-ink-faint">
            {stats.data.sightingsToday.toLocaleString()} airliners logged over the St. Louis area today.
          </p>
        )}
      </section>
    </div>
  );
}

function headline(n: number, place: string) {
  if (n === 0) return `No planes in range of ${place}`;
  return `${n} ${n === 1 ? 'plane' : 'planes'} in range of ${place}`;
}

function byRarityThenDistance(a: NearbyAircraft, b: NearbyAircraft) {
  return TIER_RANK[b.tier] - TIER_RANK[a.tier] || a.distanceKm - b.distanceKm;
}

function List({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <div className="px-3 pt-5 lg:px-4">
      <h2 className="flex items-baseline justify-between px-1 pb-2 text-lg font-semibold">
        {title}
        <span className="tabular text-sm font-normal text-ink-faint">{count}</span>
      </h2>
      <div className="flex flex-col gap-1.5">{children}</div>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg bg-white px-4 py-5 text-sm text-ink-muted">{children}</p>;
}

function Legend() {
  return (
    <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-muted">
      {RARITY_TIERS.map((t) => (
        <li key={t} className="flex items-center gap-1.5">
          <span className="size-2 rounded-full" style={{ backgroundColor: TIER_HEX[t] }} aria-hidden />
          {TIER_LABEL[t]}
        </li>
      ))}
    </ul>
  );
}

function Notice({ live }: { live: ReturnType<typeof useLive> }) {
  const box = 'mt-4 rounded-lg bg-cloud-100 px-4 py-3 text-sm';
  if (live.isError) return <p className={box}>The Tailwind server isn't responding. Run <code>npm run dev</code>.</p>;
  if (live.data && !live.data.collectorOnline) {
    return <p className={box}>No live traffic. The collector isn't running; start it with <code>npm run dev</code>.</p>;
  }
  return null;
}
