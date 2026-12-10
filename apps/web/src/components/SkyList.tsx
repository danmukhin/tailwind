import type { IncomingAlert, NearbyAircraft } from '@tw/shared';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { compass } from '../lib/format.ts';
import { useCatches, useCaughtToday, type LocalCatch } from '../lib/catches.ts';
import { useNow } from '../lib/goals.tsx';
import { modelName, SmallCard } from './SmallCard.tsx';

/**
 * The sky beyond your zones as one list, in time order: SOON (forecast to fly in, with a countdown)
 * and NEARBY (flying past). Planes in your zones aren't repeated here: they're the hand of cards above
 * the big card. Every plane is a small trading card (components/SmallCard.tsx): its photo, a bookmark with how
 * many of the type are in your Hangar (or NEW TYPE, or CAUGHT), when it arrives or where it is, then
 * the rarity, model and airline.
 */
export function SkyList({
  soon,
  nearby,
  planes,
  zoneLabel,
  targetHex,
  onPick,
}: {
  soon: IncomingAlert[];
  nearby: NearbyAircraft[];
  /** Every live plane, to find a forecast plane's photo and type. */
  planes: NearbyAircraft[];
  zoneLabel: (zoneId: number | null) => string;
  targetHex: string | null;
  onPick: (hex: string) => void;
}) {
  const navigate = useNavigate();
  const caught = useCaughtToday();
  return (
    <div className="flex flex-col gap-8">
      <Section label="SOON" note="HEADING IN" tour="incoming" accent>
        {soon.length ? (
          <Grid>
          {soon.map((a) => {
            const live = planes.find((p) => p.hex === a.hex) ?? null;
            return (
              <ForecastLine
                key={a.hex}
                alert={a}
                live={live}
                zone={zoneLabel(a.zoneId)}
                onPick={() => (live ? onPick(a.hex) : navigate(`/map?plane=${a.hex}`))}
              />
            );
          })}
          </Grid>
        ) : (
          <Empty>Nothing forecast into your zones in the next 20 minutes.</Empty>
        )}
      </Section>
      {nearby.length > 0 && (
        <Section label="NEARBY" note="WITHIN 60 KM">
          <Grid>
            {nearby.map((p) => (
              <PlaneLine key={p.hex} plane={p} isTarget={p.hex === targetHex} caught={caught.has(p.hex)} onPick={() => onPick(p.hex)} />
            ))}
          </Grid>
        </Section>
      )}
    </div>
  );
}

/** The time label down the left (above the rows on phones), then the rows. */
function Section({ label, note, accent = false, tour, children }: { label: string; note: string; accent?: boolean; tour?: string; children: ReactNode }) {
  return (
    <section data-tour={tour} className="md:grid md:grid-cols-[8rem_minmax(0,1fr)]">
      <p className="mb-2 font-mono text-sm md:mb-0 md:pt-4">
        <span className={accent ? 'text-jade' : 'text-ink'}>{label}</span>
        <span className="ml-2 text-xs text-ink-faint md:ml-0 md:mt-1 md:block">{note}</span>
      </p>
      <div className="border-t border-cloud-200">{children}</div>
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="border-b border-cloud-200 py-4 text-ink-muted">{children}</p>;
}

/** The cards of a section, a few to a row. */
function Grid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-x-4 gap-y-5 pt-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">{children}</div>;
}

/** Planes of this type in your Hangar (by name when the type code isn't known). */
function hangarCount(catches: LocalCatch[], typeCode: string | null, typeName: string) {
  return catches.filter((x) => (typeCode ? x.typeCode === typeCode : x.typeName === typeName)).length;
}

function PlaneLine({ plane, isTarget, caught, onPick }: { plane: NearbyAircraft; isTarget: boolean; caught: boolean; onPick: () => void }) {
  const catches = useCatches();
  return (
    <SmallCard
      tier={plane.tier}
      photo={plane.photo}
      typeCode={plane.typeCode}
      callsign={plane.callsign}
      model={modelName(plane.typeCode, plane.typeName)}
      airline={plane.airlineName ?? plane.airlineIcao ?? 'Unknown airline'}
      readout={`${plane.distanceKm < 10 ? plane.distanceKm.toFixed(1) : Math.round(plane.distanceKm)} km ${compass(plane.bearingDeg)}`}
      inHangar={plane.typeCode != null ? hangarCount(catches, plane.typeCode, plane.typeName) : null}
      caught={caught}
      selected={isTarget}
      onPick={onPick}
    />
  );
}

function ForecastLine({ alert: a, live, zone, onPick }: { alert: IncomingAlert; live: NearbyAircraft | null; zone: string; onPick: () => void }) {
  const now = useNow(1000);
  const catches = useCatches();
  const left = Math.max(0, a.etaS - (now - a.seenAt) / 1000);
  const typeCode = live?.typeCode ?? null;
  return (
    <SmallCard
      tier={a.tier}
      photo={live?.photo ?? null}
      typeCode={typeCode}
      callsign={a.callsign}
      model={modelName(typeCode, a.typeName)}
      airline={a.airlineName ?? a.callsign}
      readout={left <= 0 ? `Entering ${zone}` : `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')} to ${zone}`}
      inHangar={hangarCount(catches, typeCode, a.typeName)}
      onPick={onPick}
    />
  );
}
