import { NIGHT_END_H, NIGHT_START_H, OVERFLIGHT_RANGE_KM, OVERHEAD_KM, type SkyNowResponse, type SkyPlane } from '@tw/shared';
import { Maximize, Minimize, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useSkyNow } from '../lib/api.ts';
import { compass, PLANE_PATH } from '../lib/format.ts';
import { ago, fmtFt, fmtM, motion, planeName } from '../lib/skyFormat.ts';
import { useSpot } from '../lib/spot.tsx';
import { useWakeLock, type WakeState } from '../lib/wakeLock.ts';

const IDLE_MS = 4000;

/** Re-render every second (clock, "4 min ago"). */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** True after the pointer has been still for IDLE_MS: controls and cursor fade out. */
function useIdle() {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    let t = setTimeout(() => setIdle(true), IDLE_MS);
    const wake = () => {
      setIdle(false);
      clearTimeout(t);
      t = setTimeout(() => setIdle(true), IDLE_MS);
    };
    const events = ['pointermove', 'pointerdown', 'keydown'] as const;
    events.forEach((e) => window.addEventListener(e, wake));
    return () => {
      clearTimeout(t);
      events.forEach((e) => window.removeEventListener(e, wake));
    };
  }, []);
  return idle;
}

function useFullscreen() {
  const [on, setOn] = useState(() => document.fullscreenElement != null);
  useEffect(() => {
    const sync = () => setOn(document.fullscreenElement != null);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const supported = typeof document.documentElement.requestFullscreen === 'function';
  const toggle = () => (on ? void document.exitFullscreen() : void document.documentElement.requestFullscreen().catch(() => {}));
  return { on, toggle, supported };
}

/**
 * Display mode: a full-screen "what's overhead" for a spare tablet, phone or TV. Large type you
 * can read across a room, a pointer to where to look, the screen kept awake, and a dark theme at
 * night so it doesn't light up the room.
 */
export function DisplayPage() {
  const { spot } = useSpot();
  const sky = useSkyNow(spot ? `${spot.lat.toFixed(2)},${spot.lon.toFixed(2)}` : 'none');
  const data = sky.data;
  const now = useNow();
  const idle = useIdle();
  const wake = useWakeLock();
  const fs = useFullscreen();
  const hour = new Date(now).getHours();
  const night = hour >= NIGHT_START_H || hour < NIGHT_END_H;

  return (
    <div
      className={`flex h-full flex-col overflow-hidden px-[4vw] py-[3vh] transition-colors duration-700 ${
        night ? 'bg-ink text-cloud' : 'bg-cloud text-ink'
      } ${idle ? 'cursor-none' : ''}`}
      data-theme={night ? 'night' : 'day'}
    >
      <header className="flex items-start justify-between gap-6">
        <div>
          <p className="font-display text-[clamp(1rem,2vw,1.6rem)] font-semibold">Your sky</p>
          <p className={`text-[clamp(0.8rem,1.3vw,1.05rem)] ${night ? 'text-cloud-300' : 'text-ink-muted'}`}>
            Planes within {OVERFLIGHT_RANGE_KM} km of home
          </p>
        </div>
        <div className="flex items-start gap-5">
          <div className={`flex items-center gap-1 transition-opacity duration-500 ${idle ? 'pointer-events-none opacity-0' : 'opacity-100'}`}>
            {fs.supported && (
              <Control label={fs.on ? 'Exit full screen' : 'Full screen'} night={night} onClick={fs.toggle}>
                {fs.on ? <Minimize size={22} aria-hidden /> : <Maximize size={22} aria-hidden />}
              </Control>
            )}
            <Link
              to="/sky"
              aria-label="Leave display mode"
              title="Leave display mode"
              className={`flex size-11 items-center justify-center rounded-lg transition-colors ${night ? 'hover:bg-white/10' : 'hover:bg-cloud-100'}`}
            >
              <X size={24} aria-hidden />
            </Link>
          </div>
          <p className="whitespace-nowrap font-display text-[clamp(2rem,5vw,4.5rem)] font-semibold leading-none tabular">
            {new Date(now).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
          </p>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col justify-center py-[3vh]">
        {sky.isError && <Big>Can’t reach Tailwind right now.</Big>}
        {data && !data.home && (
          <>
            <Big>No home set yet.</Big>
            <Sub night={night}>Set your home in Tailwind, then come back to this screen.</Sub>
          </>
        )}
        {data && data.home && !data.collectorOnline && (
          <>
            <Big>Live data is paused.</Big>
            <Sub night={night}>The flight feed isn’t running, so nothing new is showing.</Sub>
          </>
        )}
        {data?.home && data.collectorOnline && <Overhead data={data} night={night} now={now} />}
      </main>

      {data?.home && (
        <footer className={`flex flex-wrap items-end justify-between gap-x-10 gap-y-2 border-t pt-[2vh] ${night ? 'border-white/15' : 'border-cloud-200'}`}>
          <p className="text-[clamp(1rem,2vw,1.6rem)]">
            Today <span className="font-display font-semibold">{data.today.passes}</span> {data.today.passes === 1 ? 'plane' : 'planes'}
            <span className={night ? 'text-cloud-300' : 'text-ink-muted'}> · </span>
            <span className="font-display font-semibold">{data.today.overhead}</span> overhead
            {data.today.lowestOverheadFt != null && (
              <>
                <span className={night ? 'text-cloud-300' : 'text-ink-muted'}> · </span>lowest{' '}
                <span className="font-display font-semibold">{fmtFt(data.today.lowestOverheadFt)}</span>
              </>
            )}
          </p>
          <WakeNote state={wake} night={night} idle={idle} />
        </footer>
      )}
    </div>
  );
}

function Control({ label, night, onClick, children }: { label: string; night: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`flex size-11 items-center justify-center rounded-lg transition-colors ${night ? 'hover:bg-white/10' : 'hover:bg-cloud-100'}`}
    >
      {children}
    </button>
  );
}

const Big = ({ children }: { children: ReactNode }) => (
  <p className="font-display text-[clamp(2.5rem,7vw,6.5rem)] font-semibold leading-[1.02] tracking-tight">{children}</p>
);
const Sub = ({ children, night }: { children: ReactNode; night: boolean }) => (
  <p className={`mt-[2vh] text-[clamp(1.1rem,2.6vw,2.2rem)] ${night ? 'text-cloud-300' : 'text-ink-muted'}`}>{children}</p>
);

function Overhead({ data, night, now }: { data: SkyNowResponse; night: boolean; now: number }) {
  const [first, ...others] = data.now;
  const muted = night ? 'text-cloud-300' : 'text-ink-muted';
  if (!first) {
    const last = data.recent[0];
    return (
      <>
        <Big>Quiet overhead.</Big>
        <Sub night={night}>
          {last
            ? `Last plane ${ago(last.endedAt, now)}: ${planeName(last)}, ${fmtM(last.closestM)} away at ${fmtFt(last.altAtClosestFt)}.`
            : 'Planes show up here as they pass.'}
        </Sub>
      </>
    );
  }
  return (
    <div className="flex items-center gap-[4vw]">
      <div className="min-w-0 flex-1">
        <p className={`text-[clamp(0.9rem,1.6vw,1.3rem)] font-medium uppercase tracking-[0.12em] ${muted}`}>
          {first.distanceM <= OVERHEAD_KM * 1000 ? 'Overhead now' : 'Passing nearby'}
        </p>
        <p className="mt-[1vh] font-display text-[clamp(2.5rem,7vw,6.5rem)] font-semibold leading-[1.02] tracking-tight">
          {planeName(first)}
        </p>
        <p className={`mt-[1.5vh] font-display text-[clamp(1.3rem,3vw,2.6rem)] font-medium ${muted}`}>
          {first.callsign}
          {first.route ? ` · ${first.route.from} → ${first.route.to}` : ''}
        </p>
        <p className="mt-[2.5vh] text-[clamp(1.2rem,2.8vw,2.4rem)]">
          <span className="font-display font-semibold">{fmtFt(first.altitudeFt)}</span>
          <span className={muted}> · </span>
          <span className="font-display font-semibold">{fmtM(first.distanceM)}</span> {compass(first.bearingDeg)}
          <span className={muted}> · </span>
          {motion(first.verticalRateFpm)}
        </p>
        {others.length > 0 && (
          <p className={`mt-[3vh] text-[clamp(1rem,1.8vw,1.5rem)] ${muted}`}>
            Also nearby: {others.slice(0, 3).map((p) => `${p.airlineName ?? p.callsign} (${fmtM(p.distanceM)} ${compass(p.bearingDeg)})`).join(', ')}
            {others.length > 3 ? ` and ${others.length - 3} more` : ''}
          </p>
        )}
      </div>
      <LookPointer plane={first} night={night} />
    </div>
  );
}

/** Where to look: a compass ring with the plane at its bearing from home, rotated to its heading. */
function LookPointer({ plane, night }: { plane: SkyPlane; night: boolean }) {
  const r = 42;
  const rad = ((plane.bearingDeg - 90) * Math.PI) / 180;
  // Inner ring is overhead (2 km), outer is the 5 km edge.
  const d = Math.min(1, plane.distanceM / (OVERFLIGHT_RANGE_KM * 1000)) * r;
  const x = 50 + Math.cos(rad) * d;
  const y = 50 + Math.sin(rad) * d;
  const line = night ? 'rgb(255 255 255 / 0.25)' : '#C7D1EC';
  const ink = night ? '#F3F6FC' : '#1E2A4A';
  const muted = night ? '#C7D1EC' : '#56617F';
  return (
    <svg viewBox="-6 -6 112 112" className="hidden aspect-square w-[min(32vw,46vh)] shrink-0 sm:block" role="img" aria-label={`Look ${compass(plane.bearingDeg)}`}>
      <circle cx={50} cy={50} r={r} fill="none" stroke={line} strokeWidth={0.6} />
      <circle cx={50} cy={50} r={(r * OVERHEAD_KM) / OVERFLIGHT_RANGE_KM} fill="none" stroke={line} strokeWidth={0.6} strokeDasharray="1.5 1.5" />
      {(['N', 'E', 'S', 'W'] as const).map((c, i) => {
        const a = ((i * 90 - 90) * Math.PI) / 180;
        return (
          <text key={c} x={50 + Math.cos(a) * (r + 5)} y={50 + Math.sin(a) * (r + 5)} fontSize={5} fill={muted} textAnchor="middle" dominantBaseline="central" fontWeight={600}>
            {c}
          </text>
        );
      })}
      <circle cx={50} cy={50} r={1.6} fill={ink} />
      <line x1={50} y1={50} x2={x} y2={y} stroke={line} strokeWidth={0.6} />
      <g transform={`translate(${x} ${y}) rotate(${plane.trackDeg ?? 0}) scale(0.42) translate(-12 -12)`}>
        <path d={PLANE_PATH} fill={ink} />
      </g>
    </svg>
  );
}

function WakeNote({ state, night, idle }: { state: WakeState; night: boolean; idle: boolean }) {
  const muted = night ? 'text-cloud-300' : 'text-ink-muted';
  if (state === 'on') {
    return <p className={`text-sm transition-opacity duration-500 ${muted} ${idle ? 'opacity-0' : 'opacity-100'}`}>Screen stays on</p>;
  }
  if (state === 'pending') return null;
  return (
    <p className={`text-sm ${muted}`}>
      {state === 'unsupported'
        ? 'This browser can’t keep the screen on: turn off auto-lock in the device’s settings.'
        : 'Tap the screen to keep it on.'}
    </p>
  );
}
