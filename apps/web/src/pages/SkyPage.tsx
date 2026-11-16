import { OVERFLIGHT_RANGE_KM, OVERHEAD_KM, type SkyNowResponse, type SkyPass, type SkyPlane } from '@tw/shared';
import { ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { HomeStatus } from '../components/HomeStatus.tsx';
import { useSkyNow } from '../lib/api.ts';
import { compass } from '../lib/format.ts';
import { useSpot } from '../lib/spot.tsx';

const fmtFt = (ft: number) => `${ft.toLocaleString()} ft`;
const fmtM = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
const fmtTime = (iso: string | number) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function ago(iso: string) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h} h ${min % 60} min ago` : `at ${fmtTime(iso)}`;
}

/** "Southwest Boeing 737-800", or the callsign when the airline isn't known. */
const planeName = (p: { airlineName: string | null; callsign: string; typeName: string }) =>
  `${p.airlineName ?? p.callsign} ${p.typeName}`.trim();

function motion(fpm: number | null) {
  if (fpm == null || Math.abs(fpm) < 300) return 'level';
  return fpm < 0 ? 'descending' : 'climbing';
}

/**
 * Home Sky: what is flying over your home right now, what passed today, and the latest passes.
 * Everything is measured from your home cell (~1 km), never your exact address.
 */
export function SkyPage() {
  const { spot } = useSpot();
  const sky = useSkyNow(spot ? `${spot.lat.toFixed(2)},${spot.lon.toFixed(2)}` : 'none');
  const data = sky.data;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl px-4 pb-20 pt-10 lg:px-8">
        <p className="text-sm text-ink-muted">
          Within {OVERFLIGHT_RANGE_KM} km of your home
          {data?.generatedAt ? ` · as of ${new Date(data.generatedAt).toLocaleTimeString()}` : ''}
        </p>
        <h1 className="mt-1 text-5xl leading-none">Your sky</h1>

        {sky.isError && <p className="mt-8 text-ink-muted">Can’t reach Tailwind’s server right now.</p>}
        {data && !data.collectorOnline && (
          <p className="mt-8 text-ink-muted">Live data is paused (the collector isn’t running), so nothing new is being logged.</p>
        )}

        {data && !data.home && (
          <section className="mt-10 border-t border-cloud-200 pt-6">
            <p className="max-w-prose text-lg">Tailwind needs your home to tell you what flies over it.</p>
            <HomeStatus className="mt-3" />
          </section>
        )}

        {data?.home && (
          <>
            <Overhead data={data} />
            <Today data={data} />
            <Recent passes={data.recent} />
          </>
        )}
      </div>
    </div>
  );
}

function Overhead({ data }: { data: SkyNowResponse }) {
  const [first, ...others] = data.now;
  if (!first) {
    const last = data.recent[0];
    return (
      <section aria-label="Overhead now" className="mt-10 border-t border-cloud-200 pt-6">
        <p className="font-display text-4xl font-medium leading-tight">Quiet overhead.</p>
        <p className="mt-2 max-w-prose text-ink-muted">
          {last
            ? `The last plane passed ${ago(last.endedAt)}: ${planeName(last)}, ${fmtM(last.closestM)} away at ${fmtFt(last.altAtClosestFt)}.`
            : 'No planes logged over your home yet. Passes show up here as they happen.'}
        </p>
      </section>
    );
  }
  return (
    <section aria-label="Overhead now" className="mt-10 border-t border-cloud-200 pt-6">
      <p className="text-sm font-medium uppercase tracking-wide text-ink-muted">
        {first.distanceM <= OVERHEAD_KM * 1000 ? 'Overhead now' : 'Passing nearby now'}
      </p>
      <NowPlane plane={first} lead />
      {others.length > 0 && (
        <ul className="mt-6 border-t border-cloud-200">
          {others.map((p) => (
            <li key={p.hex} className="border-b border-cloud-200 py-3">
              <NowPlane plane={p} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function NowPlane({ plane: p, lead = false }: { plane: SkyPlane; lead?: boolean }) {
  const where = `${fmtM(p.distanceM)} ${compass(p.bearingDeg)} of you`;
  const route = p.route ? `${p.route.from} → ${p.route.to}` : null;
  const facts = [fmtFt(p.altitudeFt), where, motion(p.verticalRateFpm), route].filter(Boolean).join(' · ');
  return (
    <div className={lead ? 'mt-1' : ''}>
      <p className={lead ? 'font-display text-4xl font-medium leading-tight' : 'font-display text-xl font-medium'}>
        {planeName(p)} <span className="text-ink-faint">{p.callsign}</span>
      </p>
      <p className={`${lead ? 'mt-2 text-lg' : 'mt-0.5'} text-ink-muted`}>{facts}</p>
    </div>
  );
}

const Num = ({ children }: { children: ReactNode }) => <span className="font-display text-xl font-semibold">{children}</span>;

function Today({ data }: { data: SkyNowResponse }) {
  const { passes, overhead, lowestOverheadFt } = data.today;
  return (
    <section aria-label="Today" className="mt-10 border-t border-cloud-200 pt-6">
      <h2 className="text-2xl">Today</h2>
      <p className="mt-2 max-w-prose text-lg">
        {passes === 0 ? (
          `No planes have passed within ${OVERFLIGHT_RANGE_KM} km yet today.`
        ) : (
          <>
            <Num>{passes}</Num> {passes === 1 ? 'plane' : 'planes'} passed within {OVERFLIGHT_RANGE_KM} km, <Num>{overhead}</Num> of
            them overhead (within {OVERHEAD_KM} km).
            {lowestOverheadFt != null && (
              <>
                {' '}
                The lowest flew over at <Num>{fmtFt(lowestOverheadFt)}</Num>.
              </>
            )}
          </>
        )}
      </p>
      <Link to="/sky/report" className="mt-3 inline-flex items-center gap-1.5 font-medium text-ink underline decoration-cloud-300 underline-offset-4 hover:decoration-ink">
        By hour, lowest passes and past days
        <ArrowRight size={16} strokeWidth={2} aria-hidden />
      </Link>
    </section>
  );
}

function Recent({ passes }: { passes: SkyPass[] }) {
  if (passes.length === 0) return null;
  return (
    <section aria-label="Recent passes" className="mt-10 border-t border-cloud-200 pt-6">
      <h2 className="text-2xl">Recent passes</h2>
      <table className="mt-4 w-full text-left">
        <thead className="text-sm text-ink-muted">
          <tr className="border-b border-cloud-200">
            <th className="py-2 pr-4 font-medium">Time</th>
            <th className="py-2 pr-4 font-medium">Plane</th>
            <th className="py-2 pr-4 text-right font-medium">Closest</th>
            <th className="py-2 pr-4 text-right font-medium">Altitude</th>
            <th className="hidden py-2 font-medium sm:table-cell">Heading</th>
          </tr>
        </thead>
        <tbody>
          {passes.map((p) => (
            <tr key={p.id} className="border-b border-cloud-200 align-baseline">
              <td className="whitespace-nowrap py-3 pr-4 font-display text-ink-muted">{fmtTime(p.endedAt)}</td>
              <td className="py-3 pr-4">
                {planeName(p)} <span className="font-display text-ink-faint">{p.callsign}</span>
              </td>
              <td className={`whitespace-nowrap py-3 pr-4 text-right font-display ${p.closestM <= OVERHEAD_KM * 1000 ? 'font-semibold' : ''}`}>
                {fmtM(p.closestM)}
              </td>
              <td className="whitespace-nowrap py-3 pr-4 text-right font-display">{fmtFt(p.altAtClosestFt)}</td>
              <td className="hidden py-3 font-display text-ink-muted sm:table-cell">{p.trackDeg != null ? compass(p.trackDeg) : '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-sm text-ink-muted">
        Distances are from the center of your home area (about 1 km across). Bold means it came overhead. Airliners only for now.
      </p>
    </section>
  );
}
