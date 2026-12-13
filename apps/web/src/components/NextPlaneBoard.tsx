import type { IncomingAlert } from '@tw/shared';
import { useEffect, useRef } from 'react';
import { TIER_INK } from '../lib/format.ts';
import { useNow } from '../lib/goals.tsx';
import { FlipClock } from './FlipClock.tsx';
import { RarityMark } from './RarityMark.tsx';

/**
 * Nothing in your zones: a flip-clock countdown to the next plane forecast to fly in, so the card
 * never shows a plane you can't catch as if you could.
 */
/** How long the clock waits at 00:00 for the live positions to show the plane arriving. */
const ARRIVAL_GRACE_MS = 30_000;
/** A locked plane can drop out of one or two forecasts (a missed position) before the clock gives up on it. */
const MISSING_MS = 25_000;
/** Another plane has to be forecast this much sooner before the clock switches to it. */
const SWITCH_SOONER_MS = 120_000;
/** Forecast changes bigger than this are real (the plane turned, or sped up a lot): take them at once. */
const SNAP_MS = 180_000;
/** Smaller changes ease in: each new forecast moves the clock this share of the way. */
const EASE = 0.3;

const arrival = (a: IncomingAlert) => a.seenAt + a.etaS * 1000;

/** The plane the clock counts to, and when it's due. `src` is the forecast it last took in. */
type Lock = { alert: IncomingAlert; arriveAt: number; src: number; seen: number };

/**
 * Keeps the clock steady. Forecasts are straight-line guesses redone from each new position every
 * 10 s, so a plane that slows, climbs or turns gives a slightly different ETA each time, and a plane
 * that briefly looks sooner would steal the clock. So: stay on one plane until it arrives or stops
 * being forecast, ease small ETA changes in, and switch only for a plane clearly sooner.
 * Pure given its inputs, so it's safe to run on every render.
 */
function steady(prev: Lock | null, upcoming: IncomingAlert[], now: number): Lock | null {
  const live = upcoming.filter((a) => arrival(a) > now - ARRIVAL_GRACE_MS).sort((a, b) => arrival(a) - arrival(b));
  const fresh = live[0] ?? null;
  const pick = (a: IncomingAlert | null): Lock | null => (a ? { alert: a, arriveAt: arrival(a), src: a.seenAt, seen: now } : null);
  if (!prev) return pick(fresh);

  const same = upcoming.find((a) => a.hex === prev.alert.hex);
  let kept: Lock | null = null;
  if (same) {
    if (same.seenAt === prev.src) kept = { ...prev, seen: now };
    else {
      const d = arrival(same) - prev.arriveAt;
      kept = { alert: same, arriveAt: Math.abs(d) > SNAP_MS ? arrival(same) : prev.arriveAt + d * EASE, src: same.seenAt, seen: now };
    }
  } else if (now - prev.seen < MISSING_MS) kept = prev;

  if (!kept || kept.arriveAt <= now - ARRIVAL_GRACE_MS) return pick(fresh);
  if (fresh && fresh.hex !== kept.alert.hex && arrival(fresh) < kept.arriveAt - SWITCH_SOONER_MS) return pick(fresh);
  return kept;
}

export function NextPlaneBoard({
  upcoming,
  loading,
  onNext,
}: {
  /** Forecasts, soonest first. */
  upcoming: IncomingAlert[];
  loading: boolean;
  /** Tells the page which plane the clock is counting to, so the radar can mark it. */
  onNext?: (next: { hex: string; arriveAt: number } | null) => void;
}) {
  const now = useNow(1000);
  // At 00:00 the clock holds on the plane for up to 30 s ("entering now") while the live positions
  // catch up. Past that it didn't arrive (it turned, or landed): drop it, count to the next.
  const lockRef = useRef<Lock | null>(null);
  lockRef.current = steady(lockRef.current, upcoming, now);
  const next = lockRef.current?.alert ?? null;
  const arriveAt = lockRef.current ? Math.round(lockRef.current.arriveAt) : null;
  const left = arriveAt != null ? Math.max(0, Math.round((arriveAt - now) / 1000)) : null;
  const entering = left === 0;
  useEffect(() => {
    onNext?.(next && arriveAt != null ? { hex: next.hex, arriveAt } : null);
    // Only when the plane or its forecast changes, not every tick.
  }, [next?.hex, arriveAt]);
  const mins = left != null ? Math.max(1, Math.round(left / 60)) : null;

  return (
    <section data-tour="target" aria-label="Next plane into your zones" className="flex flex-col items-center self-center py-6 text-center">
      <p className="text-ink-muted">{loading ? 'Scanning the sky…' : entering ? 'Entering your zones now' : next ? 'Next into your zones' : 'Nothing headed into your zones'}</p>
      <div className="mt-3">
        <FlipClock
          seconds={left}
          word={entering ? 'here' : undefined}
          label={entering ? 'Entering your zones now' : next ? `Next plane in about ${mins} ${mins === 1 ? 'minute' : 'minutes'}` : 'No plane forecast'}
        />
      </div>
      {next ? (
        <>
          {/* Same tag as on the scope */}
          <div className="mt-3 inline-flex flex-wrap items-center justify-center gap-2">
            <span
              data-countdown-tag
              className="tabular rounded-[3px] px-1.5 py-0.5 font-display text-base font-semibold leading-tight text-white"
              style={{ backgroundColor: TIER_INK[next.tier] }}
            >
              {next.callsign}
            </span>
            <span className="font-semibold">
              {next.airlineName ?? ''} {next.typeName}
            </span>
          </div>
          <RarityMark tier={next.tier} className="mt-1" />
        </>
      ) : (
        !loading && <p className="mt-3 max-w-xs text-ink-muted">None forecast in the next 20 minutes</p>
      )}
    </section>
  );
}
