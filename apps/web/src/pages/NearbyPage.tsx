import { CATCH_RADIUS_KM, type NearbyAircraft } from '@tw/shared';
import { useState } from 'react';
import { PlaneCard } from '../components/PlaneCard.tsx';
import { Radar } from '../components/Radar.tsx';
import { RarityBadge } from '../components/RarityBadge.tsx';
import { SpotPicker } from '../components/SpotPicker.tsx';
import { useLive, useStats } from '../lib/api.ts';
import { TIER_RANK } from '../lib/format.ts';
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
  const further = planes.filter((p) => !p.catchable).slice(0, 24);
  const rarest = [...planes].sort(byRarityThenDistance)[0];

  const select = (hex: string) => {
    setSelected(hex);
    document.getElementById(`plane-${hex}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-4 pb-16 pt-6">
        <SpotPicker />

        {live.data && !live.data.collectorOnline && (
          <p className="mt-6 rounded-xl bg-windsock-tint px-4 py-3 text-ink">
            Live plane data is off. Start it by running <code className="font-mono">npm run dev</code> in the project folder.
          </p>
        )}
        {live.isError && (
          <p className="mt-6 rounded-xl bg-windsock-tint px-4 py-3 text-ink">
            Can't reach the Tailwind server. Check that <code className="font-mono">npm run dev</code> is running.
          </p>
        )}

        <section className="mt-8 grid items-center gap-10 md:grid-cols-[1fr_minmax(0,380px)]">
          <div className="max-w-xl">
            <h1 className="text-4xl font-bold leading-tight md:text-5xl">{headline(inRange.length, spot.label)}</h1>
            <p className="mt-4 text-lg text-ink-soft">
              {inRange.length > 0
                ? `Planes inside the orange circle are within ${CATCH_RADIUS_KM} km. Catch them before they fly off. Rarer planes are worth more XP.`
                : `${planes.length} airliners are within ${RADIUS_KM} km. New ones pass through every few minutes.`}
            </p>

            {rarest && rarest.tier !== 'common' && (
              <button
                onClick={() => select(rarest.hex)}
                className="mt-6 flex items-center gap-3 rounded-xl bg-cloud px-4 py-3 text-left shadow-card transition-shadow hover:shadow-lift"
              >
                <RarityBadge tier={rarest.tier} />
                <span>
                  <span className="font-bold">
                    {rarest.airlineName ?? rarest.callsign} {rarest.typeName}
                  </span>
                  <span className="text-haze"> is {Math.round(rarest.distanceKm)} km away</span>
                </span>
              </button>
            )}

            {stats.data && (
              <p className="mt-6 text-sm text-haze">
                {stats.data.sightingsToday.toLocaleString()} airliners have flown over the St. Louis area today.
              </p>
            )}
          </div>

          <div className="mx-auto w-full max-w-[380px]">
            <Radar planes={gliding} center={spot} radiusKm={RADIUS_KM} onSelect={select} />
          </div>
        </section>

        <PlaneGrid
          title="Close enough to catch"
          planes={inRange}
          selected={selected}
          empty={`Nothing within ${CATCH_RADIUS_KM} km right now. Try STL Airport, where planes take off and land all day.`}
        />
        <PlaneGrid
          title="Further away"
          planes={further}
          selected={selected}
          empty={live.isLoading ? 'Looking for planes…' : `No other airliners within ${RADIUS_KM} km.`}
        />
      </div>
    </div>
  );
}

function headline(n: number, place: string) {
  if (n === 0) return `Nothing is close enough to catch from ${place} right now.`;
  if (n === 1) return `1 airliner is close enough to catch from ${place}.`;
  return `${n} airliners are close enough to catch from ${place}.`;
}

function byRarityThenDistance(a: NearbyAircraft, b: NearbyAircraft) {
  return TIER_RANK[b.tier] - TIER_RANK[a.tier] || a.distanceKm - b.distanceKm;
}

interface PlaneGridProps {
  title: string;
  planes: NearbyAircraft[];
  selected: string | null;
  empty: string;
}

function PlaneGrid({ title, planes, selected, empty }: PlaneGridProps) {
  return (
    <section className="mt-14">
      <h2 className="mb-4 text-2xl font-bold">
        {title} <span className="tabular font-normal text-haze">({planes.length})</span>
      </h2>
      {planes.length === 0 ? (
        <p className="rounded-2xl border-2 border-dashed border-line px-6 py-10 text-center text-ink-soft">{empty}</p>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {planes.map((p) => (
            <PlaneCard key={p.hex} plane={p} highlighted={p.hex === selected} />
          ))}
        </div>
      )}
    </section>
  );
}
