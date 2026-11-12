import type { NearbyAircraft } from '@tw/shared';
import { Check, Crosshair } from 'lucide-react';
import { useState } from 'react';
import { compass, fmtAlt, fmtKm, PLANE_PATH } from '../lib/format.ts';
import { useCaughtToday } from '../lib/catches.ts';
import { useCatchBonus } from '../lib/goals.tsx';
import { CaughtCorner, CaughtTag } from './CaughtMark.tsx';
import { useCatch } from '../lib/useCatch.tsx';
import { Button } from './Button.tsx';
import { RarityMark } from './RarityMark.tsx';

const COLS = 'md:grid-cols-[4rem_minmax(0,1.3fr)_minmax(0,1.2fr)_6.5rem_6.5rem_8rem]';

/**
 * Nearby traffic as a departures board: one row per plane, the same columns all the way down.
 * Planes you can catch come first with a Catch button; the rest follow without repeating
 * "outside your zones" on every row.
 */
export function TrafficTable({ planes, targetHex, onPick }: { planes: NearbyAircraft[]; targetHex: string | null; onPick: (hex: string) => void }) {
  const caught = useCaughtToday();
  const inZones = planes.filter((p) => p.catchable && !caught.has(p.hex));
  const outside = planes.filter((p) => !(p.catchable && !caught.has(p.hex)));
  return (
    <div className="flex flex-col gap-10">
      {inZones.length > 0 && <Group title="In your zones" note="Catchable now" planes={inZones} targetHex={targetHex} onPick={onPick} />}
      {outside.length > 0 && <Group title={inZones.length ? 'Everything else nearby' : 'All nearby'} note={inZones.length ? undefined : 'None are in your zones right now'} planes={outside} targetHex={targetHex} onPick={onPick} />}
    </div>
  );
}

function Group({ title, note, planes, targetHex, onPick }: { title: string; note?: string; planes: NearbyAircraft[]; targetHex: string | null; onPick: (hex: string) => void }) {
  return (
    <section>
      <h3 className="flex items-baseline gap-2 font-display text-lg font-semibold">
        {title}
        <span className="tabular text-sm font-normal text-ink-muted">
          {planes.length}
          {note && `, ${note.toLowerCase()}`}
        </span>
      </h3>
      <div role="table" aria-label={title} className="mt-2">
        <div role="row" className={`hidden gap-x-4 border-b border-cloud-200 pb-1.5 text-xs text-ink-faint md:grid ${COLS}`}>
          <span role="columnheader" aria-label="Photo" />
          <span role="columnheader">Flight</span>
          <span role="columnheader">Aircraft and route</span>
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

function Row({ plane, isTarget, onPick }: { plane: NearbyAircraft; isTarget: boolean; onPick: () => void }) {
  const c = useCatch(plane);
  const bonus = useCatchBonus(plane);
  return (
    <>
    <div
      role="row"
      data-reveal
      tabIndex={0}
      onClick={onPick}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPick())}
      aria-current={isTarget || undefined}
      className={`relative grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 border-b border-cloud-200 py-2.5 transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-coral-dark -mx-2 px-2 ${COLS} ${
        isTarget ? 'bg-white' : ''
      } ${c.status === 'caught' ? 'text-ink-muted' : ''}`}
    >
      {isTarget && <span className="absolute inset-y-0 left-0 w-[3px] bg-ink" aria-hidden />}
      <Thumb plane={plane} caught={c.status === 'caught'} />

      {/* Flight */}
      <div role="cell" className="min-w-0">
        <p className="flex min-w-0 items-center gap-2">
          <span className="truncate font-semibold">{plane.airlineName ?? plane.callsign}</span>
          {c.status === 'caught' ? <CaughtTag /> : plane.tier !== 'common' && <RarityMark tier={plane.tier} className="shrink-0" />}
        </p>
        <p className="tabular truncate text-sm text-ink-faint">
          {plane.callsign}
          {isTarget && <span className="text-ink-muted">, your target</span>}
        </p>
      </div>

      {/* Aircraft and route (on phones: under the flight, with altitude and distance) */}
      <div role="cell" className="col-start-1 min-w-0 text-sm text-ink-muted md:col-start-auto md:text-[15px]">
        <p className="truncate text-ink md:text-ink">{plane.typeCode ? plane.typeName : 'Model not broadcast'}</p>
        {plane.route && <p className="tabular hidden truncate md:block">{plane.route.from} → {plane.route.to}</p>}
        {/* Phones: route, altitude and distance on one line */}
        <p className="tabular truncate md:hidden">
          {[plane.route ? `${plane.route.from} → ${plane.route.to}` : null, fmtAlt(plane.altitudeFt, plane.onGround), `${fmtKm(plane.distanceKm)} ${compass(plane.bearingDeg)}`]
            .filter(Boolean)
            .join(', ')}
        </p>
      </div>

      <p role="cell" className="tabular hidden text-right md:block">
        {fmtAlt(plane.altitudeFt, plane.onGround)}
      </p>
      <p role="cell" className="tabular hidden text-right md:block">
        {fmtKm(plane.distanceKm)} <span className="text-ink-muted">{compass(plane.bearingDeg)}</span>
      </p>

      {/* Action or a short state; nothing when there's nothing to say */}
      <div role="cell" className="col-start-2 row-span-2 row-start-1 text-right md:col-start-auto md:row-span-1 md:row-start-auto" onClick={(e) => e.stopPropagation()}>
        {c.status === 'ready' ? (
          <Button size="sm" icon={Crosshair} onClick={c.start} title={c.reward.modifiers.length ? `${c.reward.modifiers.map((m) => m.label).join(', ')}: reduced XP` : undefined}>
            Catch <span className="tabular font-sans text-xs font-medium opacity-80">{Math.round(c.reward.xp * bonus.factor)} XP</span>
          </Button>
        ) : c.status === 'just-caught' ? (
          <p className="tabular animate-rise font-display text-lg font-semibold">+{c.justCaught} XP</p>
        ) : c.status === 'caught' ? (
          <p className="inline-flex items-center gap-1 text-sm font-medium text-caught">
            <Check size={15} strokeWidth={2.75} aria-hidden /> Caught
          </p>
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

function Thumb({ plane, caught }: { plane: NearbyAircraft; caught: boolean }) {
  const [failed, setFailed] = useState(false);
  const photo = !failed ? plane.photo : null;
  return (
    <div role="cell" className="relative hidden h-11 w-16 overflow-hidden rounded bg-cloud-100 md:block">
      {photo ? (
        <img src={photo.url} alt="" className={`size-full object-cover ${caught ? 'opacity-60' : ''}`} loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <svg viewBox="0 0 24 24" className="absolute inset-0 m-auto size-5 rotate-45 fill-cloud-300" aria-hidden>
          <path d={PLANE_PATH} />
        </svg>
      )}
      {caught && <CaughtCorner />}
    </div>
  );
}
