import { haversineKm, type AircraftDetail, type RouteEnd } from '@tw/shared';
import type { ReactNode } from 'react';
import { useAircraft } from '../lib/api.ts';
import { ageTag, fmtAge, fmtDate } from '../lib/format.ts';

/** Route, what the plane is doing right now, the airframe, and sighting history. */
export function PlaneDetail({ hex }: { hex: string }) {
  const { data, isLoading, isError } = useAircraft(hex);

  if (isLoading) return <p className="mt-4 text-ink-muted">Loading flight details…</p>;
  if (isError || !data) return <p className="mt-4 text-ink-muted">No details for this plane yet.</p>;

  return (
    <div className="mt-5 grid min-w-0 gap-5">
      <RouteBlock d={data} />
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

const place = (e: RouteEnd) =>
  e.name?.replace(/International Airport| International| Airport/g, '').trim() || e.icao || 'Unknown airport';

/** Origin and destination, then how far along the flight is. */
function RouteBlock({ d }: { d: AircraftDetail }) {
  const r = d.route;
  if (!r) {
    return (
      <Part title="Route">
        <p className="mt-1">We can't confirm where this flight is going right now.</p>
      </Part>
    );
  }

  // How far along: distance flown / (flown + remaining).
  let progress = 0;
  let kmLeft: number | null = null;
  let eta: string | null = null;
  if (d.live && r.from.lat != null && r.from.lon != null && r.to.lat != null && r.to.lon != null) {
    const flown = haversineKm(r.from.lat, r.from.lon, d.live.lat, d.live.lon);
    kmLeft = haversineKm(d.live.lat, d.live.lon, r.to.lat, r.to.lon);
    progress = flown / (flown + kmLeft);
    // Rough arrival: remaining distance at current ground speed, plus ~15 min for approach.
    const kmh = (d.live.groundSpeedKt ?? 0) * 1.852;
    // Skip it when the plane is down low far from its destination (likely diverting).
    if (kmh > 250 && (d.live.altitudeFt > 10_000 || kmLeft < 150)) {
      eta = new Date(Date.now() + (kmLeft / kmh + 0.25) * 3600_000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    }
  }

  return (
    <Part title="Route">
      <div className="mt-1.5 grid gap-1">
        <Endpoint code={r.from.iata ?? r.from.icao} name={place(r.from)} />
        <Endpoint code={r.to.iata ?? r.to.icao} name={place(r.to)} />
      </div>
      <div className="mt-3 h-1 overflow-hidden rounded-sm bg-cloud-200">
        <div className="h-full bg-ink" style={{ width: `${Math.round(progress * 100)}%` }} />
      </div>
      <p className="tabular mt-1.5 text-sm text-ink-muted">
        {Math.round(progress * 100)}% of the way{kmLeft != null ? `, ${Math.round(kmLeft).toLocaleString()} km to go` : ''}
        {eta ? `, lands about ${eta}` : ''}
      </p>
    </Part>
  );
}

function Endpoint({ code, name }: { code: string | null; name: string }) {
  return (
    <div className="flex min-w-0 items-baseline gap-3">
      <span className="w-12 shrink-0 font-display text-2xl font-semibold leading-tight">{code ?? '—'}</span>
      <span className="min-w-0 truncate" title={name}>
        {name}
      </span>
    </div>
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
  const vr = l.verticalRateFpm ?? 0;
  const phase = vr > 400 ? 'climbing' : vr < -400 ? 'descending' : 'level';
  const mph = l.groundSpeedKt != null ? Math.round(l.groundSpeedKt * 1.151) : null;
  const heading = l.trackDeg != null ? COMPASS[Math.round(l.trackDeg / 45) % 8] : null;
  const verb = phase === 'level' ? 'Flying level at' : phase === 'climbing' ? 'Climbing through' : 'Descending through';
  return (
    <Part title="Right now">
      <p className="mt-1 leading-relaxed">
        {verb} <span className="tabular font-semibold">{Math.round(l.altitudeFt).toLocaleString()} ft</span>
        {mph != null && (
          <>
            {' '}at <span className="tabular font-semibold">{mph} mph</span>
          </>
        )}
        {heading && <>, heading {heading}</>}
        {phase !== 'level' && <span className="text-ink-muted"> ({Math.abs(Math.round(vr / 100) * 100).toLocaleString()} ft a minute)</span>}.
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
      <p className="mt-1 font-display text-2xl font-semibold">{r.nNumber}</p>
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
          <tbody className="tabular">
            {recent.slice(0, 6).map((r) => (
              <tr key={r.day}>
                <td className="py-1">{fmtDate(r.day)}</td>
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
