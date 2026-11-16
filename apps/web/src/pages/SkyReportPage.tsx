import { NIGHT_END_H, NIGHT_START_H, OVERFLIGHT_RANGE_KM, OVERHEAD_KM, type SkyReportResponse } from '@tw/shared';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Segmented } from '../components/Button.tsx';
import { HomeStatus } from '../components/HomeStatus.tsx';
import { hourLabel, HourChart } from '../components/HourChart.tsx';
import { useSkyReport } from '../lib/api.ts';
import { useSpot } from '../lib/spot.tsx';

type Period = 'day' | 'week' | 'month';
const LENGTH: Record<Period, number> = { day: 1, week: 7, month: 30 };

/** Local YYYY-MM-DD for a Date (the browser's time zone). */
const isoLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Shift a YYYY-MM-DD date by whole days. */
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const asDate = (iso: string) => new Date(`${iso}T12:00:00`);
const fmtDay = (iso: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) => asDate(iso).toLocaleDateString([], opts);
const fmtFt = (ft: number) => `${ft.toLocaleString()} ft`;
const fmtM = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const Num = ({ children }: { children: ReactNode }) => <span className="font-display text-xl font-semibold">{children}</span>;

/**
 * Home Sky report: how many planes passed over your home in a day, week or month, when, how low,
 * and which ones. Written for a resident who wants to understand (and later document) their sky.
 */
export function SkyReportPage() {
  const { spot } = useSpot();
  const today = isoLocal(new Date());
  const [period, setPeriod] = useState<Period>('day');
  const [end, setEnd] = useState(today);
  const len = LENGTH[period];
  const from = addDays(end, -(len - 1));
  const report = useSkyReport(from, end, spot ? `${spot.lat.toFixed(2)},${spot.lon.toFixed(2)}` : 'none');
  const data = report.data;
  const rangeLabel =
    len === 1
      ? end === today
        ? `Today, ${fmtDay(end, { weekday: 'short', month: 'short', day: 'numeric' })}`
        : fmtDay(end, { weekday: 'short', month: 'short', day: 'numeric' })
      : `${fmtDay(from)} – ${fmtDay(end)}`;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl px-4 pb-20 pt-10 lg:px-8">
        <Link to="/sky" className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink">
          <ArrowLeft size={16} strokeWidth={2} aria-hidden /> Your sky
        </Link>
        <h1 className="mt-2 text-5xl leading-none">Sky report</h1>

        <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
          <Segmented
            label="Report period"
            value={period}
            onChange={(p) => {
              setPeriod(p);
              setEnd(today);
            }}
            options={[
              { value: 'day', label: 'Day' },
              { value: 'week', label: 'Week' },
              { value: 'month', label: '30 days' },
            ]}
          />
          <div className="flex items-center gap-1">
            <StepButton label="Earlier" onClick={() => setEnd(addDays(end, -len))}>
              <ChevronLeft size={20} strokeWidth={2} aria-hidden />
            </StepButton>
            <p className="min-w-40 text-center font-display text-lg font-medium" aria-live="polite">
              {rangeLabel}
            </p>
            <StepButton label="Later" disabled={end >= today} onClick={() => setEnd(addDays(end, len) > today ? today : addDays(end, len))}>
              <ChevronRight size={20} strokeWidth={2} aria-hidden />
            </StepButton>
          </div>
        </div>

        {report.isError && <p className="mt-8 text-ink-muted">Can’t load the report right now.</p>}

        {data && !data.home && (
          <section className="mt-10 border-t border-cloud-200 pt-6">
            <p className="max-w-prose text-lg">Set your home to see what flies over it.</p>
            <HomeStatus className="mt-3" />
          </section>
        )}

        {data?.home && <Report data={data} days={len} />}
      </div>
    </div>
  );
}

function StepButton({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-10 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-cloud-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-dark disabled:opacity-30 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  );
}

function Report({ data, days }: { data: SkyReportResponse; days: number }) {
  const t = data.totals;
  const since = data.loggingSince ? new Date(data.loggingSince).getTime() : null;
  const partial = since != null && since > asDate(data.from).setHours(0, 0, 0, 0) ? data.loggingSince : null;
  const busiest = data.byHour.reduce((a, b) => (b.passes > a.passes ? b : a), data.byHour[0]!);
  const night = `${hourLabel(NIGHT_START_H)}–${hourLabel(NIGHT_END_H)}`;

  if (since == null || since > asDate(data.to).setHours(23, 59, 59, 999)) {
    return (
      <section className="mt-10 border-t border-cloud-200 pt-6">
        <p className="max-w-prose text-lg">
          {data.loggingSince
            ? `Tailwind started logging your sky on ${fmtWhen(data.loggingSince)}, after this period.`
            : 'Nothing logged over your home yet. Tailwind records every airliner that passes within 5 km from now on.'}
        </p>
      </section>
    );
  }

  return (
    <>
      {partial && (
        <p className="mt-6 max-w-prose text-sm text-ink-muted">
          Logging for your home began {fmtWhen(partial)}, so this period isn’t complete.
        </p>
      )}

      <section aria-label="Summary" className="mt-8 border-t border-cloud-200 pt-6">
        <p className="max-w-prose text-lg leading-relaxed">
          <Num>{t.passes.toLocaleString()}</Num> {t.passes === 1 ? 'plane' : 'planes'} passed within {OVERFLIGHT_RANGE_KM} km
          {days > 1 && t.passes > 0 && <> (about {Math.round(t.passes / days)} a day)</>}. <Num>{t.overhead.toLocaleString()}</Num> came
          overhead (within {OVERHEAD_KM} km). <Num>{t.night.toLocaleString()}</Num> passed at night ({night})
          {t.night > 0 && <>, {t.nightOverhead} of them overhead</>}.
          {t.medianOverheadFt != null && t.lowestOverheadFt != null && (
            <>
              {' '}
              Overhead planes flew at <Num>{fmtFt(t.medianOverheadFt)}</Num> typically; the lowest at <Num>{fmtFt(t.lowestOverheadFt)}</Num>.
            </>
          )}
        </p>
      </section>

      <section aria-label="By hour" className="mt-10 border-t border-cloud-200 pt-6">
        <h2 className="text-2xl">By hour of day</h2>
        <p className="mt-1 text-ink-muted">
          {busiest.passes > 0
            ? `Busiest hour: ${hourLabel(busiest.hour)}–${hourLabel((busiest.hour + 1) % 24)}, ${busiest.passes} ${busiest.passes === 1 ? 'pass' : 'passes'}${days > 1 ? ' over the period' : ''}.`
            : 'No passes in this period.'}
        </p>
        <div className="mt-5">
          <HourChart byHour={data.byHour} days={days} />
        </div>
      </section>

      {days > 1 && (
        <section aria-label="By day" className="mt-10 border-t border-cloud-200 pt-6">
          <h2 className="text-2xl">By day</h2>
          <table className="mt-4 w-full max-w-lg text-left">
            <thead className="text-sm text-ink-muted">
              <tr className="border-b border-cloud-200">
                <th className="py-2 pr-4 font-medium">Day</th>
                <th className="py-2 pr-4 text-right font-medium">Passes</th>
                <th className="py-2 pr-4 text-right font-medium">Overhead</th>
                <th className="py-2 text-right font-medium">Night</th>
              </tr>
            </thead>
            <tbody className="font-display">
              {[...data.byDay].reverse().map((d) => (
                <tr key={d.date} className="border-b border-cloud-200">
                  <td className="py-1.5 pr-4 text-ink-muted">{fmtDay(d.date, { weekday: 'short', month: 'short', day: 'numeric' })}</td>
                  <td className="py-1.5 pr-4 text-right">{d.passes}</td>
                  <td className="py-1.5 pr-4 text-right">{d.overhead}</td>
                  <td className="py-1.5 text-right">{d.night}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {data.lowest.length > 0 && (
        <section aria-label="Lowest overhead passes" className="mt-10 border-t border-cloud-200 pt-6">
          <h2 className="text-2xl">Lowest overhead passes</h2>
          <table className="mt-4 w-full text-left">
            <thead className="text-sm text-ink-muted">
              <tr className="border-b border-cloud-200">
                <th className="py-2 pr-4 font-medium">When</th>
                <th className="py-2 pr-4 font-medium">Plane</th>
                <th className="py-2 pr-4 text-right font-medium">Closest</th>
                <th className="py-2 text-right font-medium">Altitude</th>
              </tr>
            </thead>
            <tbody>
              {data.lowest.map((p) => (
                <tr key={p.id} className="border-b border-cloud-200 align-baseline">
                  <td className="whitespace-nowrap py-3 pr-4 font-display text-ink-muted">{fmtWhen(p.startedAt)}</td>
                  <td className="py-3 pr-4">
                    {p.airlineName ?? p.callsign} {p.typeName} <span className="font-display text-ink-faint">{p.callsign}</span>
                  </td>
                  <td className="whitespace-nowrap py-3 pr-4 text-right font-display">{fmtM(p.closestM)}</td>
                  <td className="whitespace-nowrap py-3 text-right font-display font-semibold">{fmtFt(p.altAtClosestFt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {t.passes > 0 && (
        <section aria-label="Most common" className="mt-10 grid gap-10 border-t border-cloud-200 pt-6 sm:grid-cols-2">
          <TopList title="Most common aircraft" rows={data.topTypes.map((r) => ({ key: r.typeCode, label: r.typeName, n: r.passes }))} />
          <TopList title="Most common airlines" rows={data.topAirlines.map((r) => ({ key: r.airlineIcao, label: r.airlineName ?? r.airlineIcao, n: r.passes }))} />
        </section>
      )}

      <p className="mt-10 max-w-prose border-t border-cloud-200 pt-6 text-sm text-ink-muted">
        How this is counted: one pass is one airliner coming within {OVERFLIGHT_RANGE_KM} km of the center of your home area (about 1 km
        across, never your exact address). Distance is measured along the ground; altitude is the plane’s reported altitude at its closest
        point. Times are local. Helicopters and private planes aren’t counted yet. Live positions from adsb.fi and adsb.lol.
      </p>
    </>
  );
}

function TopList({ title, rows }: { title: string; rows: { key: string; label: string; n: number }[] }) {
  return (
    <div>
      <h2 className="text-2xl">{title}</h2>
      <ol className="mt-3 border-t border-cloud-200">
        {rows.map((r) => (
          <li key={r.key} className="flex items-baseline justify-between gap-4 border-b border-cloud-200 py-2">
            <span>{r.label}</span>
            <span className="font-display text-ink-muted">{r.n}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
