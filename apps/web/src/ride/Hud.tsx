import type { ReactNode } from 'react';

/** Shared look for HUD panels: frosted dark glass, white type. */
export const glass = 'rounded-xl bg-black/30 text-white backdrop-blur-md ring-1 ring-white/10';

/** Vertical tape (speed or altitude): ticks scroll past a fixed readout. */
function Tape({
  value,
  pxPerUnit,
  minor,
  major,
  format,
  label,
  side,
  extra,
}: {
  value: number;
  pxPerUnit: number;
  minor: number;
  major: number;
  format: (v: number) => string;
  label: string;
  side: 'left' | 'right';
  extra?: ReactNode;
}) {
  const H = 240;
  const half = H / 2 / pxPerUnit;
  const ticks: number[] = [];
  for (let v = Math.ceil((value - half) / minor) * minor; v <= value + half; v += minor) if (v >= 0) ticks.push(v);
  return (
    <div className={`${glass} relative w-[88px] overflow-hidden`} style={{ height: H }} aria-label={`${label} ${format(value)}`}>
      <div className="absolute inset-0 [mask-image:linear-gradient(transparent,black_22%,black_78%,transparent)]">
        {ticks.map((v) => {
          const y = H / 2 - (v - value) * pxPerUnit;
          const isMajor = v % major === 0;
          return (
            <div key={v} className="absolute flex w-full items-center" style={{ top: y, transform: 'translateY(-50%)', flexDirection: side === 'left' ? 'row-reverse' : 'row' }}>
              <span className={`h-px ${isMajor ? 'w-3 bg-white/80' : 'w-1.5 bg-white/40'}`} />
              {isMajor && <span className="tabular mx-1.5 text-[11px] text-white/70">{format(v)}</span>}
            </div>
          );
        })}
      </div>
      <div className="absolute inset-x-1 top-1/2 flex -translate-y-1/2 items-center justify-center rounded-lg bg-white py-1 font-display text-lg font-semibold tabular-nums text-ink shadow">
        {format(value)}
      </div>
      <p className="absolute inset-x-0 top-1 text-center text-[11px] text-white/60">{label}</p>
      {extra}
    </div>
  );
}

export function SpeedTape({ kt }: { kt: number }) {
  return <Tape value={kt} pxPerUnit={2.2} minor={10} major={20} format={(v) => Math.round(v).toString()} label="kt" side="left" />;
}

export function AltitudeTape({ ft, vrFpm }: { ft: number; vrFpm: number }) {
  const climbing = vrFpm > 300;
  const descending = vrFpm < -300;
  return (
    <Tape
      value={ft}
      pxPerUnit={0.11}
      minor={100}
      major={500}
      format={(v) => (Math.round(v / 10) * 10).toLocaleString()}
      label="ft"
      side="right"
      extra={
        (climbing || descending) && (
          <p className="tabular absolute inset-x-0 bottom-1.5 text-center text-[11px] text-white/80">
            {climbing ? '▲' : '▼'} {Math.abs(Math.round(vrFpm / 100) * 100).toLocaleString()}/min
          </p>
        )
      }
    />
  );
}

const CARDINAL: Record<number, string> = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };

/** Compass ribbon: degrees scroll under a fixed center mark. */
export function HeadingRibbon({ deg }: { deg: number }) {
  const W = 340;
  const px = 4;
  const ticks: number[] = [];
  for (let d = Math.floor((deg - W / 2 / px) / 5) * 5; d <= deg + W / 2 / px; d += 5) ticks.push(d);
  return (
    <div className={`${glass} relative h-12 overflow-hidden`} style={{ width: W }} aria-label={`Heading ${Math.round(deg)} degrees`}>
      <div className="absolute inset-0 [mask-image:linear-gradient(90deg,transparent,black_20%,black_80%,transparent)]">
        {ticks.map((d) => {
          const norm = ((d % 360) + 360) % 360;
          const x = W / 2 + (d - deg) * px;
          const major = norm % 30 === 0;
          return (
            <div key={d} className="absolute top-1 flex -translate-x-1/2 flex-col items-center" style={{ left: x }}>
              <span className={`w-px ${major ? 'h-3 bg-white/80' : 'h-1.5 bg-white/40'}`} />
              {major && (
                <span className={`tabular mt-0.5 text-[11px] ${CARDINAL[norm] ? 'font-semibold text-white' : 'text-white/70'}`}>
                  {CARDINAL[norm] ?? String(norm / 10).padStart(2, '0')}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <div className="absolute bottom-0 left-1/2 -translate-x-1/2 rounded-t-md bg-white px-1.5 font-display text-xs font-semibold tabular-nums text-ink">
        {String(Math.round(deg) % 360).padStart(3, '0')}°
      </div>
    </div>
  );
}

/** Origin → destination with the plane at its real progress. */
export function RouteBar({
  from,
  to,
  progress,
  kmLeft,
  eta,
}: {
  from: string;
  to: string;
  progress: number;
  kmLeft: number;
  eta: string;
}) {
  return (
    <div className={`${glass} w-[min(560px,92vw)] px-5 py-3`}>
      <div className="flex items-center gap-4">
        <span className="font-display text-2xl font-semibold">{from}</span>
        <div className="relative h-1 flex-1 rounded-full bg-white/20">
          <div className="absolute inset-y-0 left-0 rounded-full bg-coral" style={{ width: `${progress * 100}%` }} />
          <span
            className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white ring-4 ring-coral/40"
            style={{ left: `${progress * 100}%` }}
          />
        </div>
        <span className="font-display text-2xl font-semibold">{to}</span>
      </div>
      <p className="tabular mt-1.5 flex justify-between text-xs text-white/70">
        <span>{Math.round(progress * 100)}% flown</span>
        <span>{Math.round(kmLeft).toLocaleString()} km to go</span>
        <span>Arrives about {eta}</span>
      </p>
    </div>
  );
}
