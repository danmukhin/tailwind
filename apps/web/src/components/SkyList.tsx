import type { IncomingAlert, NearbyAircraft, RarityTier } from '@tw/shared';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { compass, planePath } from '../lib/format.ts';
import { useCatches, useCaughtToday, type LocalCatch } from '../lib/catches.ts';
import { useNow } from '../lib/goals.tsx';
import { CallsignTag, PlaneName } from './CallsignTag.tsx';
import { FlightData } from './FlightData.tsx';
import { NoPhoto } from './NoPhoto.tsx';

/**
 * The sky beyond your zones as one list, in time order: SOON (forecast to fly in, with a countdown)
 * and NEARBY (flying past). Planes in your zones aren't repeated here: they're the tags above the
 * card. Every row is the same: a small print, the callsign tag, airline over type with the rarity,
 * how many of that type are in your Hangar, and when it arrives or where it is.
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
          soon.map((a) => {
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
          })
        ) : (
          <Empty>Nothing forecast into your zones in the next 20 minutes.</Empty>
        )}
      </Section>
      {nearby.length > 0 && (
        <Section label="NEARBY" note="WITHIN 60 KM">
          {nearby.map((p) => (
            <PlaneLine key={p.hex} plane={p} isTarget={p.hex === targetHex} caught={caught.has(p.hex)} onPick={() => onPick(p.hex)} />
          ))}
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

/** Thumb, tag, name, Hangar, when or where. On phones: tag, name and a readout line. */
const COLS = 'grid-cols-[minmax(0,1fr)] md:grid-cols-[4.5rem_6.5rem_minmax(0,1fr)_9rem_9rem]';
const ROW = `relative -mx-2 grid cursor-pointer items-center gap-x-4 gap-y-1 border-b border-cloud-200 px-2 py-2.5 transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink ${COLS}`;

function PlaneLine({ plane, isTarget, caught, onPick }: { plane: NearbyAircraft; isTarget: boolean; caught: boolean; onPick: () => void }) {
  const catches = useCatches();
  return (
    <div
      role="button"
      tabIndex={0}
      data-reveal
      onClick={onPick}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPick())}
      aria-current={isTarget || undefined}
      className={`${ROW} ${isTarget ? 'bg-white' : ''}`}
    >
      {isTarget && <span className="absolute inset-y-0 left-0 w-[3px] bg-ink" aria-hidden />}
      <Thumb photo={plane.photo?.url ?? null} tier={plane.tier} typeCode={plane.typeCode} faded={caught} />
      <Cell className="col-start-1 md:col-start-auto">
        <CallsignTag callsign={plane.callsign} tier={plane.tier} filled={isTarget} caught={caught} />
      </Cell>
      <Cell className={`col-start-1 min-w-0 md:col-start-auto ${caught ? 'opacity-70' : ''}`}>
        <PlaneName airline={plane.airlineName ?? plane.airlineIcao} type={plane.typeCode ? plane.typeName : 'Model not broadcast'} tier={plane.tier} caught={caught} />
      </Cell>
      <Meta>
        <Hangar catches={catches} typeCode={plane.typeCode} typeName={plane.typeName} known={plane.typeCode != null} />
        <FlightData
          size="sm"
          text={plane.distanceKm < 10 ? plane.distanceKm.toFixed(1) : String(Math.round(plane.distanceKm))}
          unit={`km ${compass(plane.bearingDeg)}`}
        />
      </Meta>
    </div>
  );
}

function ForecastLine({ alert: a, live, zone, onPick }: { alert: IncomingAlert; live: NearbyAircraft | null; zone: string; onPick: () => void }) {
  const now = useNow(1000);
  const catches = useCatches();
  const left = Math.max(0, a.etaS - (now - a.seenAt) / 1000);
  const typeCode = live?.typeCode ?? null;
  return (
    <div role="button" tabIndex={0} data-reveal onClick={onPick} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPick())} className={ROW}>
      <Thumb photo={live?.photo?.url ?? null} tier={a.tier} typeCode={typeCode} />
      <Cell className="col-start-1 md:col-start-auto">
        <CallsignTag callsign={a.callsign} tier={a.tier} />
      </Cell>
      <Cell className="col-start-1 min-w-0 md:col-start-auto">
        <PlaneName airline={a.airlineName ?? a.callsign} type={a.typeName} tier={a.tier} />
      </Cell>
      <Meta>
        <Hangar catches={catches} typeCode={typeCode} typeName={a.typeName} known />
        <span className="whitespace-nowrap font-mono text-sm">
          {left <= 0 ? (
            <>
              ENTERING<span className="ml-1.5 text-xs text-ink-muted">{zone}</span>
            </>
          ) : (
            <>
              {Math.floor(left / 60)}:{String(Math.floor(left % 60)).padStart(2, '0')}
              <span className="ml-1.5 text-xs text-ink-muted">TO {zone}</span>
            </>
          )}
        </span>
      </Meta>
    </div>
  );
}

/** Hangar count for the type: "×3 IN HANGAR", or "NEW TYPE" (coral, like the card's ribbon). */
function Hangar({ catches, typeCode, typeName, known }: { catches: LocalCatch[]; typeCode: string | null; typeName: string; known: boolean }) {
  if (!known) return <span className="hidden md:block" />;
  const n = catches.filter((x) => (typeCode ? x.typeCode === typeCode : x.typeName === typeName)).length;
  return n > 0 ? (
    <span className="whitespace-nowrap font-mono text-sm text-ink-muted">×{n} IN HANGAR</span>
  ) : (
    <span className="whitespace-nowrap font-mono text-sm text-[#C2462E]">NEW TYPE</span>
  );
}

function Cell({ className, children }: { className: string; children: ReactNode }) {
  return <div className={className}>{children}</div>;
}

/** Hangar and where: two columns on wide screens, one readout line under the name on phones. */
function Meta({ children }: { children: [ReactNode, ReactNode] }) {
  return (
    <>
      <div className="col-start-1 flex gap-4 md:hidden">{children}</div>
      <div className="hidden md:block">{children[0]}</div>
      <div className="hidden text-right md:block">{children[1]}</div>
    </>
  );
}

/** A small spotter's print: the photo in a white border, or the rarity sky with the plane's silhouette. */
function Thumb({ photo, tier, typeCode, faded = false }: { photo: string | null; tier: RarityTier; typeCode: string | null; faded?: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="hidden md:block">
      <div className="relative h-12 w-[4.5rem] overflow-hidden border-[3px] border-white bg-cloud-100 ring-1 ring-cloud-200">
        {photo && !failed ? (
          <img src={photo} alt="" className={`size-full object-cover ${faded ? 'opacity-60' : ''}`} loading="lazy" onError={() => setFailed(true)} />
        ) : (
          <NoPhoto tier={tier} typeCode={typeCode} size="sm" />
        )}
      </div>
    </div>
  );
}
