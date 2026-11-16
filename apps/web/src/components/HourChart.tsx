import { NIGHT_END_H, NIGHT_START_H, type SkyReportResponse } from '@tw/shared';
import { useLayoutEffect, useRef, useState } from 'react';

/**
 * Passes by hour of day, stacked: overhead (within 2 km) at the base, nearby (2–5 km) on top.
 * Colors from one blue ramp (dark = closer), checked with the dataviz skill's validate_palette.js
 * (light mode passes; the light step is below 3:1 on the page, so the chart always has a legend,
 * hover labels and a table view). Night hours sit on a faint band.
 */
export const OVERHEAD_FILL = '#2A4A9C';
export const NEARBY_FILL = '#6F8FDB';
const NIGHT_BAND = '#E8EDFA';
const GRID = '#DCE3F5';
const MUTED = '#56617F';

const H = 220;
const PAD = { top: 12, right: 4, bottom: 26, left: 32 };
const GAP = 2;
const R = 4;

export const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'am' : 'pm'}`;
const hourRange = (h: number) => `${hourLabel(h)}–${hourLabel((h + 1) % 24)}`;

/** Round step so the y axis gets 3–5 gridlines. */
function niceStep(max: number) {
  const raw = Math.max(1, max) / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw)!;
  return Math.max(1, step);
}

/** A bar segment with only its top corners rounded (the data end); the base sits square on the axis. */
function topRounded(x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}

const isNightHour = (h: number) => h >= NIGHT_START_H || h < NIGHT_END_H;

export function HourChart({ byHour, days }: { byHour: SkyReportResponse['byHour']; days: number }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [asTable]);

  const max = Math.max(...byHour.map((h) => h.passes), 0);
  const step = niceStep(max);
  const top = Math.max(step, Math.ceil(max / step) * step);
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const plotW = width - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const col = plotW / 24;
  const barW = Math.max(3, col - GAP);
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH;
  const nightRuns: [number, number][] = [
    [0, NIGHT_END_H],
    [NIGHT_START_H, 24],
  ];
  const hovered = hover != null ? byHour[hover] : null;
  const perDay = days > 1 ? ' (all days together)' : '';

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm text-ink-muted">
        <ul className="flex flex-wrap gap-x-5 gap-y-1" aria-label="Legend">
          <li className="flex items-center gap-2">
            <span className="size-3 rounded-sm" style={{ background: OVERHEAD_FILL }} aria-hidden /> Overhead (within 2 km)
          </li>
          <li className="flex items-center gap-2">
            <span className="size-3 rounded-sm" style={{ background: NEARBY_FILL }} aria-hidden /> Nearby (2–5 km)
          </li>
          <li className="flex items-center gap-2">
            <span className="size-3 rounded-sm border border-cloud-300" style={{ background: NIGHT_BAND }} aria-hidden /> Night
          </li>
        </ul>
        <button
          type="button"
          onClick={() => setAsTable((v) => !v)}
          className="font-medium text-ink underline decoration-cloud-300 underline-offset-4 hover:decoration-ink print:hidden"
        >
          {asTable ? 'Show as chart' : 'Show as table'}
        </button>
      </div>

      {asTable ? (
        <table className="mt-4 w-full max-w-md text-left">
          <thead className="text-sm text-ink-muted">
            <tr className="border-b border-cloud-200">
              <th className="py-2 pr-4 font-medium">Hour</th>
              <th className="py-2 pr-4 text-right font-medium">Passes</th>
              <th className="py-2 text-right font-medium">Overhead</th>
            </tr>
          </thead>
          <tbody className="font-display">
            {byHour.map((h) => (
              <tr key={h.hour} className="border-b border-cloud-200">
                <td className="py-1.5 pr-4 text-ink-muted">
                  {hourRange(h.hour)}
                  {isNightHour(h.hour) ? ' · night' : ''}
                </td>
                <td className="py-1.5 pr-4 text-right">{h.passes}</td>
                <td className="py-1.5 text-right">{h.overhead}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div ref={wrap} className="relative mt-4" onMouseLeave={() => setHover(null)}>
          {/* viewBox lets the chart scale down to the paper width when printed */}
          <svg
            width={width}
            height={H}
            viewBox={`0 0 ${width} ${H}`}
            role="img"
            aria-label={`Passes by hour of day${perDay}`}
            className="block overflow-visible print:h-auto print:w-full"
          >
            {nightRuns.map(([a, b]) => (
              <rect key={a} x={PAD.left + a * col} y={PAD.top} width={(b - a) * col} height={plotH} fill={NIGHT_BAND} />
            ))}
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
                <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={12} fill={MUTED}>
                  {t}
                </text>
              </g>
            ))}
            {byHour.map((h) => {
              const x = PAD.left + h.hour * col + GAP / 2;
              const nearby = h.passes - h.overhead;
              const ovTop = y(h.overhead);
              const ovH = PAD.top + plotH - ovTop;
              const nbH = (nearby / top) * plotH;
              const dim = hover != null && hover !== h.hour ? 0.45 : 1;
              return (
                <g key={h.hour} opacity={dim}>
                  {h.overhead > 0 && (
                    <path d={nearby > 0 ? topRounded(x, ovTop, barW, ovH, 0) : topRounded(x, ovTop, barW, ovH, R)} fill={OVERHEAD_FILL} />
                  )}
                  {nearby > 0 && (
                    <path
                      d={topRounded(x, ovTop - nbH, barW, Math.max(0, nbH - (h.overhead > 0 ? GAP : 0)), R)}
                      fill={NEARBY_FILL}
                    />
                  )}
                </g>
              );
            })}
            {[0, 3, 6, 9, 12, 15, 18, 21].map((h) => (
              <text key={h} x={PAD.left + h * col} y={H - 8} fontSize={12} fill={MUTED}>
                {hourLabel(h)}
              </text>
            ))}
            {/* Hit targets: the whole column, wider than the bar */}
            {byHour.map((h) => (
              <rect
                key={h.hour}
                x={PAD.left + h.hour * col}
                y={PAD.top}
                width={col}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHover(h.hour)}
                onClick={() => setHover(h.hour)}
              />
            ))}
          </svg>
          {hovered && (
            <div
              className="pointer-events-none absolute z-10 whitespace-nowrap rounded-lg bg-white px-3 py-2 text-sm shadow-float print:hidden"
              style={{
                left: Math.min(Math.max(0, PAD.left + hovered.hour * col + col / 2 - 90), width - 180),
                top: Math.max(0, y(hovered.passes) - 72),
              }}
            >
              <p className="font-medium">{hourRange(hovered.hour)}</p>
              <p className="text-ink-muted">
                {hovered.passes} {hovered.passes === 1 ? 'pass' : 'passes'}, {hovered.overhead} overhead
              </p>
            </div>
          )}
        </div>
      )}

      {/* Paper only: the exact counts behind the chart, one column per hour. */}
      {!asTable && (
        <table className="mt-3 hidden w-full table-fixed border-collapse text-center text-[9px] leading-tight print:table">
          <tbody className="font-display">
            <tr className="text-ink-muted">
              <th className="w-14 py-0.5 pr-1 text-left font-medium">Hour</th>
              {byHour.map((h) => (
                <td key={h.hour} className={isNightHour(h.hour) ? 'bg-cloud-100' : ''}>
                  {h.hour % 12 === 0 ? 12 : h.hour % 12}
                  {h.hour < 12 ? 'a' : 'p'}
                </td>
              ))}
            </tr>
            <tr className="border-t border-cloud-200">
              <th className="py-0.5 pr-1 text-left font-medium text-ink-muted">Passes</th>
              {byHour.map((h) => (
                <td key={h.hour}>{h.passes}</td>
              ))}
            </tr>
            <tr className="border-t border-cloud-200">
              <th className="py-0.5 pr-1 text-left font-medium text-ink-muted">Overhead</th>
              {byHour.map((h) => (
                <td key={h.hour}>{h.overhead}</td>
              ))}
            </tr>
          </tbody>
        </table>
      )}
    </div>
  );
}
