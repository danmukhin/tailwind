import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { ArrowUpRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useAlertSettings, useIncoming } from '../lib/alerts.tsx';
import { fmtKm, TIER_LABEL } from '../lib/format.ts';
import { RarityMark } from './RarityMark.tsx';

/** Rare planes on their way in, with live countdowns. Click one to see it on the map. */
export function IncomingList({ compact = false, onNavigate }: { compact?: boolean; onNavigate?: () => void }) {
  const { enabled, minTier } = useAlertSettings();
  const incoming = useIncoming();
  const navigate = useNavigate();
  const listRef = useRef<HTMLUListElement>(null);
  const alerts = incoming.data?.alerts ?? [];
  const now = useNow();

  useGSAP(
    () => {
      gsap.from('li', { x: -10, opacity: 0, duration: 0.3, stagger: 0.05, ease: 'power2.out' });
    },
    { scope: listRef, dependencies: [alerts.map((a) => a.hex).join()] },
  );

  if (!enabled) return compact ? null : <p className="text-sm text-ink-muted">Alerts are off. Turn them on from the bell at the top.</p>;
  if (alerts.length === 0) {
    return (
      <p className="text-sm text-ink-muted">
        No {TIER_LABEL[minTier].toLowerCase()} or rarer planes are headed your way in the next 20 minutes.
      </p>
    );
  }

  return (
    <ul ref={listRef} className="flex flex-col gap-1.5">
      {alerts.slice(0, compact ? 3 : 6).map((a) => {
        // Count down from when the forecast position was observed.
        const left = Math.max(0, a.etaS - (now - a.seenAt) / 1000);
        return (
          <li key={a.hex}>
            <button
              type="button"
              onClick={() => {
                onNavigate?.();
                navigate(`/map?plane=${a.hex}`);
              }}
              className="flex w-full items-center gap-3 rounded-xl bg-cloud px-3 py-2.5 text-left transition-colors hover:bg-cloud-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-dark"
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate font-medium">{a.airlineName ?? a.callsign}</span>
                  <RarityMark tier={a.tier} className="shrink-0" />
                </span>
                <span className="block truncate text-sm text-ink-muted">
                  {a.typeName}, passes {fmtKm(a.minKm)} away
                </span>
              </span>
              <span className="text-right">
                <span className="tabular block font-display text-lg font-semibold leading-none">{fmtClock(left)}</span>
                <span className="text-xs text-ink-faint">until closest</span>
              </span>
              <ArrowUpRight size={16} className="shrink-0 text-ink-faint" aria-hidden />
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
