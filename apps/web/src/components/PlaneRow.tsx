import type { NearbyAircraft } from '@tw/shared';
import { useState } from 'react';
import { compass, planePath } from '../lib/format.ts';
import { useCatches } from '../lib/catches.ts';
import { useCatch } from '../lib/useCatch.tsx';
import { CallsignTag, PlaneName } from './CallsignTag.tsx';
import { CatchTicket, CaughtTicket } from './CatchTicket.tsx';
import { FlightData } from './FlightData.tsx';
import { NoPhoto } from './NoPhoto.tsx';

interface PlaneRowProps {
  plane: NearbyAircraft;
  selected?: boolean;
  onSelect?: () => void;
}

/**
 * One plane in a list (the map's "Catchable now"), in the plane card's language: a small print, the
 * callsign tag, airline over type with the rarity, altitude and distance as readouts, then Catch.
 */
export function PlaneRow({ plane, selected = false, onSelect }: PlaneRowProps) {
  const c = useCatch(plane);
  const catches = useCatches();
  const caught = c.status === 'caught' || c.status === 'just-caught';

  return (
    <article id={`plane-${plane.hex}`} className={`border-b border-cloud-200 ${selected ? 'bg-white' : ''}`}>
      <div
        onClick={onSelect}
        onKeyDown={(e) => onSelect && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect())}
        role={onSelect ? 'button' : undefined}
        tabIndex={onSelect ? 0 : undefined}
        className={`flex items-start gap-4 py-3 ${
          onSelect ? '-mx-2 cursor-pointer px-2 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink' : ''
        }`}
      >
        <Thumb plane={plane} caught={caught} />

        <div className="min-w-0 flex-1">
          {/* The tag and Catch share the top line, so the names below get the full width */}
          <div className="flex items-center justify-between gap-3">
            <CallsignTag callsign={plane.callsign} tier={plane.tier} caught={caught} />
            <div className="shrink-0 text-right" onClick={(e) => e.stopPropagation()}>
              {c.status === 'ready' ? (
                <CatchTicket size="sm" tier={plane.tier} typeCode={plane.typeCode} xp={c.reward.xp} onClick={c.start} />
              ) : c.status === 'just-caught' ? (
                <FlightData size="md" tone="jade" className="animate-rise" text={`+${c.justCaught} XP`} />
              ) : c.status === 'caught' ? (
                <CaughtTicket
                  size="sm"
                  xp={catches.find((x) => x.hex === plane.hex && new Date(x.caughtAt).toDateString() === new Date().toDateString())?.xp ?? null}
                />
              ) : (
                <p className="max-w-[8.5rem] text-sm text-ink-muted">{c.label}</p>
              )}
            </div>
          </div>
          <div className="mt-1.5">
            <PlaneName airline={plane.airlineName ?? plane.airlineIcao} type={plane.typeCode ? plane.typeName : 'Model not broadcast'} tier={plane.tier} caught={caught} />
          </div>
          <p className="mt-1 flex flex-wrap gap-x-4">
            {plane.borrowFrom && c.status === 'ready' && <span className="font-mono text-xs uppercase tracking-wide text-ink-muted">{plane.borrowFrom}&rsquo;s sky</span>}
            <FlightData size="sm" text={plane.onGround ? 'GND' : Math.round(plane.altitudeFt).toLocaleString()} unit={plane.onGround ? undefined : 'ft'} />
            <FlightData
              size="sm"
              text={plane.distanceKm < 10 ? plane.distanceKm.toFixed(1) : String(Math.round(plane.distanceKm))}
              unit={`km ${compass(plane.bearingDeg)}`}
            />
          </p>
        </div>
      </div>
    </article>
  );
}

/** A small spotter's print: the photo in a white border. */
function Thumb({ plane, caught }: { plane: NearbyAircraft; caught: boolean }) {
  // Remembers which photo failed, so a newer photo for the same plane still gets its chance.
  const [failed, setFailed] = useState<string | null>(null);
  const photo = plane.photo && failed !== plane.photo.url ? plane.photo : null;
  return (
    <div className="relative hidden h-14 w-20 shrink-0 overflow-hidden border-[3px] border-white bg-cloud-100 ring-1 ring-cloud-200 sm:block">
      {photo ? (
        <img src={photo.url} alt="" className={`size-full object-cover ${caught ? 'opacity-60' : ''}`} loading="lazy" onError={() => setFailed(photo.url)} />
      ) : (
        <NoPhoto tier={plane.tier} typeCode={plane.typeCode} size="sm" />
      )}
    </div>
  );
}
