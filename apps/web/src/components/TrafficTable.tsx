import type { NearbyAircraft } from '@tw/shared';
import { useState } from 'react';
import { compass, planePath } from '../lib/format.ts';
import { useCatches, useCaughtToday } from '../lib/catches.ts';
import { useCatchBonus } from '../lib/goals.tsx';
import { useCatch } from '../lib/useCatch.tsx';
import { CallsignTag, PlaneName } from './CallsignTag.tsx';
import { CatchTicket, CaughtTicket } from './CatchTicket.tsx';
import { FlightData } from './FlightData.tsx';

const COLS = 'md:grid-cols-[4.5rem_6.5rem_minmax(0,1fr)_7rem_7rem_8.5rem]';

/**
 * Nearby traffic as a departures board, in the plane card's language: the callsign tag, airline
 * over type with the rarity, and altitude and distance as flight-data readouts. Planes you can catch
 * come first with the Catch ticket; the rest follow.
 */
export function TrafficTable({ planes, targetHex, onPick }: { planes: NearbyAircraft[]; targetHex: string | null; onPick: (hex: string) => void }) {
  const caught = useCaughtToday();
  const inZones = planes.filter((p) => p.catchable && !caught.has(p.hex));
  const outside = planes.filter((p) => !(p.catchable && !caught.has(p.hex)));
  return (
    <div className="flex flex-col gap-10">
      {inZones.length > 0 && <Group title="In your zones" planes={inZones} targetHex={targetHex} onPick={onPick} />}
      {outside.length > 0 && (
        <Group
          title={inZones.length ? 'Everything else nearby' : 'All nearby'}
          note={inZones.length ? undefined : 'None are in your zones right now.'}
          planes={outside}
          targetHex={targetHex}
          onPick={onPick}
        />
      )}
    </div>
  );
}

function Group({ title, note, planes, targetHex, onPick }: { title: string; note?: string; planes: NearbyAircraft[]; targetHex: string | null; onPick: (hex: string) => void }) {
  return (
    <section>
      <h3 className="flex items-baseline gap-2.5 text-xl">
        {title}
        <span className="font-mono font-normal text-ink-muted">{planes.length}</span>
      </h3>
      {note && <p className="mt-1 text-ink-muted">{note}</p>}
      <div role="table" aria-label={title} className="mt-3">
        <div role="row" className={`hidden gap-x-4 border-b border-cloud-200 pb-1.5 text-sm text-ink-muted md:grid ${COLS}`}>
          <span role="columnheader" aria-label="Photo" />
          <span role="columnheader">Callsign</span>
          <span role="columnheader">Aircraft</span>
          <span role="columnheader" className="text-right">
            Altitude
          </span>
          <span role="columnheader" className="text-right">
            Distance
          </span>
          <span role="columnheader" aria-label="Catch" />
        </div>
        {planes.map((p) => (
          <Row key={p.hex} plane={p} isTarget={p.hex === targetHex} onPick={() => onPick(p.hex)} />
        ))}
      </div>
    </section>
  );
}

const altitude = (p: NearbyAircraft) => (p.onGround ? { text: 'GND' } : { text: Math.round(p.altitudeFt).toLocaleString(), unit: 'ft' });
const distance = (p: NearbyAircraft) => ({
  text: p.distanceKm < 10 ? p.distanceKm.toFixed(1) : String(Math.round(p.distanceKm)),
  unit: `km ${compass(p.bearingDeg)}`,
});

function Row({ plane, isTarget, onPick }: { plane: NearbyAircraft; isTarget: boolean; onPick: () => void }) {
  const c = useCatch(plane);
  const bonus = useCatchBonus(plane);
  const catches = useCatches();
  const caught = c.status === 'caught' || c.status === 'just-caught';
  const alt = altitude(plane);
  const dist = distance(plane);
  return (
    <>
      <div
        role="row"
        data-reveal
        tabIndex={0}
        onClick={onPick}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPick())}
        aria-current={isTarget || undefined}
        className={`relative -mx-2 grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 border-b border-cloud-200 px-2 py-2.5 transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink ${COLS} ${
          isTarget ? 'bg-white' : ''
        }`}
      >
        {isTarget && <span className="absolute inset-y-0 left-0 w-[3px] bg-ink" aria-hidden />}
        <Thumb plane={plane} caught={caught} />

        <div role="cell" className="col-start-1 md:col-start-auto">
          <CallsignTag callsign={plane.callsign} tier={plane.tier} filled={isTarget} caught={caught} />
        </div>

        {/* Aircraft (on phones: with altitude and distance under it) */}
        <div role="cell" className={`col-start-1 min-w-0 md:col-start-auto ${caught ? 'opacity-70' : ''}`}>
          <PlaneName airline={plane.airlineName ?? plane.airlineIcao} type={plane.typeCode ? plane.typeName : 'Model not broadcast'} tier={plane.tier} caught={caught} />
          <p className="mt-1 flex gap-3 md:hidden">
            <FlightData size="sm" text={alt.text} unit={alt.unit} />
            <FlightData size="sm" text={dist.text} unit={dist.unit} />
          </p>
        </div>

        <p role="cell" className="hidden text-right md:block">
          <FlightData size="sm" text={alt.text} unit={alt.unit} />
        </p>
        <p role="cell" className="hidden text-right md:block">
          <FlightData size="sm" text={dist.text} unit={dist.unit} />
        </p>

        {/* Action or a short state; nothing when there's nothing to say */}
        <div
          role="cell"
          className="col-start-2 row-span-3 row-start-1 text-right md:col-start-auto md:row-span-1 md:row-start-auto"
          onClick={(e) => e.stopPropagation()}
        >
          {c.status === 'ready' ? (
            <CatchTicket
              size="sm"
              tier={plane.tier}
              typeCode={plane.typeCode}
              xp={Math.round(c.reward.xp * bonus.factor)}
              onClick={c.start}
              title={c.reward.modifiers.length ? `${c.reward.modifiers.map((m) => m.label).join(', ')}: reduced XP` : undefined}
            />
          ) : c.status === 'just-caught' ? (
            <FlightData size="md" tone="jade" className="animate-rise" text={`+${c.justCaught} XP`} />
          ) : c.status === 'caught' ? (
            <CaughtTicket
              size="sm"
              xp={catches.find((x) => x.hex === plane.hex && new Date(x.caughtAt).toDateString() === new Date().toDateString())?.xp ?? null}
            />
          ) : c.status === 'escaped' || c.status === 'settling' ? (
            <p className="text-sm text-ink-muted">{c.label}</p>
          ) : null}
        </div>
      </div>
      {/* Outside the row, so the game's clicks and keys don't reach the row's handlers */}
      {c.game}
    </>
  );
}

/** A small spotter's print: the photo in a white border, like the card's. */
function Thumb({ plane, caught }: { plane: NearbyAircraft; caught: boolean }) {
  const [failed, setFailed] = useState(false);
  const photo = !failed ? plane.photo : null;
  return (
    <div role="cell" className="hidden md:block">
      <div className="relative h-12 w-[4.5rem] overflow-hidden border-[3px] border-white bg-cloud-100 ring-1 ring-cloud-200">
        {photo ? (
          <img src={photo.url} alt="" className={`size-full object-cover ${caught ? 'opacity-60' : ''}`} loading="lazy" onError={() => setFailed(true)} />
        ) : (
          <svg viewBox="0 0 24 24" className="absolute inset-0 m-auto size-5 rotate-45 fill-cloud-300" aria-hidden>
            <path d={planePath(plane.typeCode)} />
          </svg>
        )}
      </div>
    </div>
  );
}
