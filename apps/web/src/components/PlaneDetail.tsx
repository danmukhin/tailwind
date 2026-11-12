import { haversineKm, type AircraftDetail, type RouteEnd } from '@tw/shared';
import { useState } from 'react';
import { useAircraft } from '../lib/api.ts';
import { CORAL, fmtDate, INK, INK_FAINT, PLANE_PATH, SKY_200, TIER_HEX } from '../lib/format.ts';

/** Route, recent track, altitude profile and sighting history for one plane. */
export function PlaneDetail({ hex }: { hex: string }) {
  const { data, isLoading, isError } = useAircraft(hex);

  if (isLoading) return <p className="py-3 text-sm text-ink-muted">Loading flight details…</p>;
  if (isError || !data) return <p className="py-3 text-sm text-ink-muted">No details for this plane yet.</p>;

  return (
    <div className="grid gap-2 py-2">
      <RouteBlock d={data} />
      <TrackMap d={data} />
      <AltitudeProfile trail={data.trail} />
      <History d={data} />
    </div>
  );
}

const place = (e: RouteEnd) => e.name?.replace(/ International| Airport|International Airport/g, '').trim() || e.icao || 'Unknown';

function RouteBlock({ d }: { d: AircraftDetail }) {
  const r = d.route;
  if (!r) {
    return (
      <section className="rounded-lg bg-cloud px-4 py-3">
        <h4 className="text-sm font-medium text-ink-muted">Route</h4>
        <p className="mt-1 text-sm">No published route for this flight number.</p>
      </section>
    );
  }

  // How far along: distance flown / (flown + remaining).
  let progress: number | null = null;
  if (r.confirmed && d.live && r.from.lat != null && r.from.lon != null && r.to.lat != null && r.to.lon != null) {
    const flown = haversineKm(r.from.lat, r.from.lon, d.live.lat, d.live.lon);
    const left = haversineKm(d.live.lat, d.live.lon, r.to.lat, r.to.lon);
    progress = flown / (flown + left);
  }

  return (
    <section className="rounded-lg bg-cloud px-4 py-3">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="font-display text-3xl font-semibold leading-none">{r.from.iata ?? r.from.icao}</p>
          <p className="mt-1 truncate text-sm text-ink-muted">{place(r.from)}</p>
        </div>
        <div className="min-w-0 flex-1 pt-3">
          <div className="relative h-1 rounded-full bg-cloud-200">
            {progress != null && (
              <>
                <div className="absolute inset-y-0 left-0 rounded-full bg-coral" style={{ width: `${progress * 100}%` }} />
                <svg
                  viewBox="0 0 24 24"
                  className="absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rotate-90 fill-ink"
                  style={{ left: `${progress * 100}%` }}
                  aria-hidden
                >
                  <path d={PLANE_PATH} />
                </svg>
              </>
            )}
          </div>
          <p className="mt-2 text-center text-xs text-ink-muted">
            {progress != null ? `${Math.round(progress * 100)}% of the way` : 'Listed route; may be another leg of this flight number'}
          </p>
        </div>
        <div className="min-w-0 text-right">
          <p className="font-display text-3xl font-semibold leading-none">{r.to.iata ?? r.to.icao}</p>
          <p className="mt-1 truncate text-sm text-ink-muted">{place(r.to)}</p>
        </div>
      </div>
    </section>
  );
}

/** Mini map: the route line, the last ~30 minutes of track, and the plane. */
function TrackMap({ d }: { d: AircraftDetail }) {
  const pts: [number, number][] = d.trail.map(([lat, lon]) => [lat, lon]);
  const r = d.route?.confirmed ? d.route : null;
  const ends: [number, number][] =
    r && r.from.lat != null && r.from.lon != null && r.to.lat != null && r.to.lon != null
      ? [
          [r.from.lat, r.from.lon],
          [r.to.lat, r.to.lon],
        ]
      : [];
  const all = [...pts, ...ends];
  if (all.length < 2) {
    return (
      <section className="flex items-center rounded-lg bg-cloud px-4 py-3 text-sm text-ink-muted">
        The track appears after the plane has been followed for a minute.
      </section>
    );
  }

  // Equirectangular projection with longitude scaled by latitude; fit to the box.
  const W = 320;
  const H = 180;
  const pad = 14;
  const midLat = all.reduce((s, p) => s + p[0], 0) / all.length;
  const kx = Math.cos((midLat * Math.PI) / 180);
  const xs = all.map((p) => p[1] * kx);
  const ys = all.map((p) => p[0]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const s = Math.min((W - pad * 2) / (maxX - minX || 1e-6), (H - pad * 2) / (maxY - minY || 1e-6));
  const ox = (W - (maxX - minX) * s) / 2;
  const oy = (H - (maxY - minY) * s) / 2;
  const proj = ([lat, lon]: [number, number]) => [ox + (lon * kx - minX) * s, H - (oy + (lat - minY) * s)] as const;

  const trailPath = pts.map((p, i) => `${i ? 'L' : 'M'}${proj(p).join(' ')}`).join(' ');
  const last = d.live ? proj([d.live.lat, d.live.lon]) : pts.length ? proj(pts[pts.length - 1]!) : null;
  const tier = d.live?.tier ?? 'common';

  return (
    <section className="rounded-lg bg-cloud px-4 py-3">
      <h4 className="text-sm font-medium text-ink-muted">Track, last {Math.round(pts.length / 6)} min</h4>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label="Map of the plane's recent track">
        {ends.length === 2 && (
          <>
            <line
              x1={proj(ends[0]!)[0]}
              y1={proj(ends[0]!)[1]}
              x2={proj(ends[1]!)[0]}
              y2={proj(ends[1]!)[1]}
              stroke={SKY_200}
              strokeWidth="2"
              strokeDasharray="4 4"
            />
            {ends.map((e, i) => (
              <g key={i}>
                <circle cx={proj(e)[0]} cy={proj(e)[1]} r="4" fill="#FFFFFF" stroke={INK} strokeWidth="1.5" />
                <text x={proj(e)[0]} y={proj(e)[1] - 8} textAnchor="middle" fontSize="11" fontFamily="Outfit" fontWeight="600" fill={INK}>
                  {i === 0 ? r?.from.iata : r?.to.iata}
                </text>
              </g>
            ))}
          </>
        )}
        <path d={trailPath} fill="none" stroke={CORAL} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        {last && (
          <path
            d={PLANE_PATH}
            transform={`translate(${last[0]} ${last[1]}) rotate(${d.live?.trackDeg ?? 0}) translate(-8 -8) scale(0.667)`}
            fill={tier === 'common' ? INK : TIER_HEX[tier]}
            stroke="#FFFFFF"
            strokeWidth="1.2"
          />
        )}
      </svg>
    </section>
  );
}

/** Single-series line: altitude over the recorded track, with a hover crosshair. */
function AltitudeProfile({ trail }: { trail: AircraftDetail['trail'] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (trail.length < 3) return null;

  const W = 320;
  const H = 120;
  const L = 40;
  const B = 18;
  const t0 = trail[0]![3];
  const t1 = trail[trail.length - 1]![3];
  const maxAlt = Math.max(1000, ...trail.map((p) => p[2]));
  const top = Math.ceil(maxAlt / 5000) * 5000;
  const x = (t: number) => L + ((t - t0) / (t1 - t0 || 1)) * (W - L - 6);
  const y = (a: number) => H - B - (a / top) * (H - B - 8);
  const line = trail.map((p, i) => `${i ? 'L' : 'M'}${x(p[3]).toFixed(1)} ${y(p[2]).toFixed(1)}`).join(' ');
  const h = hover != null ? trail[hover] : null;

  return (
    <section className="rounded-lg bg-cloud px-4 py-3">
      <h4 className="text-sm font-medium text-ink-muted">Altitude</h4>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="mt-2 w-full touch-none"
        role="img"
        aria-label={`Altitude over the last ${Math.round((t1 - t0) / 60000)} minutes, now ${trail[trail.length - 1]![2].toLocaleString()} ft`}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - rect.left) / rect.width) * W;
          let best = 0;
          for (let i = 1; i < trail.length; i++) if (Math.abs(x(trail[i]![3]) - px) < Math.abs(x(trail[best]![3]) - px)) best = i;
          setHover(best);
        }}
        onPointerLeave={() => setHover(null)}
      >
        {[0, top / 2, top].map((a) => (
          <g key={a}>
            <line x1={L} x2={W - 6} y1={y(a)} y2={y(a)} stroke={SKY_200} strokeWidth="1" />
            <text x={L - 6} y={y(a) + 3.5} textAnchor="end" fontSize="10" fill={INK_FAINT} fontFamily="Work Sans">
              {a >= 1000 ? `${a / 1000}k` : a}
            </text>
          </g>
        ))}
        <text x={L} y={H - 4} fontSize="10" fill={INK_FAINT} fontFamily="Work Sans">
          {Math.round((t1 - t0) / 60000)} min ago
        </text>
        <text x={W - 6} y={H - 4} textAnchor="end" fontSize="10" fill={INK_FAINT} fontFamily="Work Sans">
          now
        </text>
        <path d={line} fill="none" stroke={CORAL} strokeWidth="2" strokeLinejoin="round" />
        {h && (
          <g>
            <line x1={x(h[3])} x2={x(h[3])} y1={8} y2={H - B} stroke={INK} strokeOpacity="0.3" />
            <circle cx={x(h[3])} cy={y(h[2])} r="4" fill={CORAL} stroke="#FFFFFF" strokeWidth="2" />
            <text
              x={Math.min(Math.max(x(h[3]), L + 30), W - 40)}
              y={14}
              textAnchor="middle"
              fontSize="11"
              fontWeight="600"
              fill={INK}
              fontFamily="Work Sans"
            >
              {h[2].toLocaleString()} ft, {Math.max(0, Math.round((t1 - h[3]) / 60000))} min ago
            </text>
          </g>
        )}
      </svg>
    </section>
  );
}

function History({ d }: { d: AircraftDetail }) {
  const { daysSeen, firstSeen, recent } = d.history;
  return (
    <section className="rounded-lg bg-cloud px-4 py-3">
      <h4 className="text-sm font-medium text-ink-muted">History over St. Louis</h4>
      <p className="mt-1 text-sm">
        {d.registration ? `${d.registration} has` : 'This plane has'} been seen on{' '}
        <span className="font-semibold">
          {daysSeen} {daysSeen === 1 ? 'day' : 'days'}
        </span>
        {firstSeen ? ` since ${fmtDate(firstSeen)}` : ''}.
      </p>
      {recent.length > 0 && (
        <table className="mt-2 w-full text-sm">
          <thead className="text-left text-xs text-ink-faint">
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
                <td className="py-0.5">{fmtDate(r.day)}</td>
                <td className="py-0.5">{r.callsign}</td>
                <td className="py-0.5 text-right">{r.closestKm} km</td>
                <td className="py-0.5 text-right">{r.maxAltitudeFt.toLocaleString()} ft</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
