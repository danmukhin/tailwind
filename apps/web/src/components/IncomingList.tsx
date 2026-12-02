import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useAlertSettings, useIncoming } from '../lib/alerts.tsx';
import { TIER_LABEL } from '../lib/format.ts';
import { useZones } from '../lib/zones.ts';
import { useCaughtToday } from '../lib/catches.ts';
import { CallsignTag, PlaneName } from './CallsignTag.tsx';
import { FlightData } from './FlightData.tsx';

/**
 * Rare planes on their way in, with live countdowns. Each row reads like the plane card: the
 * callsign tag, airline over type with the rarity, and the countdown as a flight-data readout.
 * Click one to see it on the map.
 */
export function IncomingList({ compact = false, onNavigate }: { compact?: boolean; onNavigate?: () => void }) {
  const { enabled, minTier } = useAlertSettings();
  const incoming = useIncoming();
  const navigate = useNavigate();
  const alerts = incoming.data?.alerts ?? [];
  const zones = useZones().data?.zones ?? [];
  const zoneName = (id: number | null) => {
    const i = zones.findIndex((z) => z.id === id);
    return i === -1 ? 'YOUR ZONE' : `ZONE ${i + 1}`;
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
        const isCaught = caught.has(a.hex);
        return (
          <li key={a.hex} className="border-b border-cloud-200">
            <button
              type="button"
              onClick={() => {
                onNavigate?.();
                navigate(`/map?plane=${a.hex}`);
              }}
              className="-mx-2 grid w-[calc(100%+1rem)] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-2 py-3 text-left transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink sm:grid-cols-[auto_minmax(0,1fr)_auto]"
            >
              <span>
                <CallsignTag callsign={a.callsign} tier={a.tier} caught={isCaught} />
              </span>
              <span className="col-start-1 min-w-0 sm:col-start-auto">
                <PlaneName airline={a.airlineName ?? a.callsign} type={a.typeName} tier={a.tier} caught={isCaught} />
              </span>
              <span className="col-start-2 row-span-2 row-start-1 text-right sm:col-start-auto sm:row-span-1 sm:row-start-auto">
                <FlightData size="md" text={inZone ? 'NOW' : fmtClock(left)} />
                <span className="mt-1 block font-mono text-xs text-ink-muted">{inZone ? `IN ${zoneName(a.zoneId)}` : `TO ${zoneName(a.zoneId)}`}</span>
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
