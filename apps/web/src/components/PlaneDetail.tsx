import type { AircraftDetail } from '@tw/shared';
import type { ReactNode } from 'react';
import { useAircraft } from '../lib/api.ts';
import { ageTag, fmtAge, fmtDate } from '../lib/format.ts';
import { FlightData } from './FlightData.tsx';

/** Under the plane card on the map: what the plane is doing, the airframe, and sighting history. */
export function PlaneDetail({ hex }: { hex: string }) {
  const { data, isLoading, isError } = useAircraft(hex);

  if (isLoading) return <p className="mt-4 text-ink-muted">Loading flight details…</p>;
  if (isError || !data) return <p className="mt-4 text-ink-muted">No details for this plane yet.</p>;

  return (
    <div className="mt-5 grid min-w-0 gap-5">
      <RightNow d={data} />
      <About d={data} />
      <History d={data} />
    </div>
  );
}

/** A detail section: a thin rule above, a quiet heading, then content. */
function Part({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="min-w-0 border-t border-cloud-200 pt-4">
      <div className="flex items-baseline justify-between gap-3">
        <h4 className="font-sans text-sm font-medium tracking-normal text-ink-muted">{title}</h4>
        {aside}
      </div>
      {children}
    </section>
  );
}

const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];

/** One plain sentence about what the plane is doing. */
function RightNow({ d }: { d: AircraftDetail }) {
  const l = d.live;
  if (!l) return null;
  if (l.onGround) {
    return (
      <Part title="Right now">
        <p className="mt-1">On the ground{l.groundSpeedKt ? `, taxiing at ${Math.round(l.groundSpeedKt * 1.15)} mph` : ''}.</p>
      </Part>
    );
  }
  // Altitude and speed are on the card above; this says which way it's going.
  const vr = l.verticalRateFpm ?? 0;
  const phase = vr > 400 ? 'Climbing' : vr < -400 ? 'Descending' : 'Flying level';
  const rate = Math.abs(Math.round(vr / 100) * 100).toLocaleString();
  const heading = l.trackDeg != null ? COMPASS[Math.round(l.trackDeg / 45) % 8] : null;
  return (
    <Part title="Right now">
      <p className="mt-1 leading-relaxed">
        {phase}
        {phase !== 'Flying level' && ` ${rate} ft a minute`}
        {heading && `, heading ${heading}`}.
      </p>
    </Part>
  );
}

/** Build year, exact model, owner and registration, from the FAA registry. */
function About({ d }: { d: AircraftDetail }) {
  const r = d.registry;
  if (!r) {
    return (
      <Part title="About this aircraft">
        <p className="mt-1">
          {d.registration ? `${d.registration} is` : 'This plane is'} registered outside the US, so its build year and owner
          are not in the FAA registry.
        </p>
      </Part>
    );
  }
  const tag = ageTag(r.yearBuilt);
  const facts: [string, string | null][] = [
    ['Built', r.yearBuilt ? `${r.yearBuilt}, ${fmtAge(r.yearBuilt)} old` : null],
    ['Model', [r.manufacturer, r.model].filter(Boolean).join(' ') || null],
    ['Serial number', r.serial],
    ['Seats', r.seats ? r.seats.toLocaleString() : null],
    ['Registered to', r.owner ? `${r.owner}${r.ownerPlace ? `, ${r.ownerPlace}` : ''}` : 'Private owner'],
    ['Registered since', r.registeredOn ? fmtMonthYear(r.registeredOn) : null],
  ];

  return (
    <Part
      title="About this aircraft"
      aside={
        tag && <span className={`text-sm font-medium ${tag === 'Vintage' ? 'text-tier-legendary-ink' : 'text-tier-uncommon-ink'}`}>{tag}</span>
      }
    >
      <p className="mt-1.5">
        <FlightData text={r.nNumber} />
      </p>
      <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-1">
        {facts
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-ink-muted">{k}</dt>
              <dd className="min-w-0 truncate" title={v!}>
                {v}
              </dd>
            </div>
          ))}
      </dl>
      <p className="mt-2 text-sm text-ink-faint">Source: FAA aircraft registry.</p>
    </Part>
  );
}

const fmtMonthYear = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });

function History({ d }: { d: AircraftDetail }) {
  const { daysSeen, firstSeen, recent } = d.history;
  return (
    <Part title="History over St. Louis">
      <p className="mt-1">
        {d.registration ? `${d.registration} has` : 'This plane has'} been seen on{' '}
        <span className="font-semibold">
          {daysSeen} {daysSeen === 1 ? 'day' : 'days'}
        </span>
        {firstSeen ? ` since ${fmtDate(firstSeen)}` : ''}.
      </p>
      {recent.length > 0 && (
        <table className="mt-2 w-full">
          <thead className="border-b border-cloud-200 text-left text-sm text-ink-faint">
            <tr>
              <th className="py-1 font-normal">Day</th>
              <th className="py-1 font-normal">Flight</th>
              <th className="py-1 text-right font-normal">Closest</th>
              <th className="py-1 text-right font-normal">Highest</th>
            </tr>
          </thead>
          <tbody className="font-mono text-sm uppercase">
            {recent.slice(0, 6).map((r) => (
              <tr key={r.day}>
                <td className="py-1 font-sans normal-case">{fmtDate(r.day)}</td>
                <td className="py-1">{r.callsign}</td>
                <td className="py-1 text-right">{r.closestKm} km</td>
                <td className="py-1 text-right">{r.maxAltitudeFt.toLocaleString()} ft</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Part>
  );
}
