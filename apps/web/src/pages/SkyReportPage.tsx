import { NIGHT_END_H, NIGHT_START_H, OVERFLIGHT_RANGE_KM, OVERHEAD_KM, type SkyReportResponse } from '@tw/shared';
import { ArrowLeft, ChevronLeft, ChevronRight, Printer } from 'lucide-react';
import { type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Button, Segmented } from '../components/Button.tsx';
import { HomeStatus } from '../components/HomeStatus.tsx';
import { hourLabel, HourChart } from '../components/HourChart.tsx';
import { useSkyReport } from '../lib/api.ts';
import { fmtFt, fmtM } from '../lib/skyFormat.ts';
import { useSpot } from '../lib/spot.tsx';
import { usePageTour } from '../lib/tour.tsx';
import { REPORT_TOUR } from '../lib/tours.ts';

type Period = 'day' | 'week' | 'month';
const LENGTH: Record<Period, number> = { day: 1, week: 7, month: 30 };

/** Local YYYY-MM-DD for a Date (the browser's time zone). */
const isoLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Shift a YYYY-MM-DD date by whole days. */
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const asDate = (iso: string) => new Date(`${iso}T12:00:00`);
const fmtDay = (iso: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) => asDate(iso).toLocaleDateString([], opts);
const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const days = (n: number) => (n === 1 ? '1 day' : `${n} days`);

const Num = ({ children }: { children: ReactNode }) => <span className="font-display text-xl font-semibold">{children}</span>;

/**
 * Home Sky report: how many planes passed over your home in a day, week or month, when, how low,
 * and which ones. Written for a resident who wants to understand (and later document) their sky.
 */
export function SkyReportPage() {
  const { spot } = useSpot();
  const today = isoLocal(new Date());
  // Period and end date live in the URL (?period=week&end=2026-11-16) so a report can be reopened or bookmarked.
  const [params, setParams] = useSearchParams();
  const rawPeriod = params.get('period');
  const period: Period = rawPeriod === 'week' || rawPeriod === 'month' ? rawPeriod : 'day';
  const rawEnd = params.get('end');
  const end = rawEnd && /^\d{4}-\d{2}-\d{2}$/.test(rawEnd) && rawEnd <= today ? rawEnd : today;
  const go = (p: Period, e: string) => setParams(p === 'day' && e === today ? {} : { period: p, end: e }, { replace: true });
  const setPeriod = (p: Period) => go(p, today);
  const setEnd = (e: string) => go(period, e);
  const len = LENGTH[period];
  const from = addDays(end, -(len - 1));
  const report = useSkyReport(from, end, spot ? `${spot.lat.toFixed(2)},${spot.lon.toFixed(2)}` : 'none');
  const data = report.data;
  usePageTour('report', REPORT_TOUR, data?.loggingSince != null);
  const rangeLabel =
    len === 1
      ? end === today
        ? `Today, ${fmtDay(end, { weekday: 'short', month: 'short', day: 'numeric' })}`
        : fmtDay(end, { weekday: 'short', month: 'short', day: 'numeric' })
      : `${fmtDay(from)} – ${fmtDay(end)}`;

  const fullRange =
    len === 1
      ? fmtDay(end, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
      : `${fmtDay(from, { month: 'long', day: 'numeric', year: 'numeric' })} to ${fmtDay(end, { month: 'long', day: 'numeric', year: 'numeric' })}`;

  return (
    <div className="h-full overflow-y-auto print:h-auto print:overflow-visible">
      <div className="mx-auto max-w-4xl px-4 pb-20 pt-10 lg:px-8 print:max-w-none print:p-0">
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-ink print:hidden">
          <ArrowLeft size={16} strokeWidth={2} aria-hidden /> Your sky
        </Link>
        <h1 className="mt-2 text-5xl leading-none print:mt-0 print:text-3xl">
          Sky report<span className="hidden print:inline">: aircraft over my home</span>
        </h1>

        {/* Paper only: what, where and when, so the printout stands on its own. */}
        {data?.home && (
          <dl className="mt-3 hidden gap-x-4 gap-y-0.5 text-sm print:grid print:grid-cols-[max-content_1fr]">
            <dt className="text-ink-muted">Period</dt>
            <dd>
              {fullRange} ({days(len)}, local time)
            </dd>
            <dt className="text-ink-muted">Area</dt>
            <dd>
              Within {OVERFLIGHT_RANGE_KM} km of {Math.abs(data.home.lat).toFixed(2)}° {data.home.lat >= 0 ? 'N' : 'S'},{' '}
              {Math.abs(data.home.lon).toFixed(2)}° {data.home.lon >= 0 ? 'E' : 'W'} (the center of a home area about 1 km across)
            </dd>
            <dt className="text-ink-muted">Prepared</dt>
            <dd>{new Date().toLocaleString([], { dateStyle: 'long', timeStyle: 'short' })} with Tailwind</dd>
          </dl>
        )}

        <div data-tour="report-period" className="mt-6 flex flex-wrap items-end justify-between gap-4 print:hidden">
          <Segmented
            label="Report period"
            value={period}
            onChange={setPeriod}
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
        {data?.home && data.loggingSince && (
          <div data-tour="report-print" className="mt-4 print:hidden">
            <Button variant="secondary" size="sm" icon={Printer} onClick={() => window.print()}>
              Print or save as PDF
            </Button>
          </div>
        )}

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
  // Days before logging began weren't measured: they are unknown, not zero, so they're left out
  // of the by-day table and the daily average.
  const sinceDate = data.loggingSince ? isoLocal(new Date(data.loggingSince)) : null;
  const logged = sinceDate ? data.byDay.filter((d) => d.date >= sinceDate) : [];
  const loggedDays = logged.length;
  const newestFirst = [...logged].reverse();
  // On paper, long periods print the by-day table in 2 or 3 side-by-side columns to save a page.
  const printCols = loggedDays > 14 ? 3 : 2;
  const perCol = Math.ceil(loggedDays / printCols);
  const dayColumns = Array.from({ length: printCols }, (_, i) => newestFirst.slice(i * perCol, (i + 1) * perCol));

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

      <section aria-label="Summary" className="mt-8 border-t border-cloud-200 pt-6 print:mt-4 print:pt-3">
        <p className="max-w-prose text-lg leading-relaxed print:max-w-none print:text-base">
          <Num>{t.passes.toLocaleString()}</Num> {t.passes === 1 ? 'plane' : 'planes'} passed within {OVERFLIGHT_RANGE_KM} km
          {loggedDays > 1 && t.passes > 0 && (
            <>
              {' '}
              (about {Math.round(t.passes / loggedDays)} a day{loggedDays < days ? ` over ${loggedDays} logged days` : ''})
            </>
          )}
          . <Num>{t.overhead.toLocaleString()}</Num> came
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

      <section aria-label="By hour" data-tour="report-hours" className="mt-10 break-inside-avoid border-t border-cloud-200 pt-6 print:mt-5 print:pt-3">
        <h2 className="text-2xl print:text-lg">By hour of day</h2>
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
        <section aria-label="By day" className="mt-10 break-inside-avoid border-t border-cloud-200 pt-6 print:mt-5 print:pt-3">
          <h2 className="text-2xl print:text-lg">By day</h2>
          {/* Screen: one table, newest first. Paper: longer periods split into two columns to save a page. */}
          <div className={loggedDays > 7 ? 'print:hidden' : ''}>
            <DayTable rows={newestFirst} />
          </div>
          {loggedDays > 7 && (
            <div className={`hidden gap-6 print:grid ${printCols === 3 ? 'print:grid-cols-3' : 'print:grid-cols-2'}`}>
              {dayColumns.map((rows, i) => (
                <DayTable key={i} rows={rows} />
              ))}
            </div>
          )}
          {loggedDays < days && sinceDate && (
            <p className="mt-2 text-sm text-ink-muted print:text-xs">
              Days before logging began ({fmtDay(data.from)} – {fmtDay(addDays(sinceDate, -1))}) weren’t measured, so they aren’t shown.
            </p>
          )}
        </section>
      )}

      {data.lowest.length > 0 && (
        <section aria-label="Lowest overhead passes" className="mt-10 break-inside-avoid border-t border-cloud-200 pt-6 print:mt-5 print:pt-3">
          <h2 className="text-2xl print:text-lg">Lowest overhead passes</h2>
          <table className="mt-4 w-full text-left">
            <thead className="text-sm text-ink-muted print:text-xs">
              <tr className="border-b border-cloud-200">
                <th className="py-2 pr-4 font-medium print:py-1">When</th>
                <th className="py-2 pr-4 font-medium print:py-1">Plane</th>
                <th className="py-2 pr-4 text-right font-medium print:py-1">Closest</th>
                <th className="py-2 text-right font-medium print:py-1">Altitude</th>
              </tr>
            </thead>
            <tbody className="print:text-xs">
              {data.lowest.map((p) => (
                <tr key={p.id} className="border-b border-cloud-200 align-baseline">
                  <td className="whitespace-nowrap py-3 pr-4 print:py-0.5 font-display text-ink-muted">{fmtWhen(p.startedAt)}</td>
                  <td className="py-3 pr-4 print:py-0.5">
                    {p.airlineName ?? p.callsign} {p.typeName} <span className="font-display text-ink-faint">{p.callsign}</span>
                  </td>
                  <td className="whitespace-nowrap py-3 pr-4 print:py-0.5 text-right font-display">{fmtM(p.closestM)}</td>
                  <td className="whitespace-nowrap py-3 text-right font-display font-semibold print:py-0.5">{fmtFt(p.altAtClosestFt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {t.passes > 0 && (
        <section aria-label="Most common" className="mt-10 grid break-inside-avoid gap-10 border-t border-cloud-200 pt-6 sm:grid-cols-2 print:mt-5 print:grid-cols-2 print:gap-8 print:pt-3">
          <TopList title="Most common aircraft" rows={data.topTypes.map((r) => ({ key: r.typeCode, label: r.typeName, n: r.passes }))} />
          <TopList title="Most common airlines" rows={data.topAirlines.map((r) => ({ key: r.airlineIcao, label: r.airlineName ?? r.airlineIcao, n: r.passes }))} />
        </section>
      )}

      <section aria-label="How this is counted" className="mt-10 max-w-prose break-inside-avoid border-t border-cloud-200 pt-6 text-sm text-ink-muted print:mt-5 print:max-w-none print:pt-3 print:text-xs">
        <h2 className="font-display text-base font-semibold text-ink">How this is counted</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>
            A pass is one airliner coming within {OVERFLIGHT_RANGE_KM} km of the center of the home area (about 1 km across, never an exact
            address). “Overhead” means within {OVERHEAD_KM} km. Distances are measured along the ground.
          </li>
          <li>
            Positions are sampled every 10 seconds, so a fast plane’s true closest point can be a few hundred metres nearer than shown.
          </li>
          <li>
            Altitude is what the plane reports at its closest sampled point. It is barometric, roughly height above sea level, not height above the ground below.
          </li>
          <li>Night is {night}. Times are local.</li>
          <li>Only airliners are counted: helicopters, private and military aircraft aren’t included yet.</li>
          <li>
            Live positions from the community receiver networks adsb.fi and adsb.lol. A plane can be missed when no receiver hears it.
          </li>
        </ul>
      </section>
    </>
  );
}

function DayTable({ rows }: { rows: SkyReportResponse['byDay'] }) {
  return (
    <table className="mt-4 w-full max-w-lg text-left print:mt-2 print:max-w-none">
      <thead className="text-sm text-ink-muted print:text-xs">
        <tr className="border-b border-cloud-200">
          <th className="py-2 pr-4 font-medium print:py-0.5 print:pr-2">Day</th>
          <th className="py-2 pr-4 text-right font-medium print:py-1">Passes</th>
          <th className="py-2 pr-4 text-right font-medium print:py-1">Overhead</th>
          <th className="py-2 text-right font-medium print:py-1">Night</th>
        </tr>
      </thead>
      <tbody className="font-display print:text-xs">
        {rows.map((d) => (
          <tr key={d.date} className="break-inside-avoid border-b border-cloud-200">
            <td className="whitespace-nowrap py-1.5 pr-4 text-ink-muted print:py-0 print:pr-2">{fmtDay(d.date, { weekday: 'short', month: 'short', day: 'numeric' })}</td>
            <td className="py-1.5 pr-4 text-right print:py-0 print:pr-2">{d.passes}</td>
            <td className="py-1.5 pr-4 text-right print:py-0 print:pr-2">{d.overhead}</td>
            <td className="py-1.5 text-right print:py-0">{d.night}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function TopList({ title, rows }: { title: string; rows: { key: string; label: string; n: number }[] }) {
  return (
    <div>
      <h2 className="text-2xl print:text-lg">{title}</h2>
      <ol className="mt-3 border-t border-cloud-200 print:mt-1.5">
        {rows.map((r) => (
          <li key={r.key} className="flex items-baseline justify-between gap-4 border-b border-cloud-200 py-2 print:py-0.5 print:text-xs">
            <span>{r.label}</span>
            <span className="font-display text-ink-muted">{r.n}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
