import { RARITY_TIERS } from '@tw/shared';
import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { useMemo, useRef, useState } from 'react';
import { AnimatedNumber } from './AnimatedNumber.tsx';
import type { LocalCatch } from '../lib/catches.ts';
import { CORAL, INK_FAINT, SKY_200, TIER_HEX, TIER_LABEL } from '../lib/format.ts';

const DAY = 86_400_000;
const dayKey = (ms: number) => new Date(ms).toDateString();

/** Key numbers and small charts about your catches (forms chosen per the dataviz skill). */
export function HangarMetrics({ catches }: { catches: LocalCatch[] }) {
  const m = useMemo(() => {
    const now = Date.now();
    const weekXp = catches.filter((c) => now - c.caughtAt < 7 * DAY).reduce((s, c) => s + c.xp, 0);

    // Streak: consecutive days with a catch, ending today or yesterday.
    const days = new Set(catches.map((c) => dayKey(c.caughtAt)));
    let streak = 0;
    let cursor = days.has(dayKey(now)) ? now : now - DAY;
    while (days.has(dayKey(cursor))) {
      streak++;
      cursor -= DAY;
    }

    const perDay = Array.from({ length: 14 }, (_, i) => {
      const ms = now - (13 - i) * DAY;
      const k = dayKey(ms);
      const list = catches.filter((c) => dayKey(c.caughtAt) === k);
      return { ms, count: list.length, xp: list.reduce((s, c) => s + c.xp, 0) };
    });

    const byTier = RARITY_TIERS.map((t) => ({ tier: t, count: catches.filter((c) => c.tier === t).length }));

    const airlineCounts = new Map<string, number>();
    for (const c of catches) {
      const name = c.airlineName ?? c.airlineIcao;
      airlineCounts.set(name, (airlineCounts.get(name) ?? 0) + 1);
    }
    const topAirlines = [...airlineCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);

    const avg = catches.length ? Math.round(catches.reduce((s, c) => s + c.xp, 0) / catches.length) : 0;
    const year = new Date().getFullYear();
    const aged = catches.filter((c) => c.yearBuilt != null);
    const oldest = aged.reduce<LocalCatch | null>((o, c) => (!o || c.yearBuilt! < o.yearBuilt! ? c : o), null);
    const avgAge = aged.length ? Math.round(aged.reduce((s, c) => s + (year - c.yearBuilt!), 0) / aged.length) : null;
    return { weekXp, streak, perDay, byTier, topAirlines, avg, oldest, avgAge };
  }, [catches]);

  return (
    <div className="flex flex-col gap-5">
      <dl data-reveal className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
        <Stat label="XP, last 7 days" value={m.weekXp} />
        <Stat label="Planes caught" value={catches.length} />
        <Stat label="Day streak" value={m.streak} />
        <Stat label="Avg XP per catch" value={m.avg} />
      </dl>
      {m.oldest && (
        <p data-reveal className="rounded-xl bg-cloud px-4 py-3 text-sm">
          <span className="text-ink-muted">Oldest catch: </span>
          <span className="font-medium">
            {m.oldest.airlineName ?? m.oldest.airlineIcao} {m.oldest.typeName}, built {m.oldest.yearBuilt}
          </span>
          {m.avgAge != null && <span className="text-ink-muted">. Your planes average {m.avgAge} years old.</span>}
        </p>
      )}
      <div data-reveal>
        <PerDayChart data={m.perDay} />
      </div>
      <div data-reveal>
        <h3 className="text-sm font-medium text-ink-muted">By rarity</h3>
        <div className="mt-3">
          <Bars
            rows={m.byTier.map((t) => ({ label: TIER_LABEL[t.tier], value: t.count, color: TIER_HEX[t.tier] }))}
            empty="No catches yet."
          />
        </div>
      </div>
      {m.topAirlines.length > 0 && (
        <div data-reveal>
          <h3 className="text-sm font-medium text-ink-muted">Top airlines</h3>
          <div className="mt-3">
            <Bars rows={m.topAirlines.map(([label, value]) => ({ label, value, color: CORAL }))} empty="No catches yet." />
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dd className="font-display text-3xl font-semibold">
        <AnimatedNumber value={value} />
      </dd>
      <dt className="text-sm text-ink-muted">{label}</dt>
    </div>
  );
}

/** Labeled horizontal bars: identity is in the text label, color only supports it. */
function Bars({ rows, empty }: { rows: { label: string; value: number; color: string }[]; empty: string }) {
  const ref = useRef<HTMLUListElement>(null);
  const max = Math.max(0, ...rows.map((r) => r.value));
  useGSAP(
    () => {
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        gsap.from('[data-bar]', { scaleX: 0, transformOrigin: 'left center', duration: 0.8, stagger: 0.06, ease: 'power3.out' });
      }
    },
    { scope: ref, dependencies: [max] },
  );
  if (max === 0) return <p className="text-sm text-ink-faint">{empty}</p>;
  return (
    <ul ref={ref} className="flex flex-col gap-2">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[6.5rem_1fr_2rem] items-center gap-2 text-sm">
          <span className="truncate text-ink-muted" title={r.label}>
            {r.label}
          </span>
          <span className="h-2.5 rounded-full bg-cloud-100">
            <span
              data-bar
              className="block h-full rounded-full"
              style={{ width: `${(r.value / max) * 100}%`, minWidth: r.value ? 4 : 0, backgroundColor: r.color }}
            />
          </span>
          <span className="tabular text-right font-medium">{r.value}</span>
        </li>
      ))}
    </ul>
  );
}

/** Single-series column chart: catches per day for the last 14 days, hover for details. */
function PerDayChart({ data }: { data: { ms: number; count: number; xp: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 420;
  const H = 150;
  const L = 24;
  const B = 20;
  const top = Math.max(2, ...data.map((d) => d.count));
  const slot = (W - L) / data.length;
  const barW = slot - 2; // 2px surface gap between bars
  const y = (v: number) => H - B - (v / top) * (H - B - 10);
  const h = hover != null ? data[hover]! : null;
  const fmt = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  return (
    <div>
      <div className="flex items-baseline justify-between">
        <h3 className="text-sm font-medium text-ink-muted">Catches per day, last 14 days</h3>
        <p className="tabular text-sm" aria-live="polite">
          {h ? `${fmt(h.ms)}: ${h.count} ${h.count === 1 ? 'catch' : 'catches'}, ${h.xp} XP` : ''}
        </p>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label="Catches per day for the last 14 days">
        {[0, Math.round(top / 2), top].map((v) => (
          <g key={v}>
            <line x1={L} x2={W} y1={y(v)} y2={y(v)} stroke={SKY_200} strokeWidth="1" />
            <text x={L - 6} y={y(v) + 3.5} textAnchor="end" fontSize="10" fill={INK_FAINT} fontFamily="Work Sans">
              {v}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = L + i * slot + 1;
          const barH = H - B - y(d.count);
          return (
            <g key={d.ms} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
              {/* Hit target taller than the bar */}
              <rect x={x} y={0} width={barW} height={H - B} fill="transparent" />
              {d.count > 0 && (
                <path
                  d={`M${x} ${H - B} V${y(d.count) + Math.min(4, barH)} q0 -4 4 -4 H${x + barW - 4} q4 0 4 4 V${H - B} Z`}
                  fill={CORAL}
                  opacity={hover == null || hover === i ? 1 : 0.45}
                />
              )}
              {(i === 0 || i === data.length - 1 || i === 7) && (
                <text x={x + barW / 2} y={H - 5} textAnchor="middle" fontSize="10" fill={INK_FAINT} fontFamily="Work Sans">
                  {i === data.length - 1 ? 'Today' : fmt(d.ms)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
