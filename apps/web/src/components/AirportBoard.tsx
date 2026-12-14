import type { AirportBoardEntry } from '@tw/shared';
import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { AirportScene } from '../airport/scene.ts';
import { useAirportBoard, useAirportPeek } from '../lib/airport.ts';
import { useReducedMotion } from '../lib/motion.ts';
import { useMedia } from '../lib/useMedia.ts';
import { Avatar } from './Avatar.tsx';
import { Button, buttonClass } from './Button.tsx';

const perHour = (n: number) => (n > 0 && n < 10 ? `$${n.toFixed(1)}/h` : `$${Math.round(n).toLocaleString()}/h`);

/**
 * The Airports board (2026-12-13, the user picked "Airports board"): everyone's airport ranked by
 * passengers a day, on the same hairline departures board as the pilots. Tap one to look around it.
 */
export function AirportBoard() {
  const q = useAirportBoard(true);
  const [peek, setPeek] = useState<AirportBoardEntry | null>(null);
  const rows = q.data ?? [];
  return (
    <div className="mt-8">
      {q.isError && <p className="text-ink-muted">Can't reach the airports right now.</p>}
      {q.data && rows.length === 0 && (
        <div className="border-t border-cloud-200 pt-6">
          <p className="text-ink-muted">Nobody has built an airport yet. Build the first one.</p>
          <Link to="/airport" className={buttonClass('primary', 'md', 'mt-4 inline-flex')}>
            Open My Airport
          </Link>
        </div>
      )}
      {rows.length > 0 && (
        <>
          <div className="grid grid-cols-[44px_minmax(0,1fr)_auto] gap-x-3 border-b border-ink pb-2 font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted sm:grid-cols-[52px_minmax(0,1fr)_auto_96px] sm:gap-x-4" aria-hidden>
            <span>Pos</span>
            <span>Airport</span>
            <span className="text-right">Passengers a day</span>
            <span className="hidden text-right sm:block">Earning</span>
          </div>
          <ol>
            {rows.map((e) => (
              <li key={e.key}>
                <button
                  type="button"
                  onClick={() => setPeek(e)}
                  aria-label={`${e.rank}: ${e.displayName}'s ${e.className.toLowerCase()}, ${e.passengersPerDay.toLocaleString()} passengers a day. Look around it.`}
                  className={`grid w-full grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-x-3 border-b border-cloud-200 py-3 text-left hover:bg-cloud-100/60 sm:grid-cols-[52px_minmax(0,1fr)_auto_96px] sm:gap-x-4 ${e.mine ? 'bg-jade/5' : ''}`}
                >
                  <span className="tabular pl-1 font-mono text-lg">{e.rank}</span>
                  <span className="flex min-w-0 items-center gap-3">
                    <Avatar src={e.avatar} seed={e.key} size={36} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold leading-tight">
                        {e.displayName}
                        {e.mine && <span className="font-normal text-ink-muted"> (you)</span>}
                      </span>
                      <span className="block truncate font-mono text-[11px] uppercase text-ink-muted">
                        {e.className} · {e.gates} {e.gates === 1 ? 'gate' : 'gates'} · {e.planes} {e.planes === 1 ? 'plane' : 'planes'}
                      </span>
                    </span>
                  </span>
                  <span className="tabular text-right font-mono">{e.passengersPerDay.toLocaleString()}</span>
                  <span className="tabular hidden text-right font-mono text-sm text-jade sm:block">{perHour(e.cashPerHour)}</span>
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
      {peek && <AirportPeekDialog entry={peek} onClose={() => setPeek(null)} />}
    </div>
  );
}

/** Someone's airport in 3D, read-only: spin and zoom, nothing to tap. */
function AirportPeekDialog({ entry, onClose }: { entry: AirportBoardEntry; onClose: () => void }) {
  const q = useAirportPeek(entry.key);
  const d = q.data;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<AirportScene | null>(null);
  const phone = !useMedia('(min-width: 768px)');
  const reduce = useReducedMotion();
  const dataRef = useRef(d);
  dataRef.current = d;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const scene = new AirportScene(canvas, () => {}, { phone, reduceMotion: reduce });
    sceneRef.current = scene;
    // The scene is made again when the screen size settles: give the new one the airport too.
    if (dataRef.current) scene.update(dataRef.current);
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, [phone, reduce]);

  useEffect(() => {
    if (d) sceneRef.current?.update(d);
  }, [d]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal aria-label={`${entry.displayName}'s airport`}>
      <div className="absolute inset-0 bg-ink/30" onClick={onClose} />
      <div className="relative max-h-[92dvh] w-full max-w-[760px] overflow-y-auto rounded-t-xl bg-white px-5 pb-6 pt-5 sm:rounded-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar src={entry.avatar} seed={entry.key} size={48} />
            <div className="min-w-0">
              <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">{entry.mine ? 'Your airport' : 'Airport'}</p>
              <h2 className="truncate font-display text-2xl font-semibold leading-tight">{entry.displayName}</h2>
              <p className="text-sm text-ink-muted">{entry.className}</p>
            </div>
          </div>
          <Button variant="ghost" size="sm" icon={X} onClick={onClose} aria-label="Close" className="!px-2" />
        </div>
        <dl className="mt-4 grid grid-cols-3 border-y border-cloud-200 py-3">
          {[
            ['Passengers a day', entry.passengersPerDay.toLocaleString()],
            ['Earning', perHour(entry.cashPerHour)],
            ['Gates', `${entry.planes} / ${entry.gates}`],
          ].map(([k, v]) => (
            <div key={k}>
              <dt className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-muted">{k}</dt>
              <dd className="tabular mt-0.5 font-mono text-lg">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="relative mt-4 h-[46dvh] min-h-[280px] touch-none select-none overflow-hidden rounded-[3px]">
          <canvas ref={canvasRef} className="size-full" aria-label={`${entry.displayName}'s airport. Drag to spin it, pinch or scroll to zoom.`} />
          {q.isError && <p className="absolute inset-x-0 top-1/2 text-center text-ink-muted">Couldn't load this airport.</p>}
        </div>
        <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.05em] text-ink-muted">Drag to spin · pinch or scroll to zoom</p>
        {entry.mine && (
          <Link to="/airport" className={buttonClass('secondary', 'sm', 'mt-4')}>
            Open My Airport
          </Link>
        )}
      </div>
    </div>,
    document.body,
  );
}
