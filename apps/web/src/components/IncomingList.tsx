import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useAlertSettings, useIncoming } from '../lib/alerts.tsx';
import { TIER_LABEL } from '../lib/format.ts';
import { useZones } from '../lib/zones.ts';
import { useCaughtToday } from '../lib/catches.ts';
import { CaughtTag } from './CaughtMark.tsx';
import { RarityMark } from './RarityMark.tsx';

/** Rare planes on their way in, with live countdowns. Click one to see it on the map. */
export function IncomingList({ compact = false, onNavigate }: { compact?: boolean; onNavigate?: () => void }) {
  const { enabled, minTier } = useAlertSettings();
  const incoming = useIncoming();
  const navigate = useNavigate();
  const alerts = incoming.data?.alerts ?? [];
  const zones = useZones().data?.zones ?? [];
  const zoneName = (id: number | null) => {
    const i = zones.findIndex((z) => z.id === id);
    return i === -1 ? 'your zone' : `zone ${i + 1}`;
  };
  const now = useNow();
  const caught = useCaughtToday();

  if (!enabled) return compact ? null : <p className="text-ink-muted lg:pt-1.5">Alerts are off. Turn them on from the bell at the top.</p>;
  if (alerts.length === 0) {
    return (
      <p className={compact ? 'text-sm text-ink-muted' : 'text-ink-muted lg:pt-1.5'}>
        No {TIER_LABEL[minTier].toLowerCase()} or rarer planes are headed your way in the next 20 minutes.
      </p>
    );
  }

  return (
    <ul className="border-t border-cloud-200">
      {alerts.slice(0, compact ? 3 : 6).map((a) => {
        // Count down to when it enters your zone, from when the forecast position was seen.
        const left = Math.max(0, a.etaS - (now - a.seenAt) / 1000);
        const inZone = left <= 0;
        return (
          <li key={a.hex} className="border-b border-cloud-200">
            <button
              type="button"
              onClick={() => {
                onNavigate?.();
                navigate(`/map?plane=${a.hex}`);
              }}
              className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-4 rounded-md px-2 py-3 text-left transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-dark"
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2.5">
                  <span className="truncate font-semibold">{a.airlineName ?? a.callsign}</span>
                  {caught.has(a.hex) ? <CaughtTag /> : <RarityMark tier={a.tier} className="shrink-0" />}
                </span>
                <span className="block truncate text-ink-muted">
                  {a.typeName}, heading into {zoneName(a.zoneId)}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="tabular block font-display text-2xl font-semibold leading-none">{inZone ? 'Now' : fmtClock(left)}</span>
                <span className="text-sm text-ink-faint">{inZone ? 'in your zone' : 'until in your zone'}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

const fmtClock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Re-render every second for countdowns. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}
