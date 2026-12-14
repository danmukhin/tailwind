import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import {
  AIRPORT_CLASSES,
  airportClass,
  airportBoosts,
  airportSpots,
  boostLine,
  cantBuild,
  GATE_NEEDS,
  gateFits,
  parkLine,
  PIECES,
  PLOT_PIECES,
  runwayLevel,
  RUNWAY_PLOT,
  type AirportState,
  type GateKind,
  type PieceId,
} from '@tw/shared';
import { X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AirportScene, type AirportPick } from '../airport/scene.ts';
import { Button } from '../components/Button.tsx';
import { PASS_BOTTOM, PASS_FOOT, PASS_TOP, PassField, Perforation } from '../components/Pass.tsx';
import { TierTag } from '../components/TierTag.tsx';
import { useAirport, useAirportActions } from '../lib/airport.ts';
import { gameSfx } from '../lib/gameSound.ts';
import { useReducedMotion } from '../lib/motion.ts';
import { useMedia } from '../lib/useMedia.ts';

gsap.registerPlugin(useGSAP);

/**
 * My Airport (2026-12-13, the user: "build your own airport with xp and you use your existing
 * planes to somehow expand the airport"). A 3D diorama you spin and zoom: tap a plot to build or
 * upgrade, tap a gate to park one of your catches. Building spends the budget (all the XP you've
 * earned minus what you've built; XP itself never goes down), and the airport pays it back: every
 * building and parked plane boosts the XP of the catches that fit it (@tw/shared airportBoost.ts).
 */
export function AirportPage() {
  const q = useAirport();
  const data = q.data;
  const phone = !useMedia('(min-width: 768px)');
  const reduce = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<AirportScene | null>(null);
  const [pick, setPick] = useState<AirportPick | null>(null);
  const anim = useRef<{ plot?: string; spot?: string }>({});
  const dataRef = useRef(data);
  dataRef.current = data;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const scene = new AirportScene(canvas, (p) => setPick(p), { phone, reduceMotion: reduce });
    sceneRef.current = scene;
    if (dataRef.current) scene.update(dataRef.current);
    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, [phone, reduce]);

  useEffect(() => {
    if (!data || !sceneRef.current) return;
    sceneRef.current.update(data, anim.current);
    anim.current = {};
  }, [data]);

  useEffect(() => {
    sceneRef.current?.select(pick);
  }, [pick]);

  const gates = data ? airportSpots(data.builds).length : 0;
  const cls = airportClass(data?.spent ?? 0);

  const panel = data && (
    <Panel
      data={data}
      pick={pick}
      setPick={setPick}
      onBuilt={(plot) => (anim.current = { plot })}
      onParked={(spot) => (anim.current = { spot })}
      onClose={phone && pick ? () => setPick(null) : undefined}
    />
  );

  return (
    <div className="h-full overflow-y-auto">
      <div className="page pt-6">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div>
            <h1 className="text-4xl leading-none lg:text-5xl">My Airport</h1>
            <p className="mt-2 font-mono text-sm uppercase text-ink-muted">
              {data ? (
                <>
                  {cls.name} · {gates} {gates === 1 ? 'gate' : 'gates'} · {data.parked.length} {data.parked.length === 1 ? 'plane' : 'planes'} parked
                </>
              ) : (
                'Opening the gates…'
              )}
            </p>
          </div>
          {data && (
            <div className="sm:text-right">
              <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-ink-faint">Budget</p>
              <p className="tabular font-mono text-2xl leading-tight text-jade">{xp(data.budget)}</p>
            </div>
          )}
        </div>

        <div className="mt-5 md:grid md:grid-cols-[1fr_340px] md:gap-6 lg:grid-cols-[1fr_380px]">
          <div className="relative -mx-4 h-[62dvh] min-h-[380px] touch-none select-none md:mx-0 md:h-[min(70vh,680px)]">
            <canvas ref={canvasRef} className="size-full" aria-label="Your airport. Drag to spin it, pinch or scroll to zoom, tap a plot or a gate." />
            {q.isError && <p className="absolute inset-x-0 top-1/2 text-center text-ink-muted">Couldn't load your airport. Try again in a moment.</p>}
          </div>
          {!phone && <div className="min-w-0">{panel}</div>}
          {phone && !pick && <div className="mt-4">{panel}</div>}
        </div>
      </div>
      {phone && pick && panel && <Sheet onClose={() => setPick(null)}>{panel}</Sheet>}
    </div>
  );
}

/** On phones, what you tapped opens in a sheet over the bottom of the airport. */
function Sheet({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  useGSAP(() => {
    if (!reduce) gsap.from(ref.current, { y: 40, opacity: 0, duration: 0.25, ease: 'power2.out' });
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div ref={ref} className="fixed inset-x-0 bottom-0 z-40 max-h-[52dvh] overflow-y-auto overscroll-contain px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
      {children}
    </div>,
    document.body,
  );
}

const xp = (n: number) => `${Math.round(n).toLocaleString()} XP`;

const KIND_LABEL: Record<GateKind, string> = {
  narrowbody: 'Single-aisle',
  regional: 'Regional',
  widebody: 'Widebody',
  cargo: 'Cargo',
  any: 'Any plane',
};

const plotName = (plot: string) => (plot === RUNWAY_PLOT ? 'Runway' : plot.toUpperCase());
const spotName = (spot: string) => {
  const [plot, i] = spot.split(':');
  return `${plotName(plot ?? '')} · ${Number(i) + 1}`;
};

interface PanelProps {
  data: AirportState;
  pick: AirportPick | null;
  setPick: (p: AirportPick | null) => void;
  onBuilt: (plot: string) => void;
  onParked: (spot: string) => void;
  onClose?: () => void;
}

/** The boarding pass beside (or under) the airport: what you tapped, and what you can do there. */
function Panel(props: PanelProps) {
  const { pick, onClose } = props;
  const close = onClose && (
    <button type="button" onClick={onClose} aria-label="Close" className="absolute right-2 top-2 flex size-10 items-center justify-center rounded-[3px] text-ink-muted hover:text-ink">
      <X size={18} aria-hidden />
    </button>
  );
  return (
    <div className="relative" role="region" aria-label="Airport details">
      {close}
      {!pick ? <Overview {...props} /> : pick.kind === 'spot' ? <SpotPanel {...props} spot={pick.spot} /> : <PlotPanel {...props} plot={pick.plot} />}
    </div>
  );
}

/** With nothing picked: what your airport boosts, and how to make it boost more. */
function Overview({ data, setPick }: PanelProps) {
  const cls = airportClass(data.spent);
  const from = AIRPORT_CLASSES[cls.index]!.from;
  const pct = cls.next ? Math.min(1, (data.spent - from) / (cls.next.at - from)) : 1;
  const boosts = airportBoosts(data.builds, data.parked);
  return (
    <>
      <dl className={PASS_TOP}>
        <PassField label="Class">{cls.name}</PassField>
        <PassField label="Budget">{xp(data.budget)}</PassField>
        <PassField label="Boosts">{boosts.length}</PassField>
        <PassField label="Biggest">{boosts[0] ? `+${boosts[0].pct}%` : '—'}</PassField>
      </dl>
      <Perforation />
      <div className={PASS_BOTTOM}>
        <div className="px-4 pb-3 pt-2">
          <p className="text-[15px] leading-snug">
            Your airport boosts the XP of every catch that fits it. Build to boost more kinds of planes; park a plane to boost its airline.
          </p>
        </div>
        {boosts.length === 0 ? (
          <p className="border-t border-cloud-100 px-4 py-3 text-sm text-ink-muted">No boosts yet. Tap an empty plot and build a terminal: it boosts every 737 and A320 you catch.</p>
        ) : (
          <ul className="border-t border-cloud-100">
            {boosts.map((b) => (
              <li key={`${b.name}:${b.plot ?? b.spot}`}>
                <button
                  type="button"
                  onClick={() => setPick(b.spot ? { kind: 'spot', spot: b.spot } : { kind: 'plot', plot: b.plot! })}
                  className="flex w-full items-center gap-3 border-b border-cloud-100 px-4 py-2.5 text-left last:border-b-0 hover:bg-cloud-100/50"
                >
                  <span className="tabular w-12 shrink-0 font-mono text-sm text-jade">+{b.pct}%</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold leading-tight">{b.on.charAt(0).toUpperCase() + b.on.slice(1)}</span>
                    <span className="block truncate text-sm text-ink-muted">{b.name}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="border-t border-cloud-100 px-4 py-3">
          <div className="flex justify-between font-mono text-[11px] uppercase text-ink-muted">
            <span>{cls.name}</span>
            <span>{cls.next ? cls.next.name : 'Top class'}</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-cloud-200" aria-hidden>
            <div className="h-full rounded-full bg-jade" style={{ width: `${pct * 100}%` }} />
          </div>
          <p className="mt-3 text-sm text-ink-muted">
            Building spends your budget: all the XP you've earned, minus what you've built. Your XP and level never go down, and boosted catches count on the leaderboard. Boosts add up, to +75% on one catch.
          </p>
        </div>
        <p className={PASS_FOOT}>Drag to spin · pinch or scroll to zoom</p>
      </div>
    </>
  );
}

function PlotPanel({ data, plot, setPick, onBuilt }: PanelProps & { plot: string }) {
  const { build } = useAirportActions();
  const [busy, setBusy] = useState<PieceId | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setError(null), [plot]);

  const here = plot === RUNWAY_PLOT ? { piece: 'runway' as PieceId, level: runwayLevel(data.builds) } : data.builds.find((b) => b.plot === plot);
  const info = here ? PIECES[here.piece] : null;
  const levelName = here && info ? (here.level === 0 ? 'Grass strip' : info.levels[here.level - 1]!.name) : 'Empty';
  const spots = airportSpots(data.builds).filter((s) => s.plot === plot);
  const parked = new Map(data.parked.map((p) => [p.spot, p]));

  const doBuild = async (piece: PieceId) => {
    setBusy(piece);
    onBuilt(plot);
    const err = await build(plot, piece);
    setBusy(null);
    setError(err);
    if (err) onBuilt('');
    else gameSfx.thud(0.7);
  };

  return (
    <>
      <dl className={PASS_TOP}>
        <PassField label="Plot">{plotName(plot)}</PassField>
        <PassField label="Built">{levelName}</PassField>
        <PassField label="Level">{info ? `${here!.level} / ${info.levels.length}` : '—'}</PassField>
        <PassField label="Budget">{xp(data.budget)}</PassField>
      </dl>
      <Perforation />
      <div className={PASS_BOTTOM}>
        {error && (
          <p role="alert" className="px-4 pt-3 text-sm text-ink-muted">
            {error}
          </p>
        )}
        {here && info ? (
          <>
            <UpgradeRow data={data} plot={plot} piece={here.piece} level={here.level} busy={busy === here.piece} onBuild={doBuild} />
            {spots.length > 0 && (
              <div className="border-t border-cloud-100 px-4 py-3">
                <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">Gates · tap one to park a plane</p>
                <ul className="mt-1">
                  {spots.map((s) => {
                    const p = parked.get(s.spot);

                    return (
                      <li key={s.spot}>
                        <button
                          type="button"
                          onClick={() => setPick({ kind: 'spot', spot: s.spot })}
                          className="flex w-full items-center gap-3 border-b border-cloud-100 py-2.5 text-left last:border-b-0 hover:text-ink"
                        >
                          <span className="tabular w-12 shrink-0 font-mono text-[11px] uppercase text-ink-faint">Gate {s.index + 1}</span>
                          <span className={`min-w-0 flex-1 truncate text-sm ${p ? 'font-semibold' : 'text-ink-muted'}`}>
                            {p ? `${p.airlineName ?? p.callsign} ${p.typeName}` : `Empty · ${KIND_LABEL[s.kind].toLowerCase()}`}
                          </span>
                          {p && <TierTag tier={p.tier} />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </>
        ) : (
          <ul>
            {PLOT_PIECES.map((piece) => {
              const pi = PIECES[piece];
              const why = cantBuild(data.builds, plot, piece, data.budget, data.fleet);
              const first = pi.levels[0]!;
              const fx = [boostLine(data.builds, piece, 1), first.gates > 0 ? `+${first.gates} ${first.gates === 1 ? 'gate' : 'gates'}` : ''].filter(Boolean).join(' · ');
              return (
                <li key={piece} className="flex items-start gap-3 border-b border-cloud-100 px-4 py-3 last:border-b-0">
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-[17px] font-semibold leading-tight">{pi.name}</p>
                    <Effect fx={fx} />
                    {why && <p className="mt-1 font-mono text-[11px] uppercase leading-snug text-ink-faint">{why}</p>}
                  </div>
                  <Button size="sm" variant={why ? 'secondary' : 'dark'} disabled={!!why || busy !== null} loading={busy === piece} onClick={() => void doBuild(piece)} className="shrink-0">
                    {xp(first.cost)}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        <p className={PASS_FOOT}>{here && info ? info.blurb : 'Pick what goes here · you can upgrade it later'}</p>
      </div>
    </>
  );
}

/** The next level of what's built (or "top level"). */
function UpgradeRow({
  data,
  plot,
  piece,
  level,
  busy,
  onBuild,
}: {
  data: AirportState;
  plot: string;
  piece: PieceId;
  level: number;
  busy: boolean;
  onBuild: (piece: PieceId) => void;
}) {
  const info = PIECES[piece];
  const next = info.levels[level];
  if (!next) return <p className="px-4 py-4 text-sm text-ink-muted">Top level. Nothing more to build here.</p>;
  const why = cantBuild(data.builds, plot, piece, data.budget, data.fleet);
  const more = next.gates - (info.levels[level - 1]?.gates ?? 0);
  const fx = [boostLine(data.builds, piece, level + 1), more > 0 ? `+${more} ${more === 1 ? 'gate' : 'gates'}` : ''].filter(Boolean).join(' · ');
  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">{level === 0 ? 'Build' : 'Upgrade to'}</p>
        <p className="font-display text-[17px] font-semibold leading-tight">{next.name}</p>
        <Effect fx={fx} />
        {why && <p className="mt-1 font-mono text-[11px] uppercase leading-snug text-ink-faint">{why}</p>}
      </div>
      <Button size="sm" variant={why ? 'secondary' : 'dark'} disabled={!!why} loading={busy} onClick={() => onBuild(piece)} className="shrink-0">
        {xp(next.cost)}
      </Button>
    </div>
  );
}

/** What a build does, before you buy it: the boost it gives. */
function Effect({ fx }: { fx: string }) {
  return fx ? <p className="text-sm leading-snug text-jade">{fx}</p> : null;
}

function SpotPanel({ data, spot, setPick, onParked }: PanelProps & { spot: string }) {
  const { park } = useAirportActions();
  const [busy, setBusy] = useState<number | 'clear' | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setError(null), [spot]);

  const s = airportSpots(data.builds).find((x) => x.spot === spot);
  if (!s) return null;
  const here = data.parked.find((p) => p.spot === spot);
  const where = new Map(data.parked.map((p) => [p.catchId, p.spot]));
  const fits = data.fleet.filter((p) => gateFits(s.kind, p));

  const doPark = async (catchId: number | null) => {
    setBusy(catchId ?? 'clear');
    onParked(catchId ? spot : '');
    const err = await park(spot, catchId);
    setBusy(null);
    setError(err);
    if (!err && catchId) gameSfx.whoosh(0.5, 0.12);
  };

  return (
    <>
      <dl className={PASS_TOP}>
        <PassField label="Gate">{spotName(spot)}</PassField>
        <PassField label="Takes">{KIND_LABEL[s.kind]}</PassField>
        <PassField label="Parked">{here ? (here.airlineName ?? here.callsign) : 'Empty'}</PassField>
        <PassField label="Boosts">{here ? `${here.airlineName ?? here.airlineIcao} catches` : '—'}</PassField>
      </dl>
      <Perforation />
      <div className={PASS_BOTTOM}>
        {error && (
          <p role="alert" className="px-4 pt-3 text-sm text-ink-muted">
            {error}
          </p>
        )}
        {fits.length === 0 ? (
          <p className="px-4 py-4 text-sm text-ink-muted">None of your catches fit here yet. This gate takes {GATE_NEEDS[s.kind]}.</p>
        ) : (
          <ul>
            {fits.map((p) => {
              const at = where.get(p.catchId);
              const isHere = at === spot;
              return (
                <li key={p.catchId} className="flex items-center gap-3 border-b border-cloud-100 px-4 py-2.5 last:border-b-0">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold leading-tight">{p.airlineName ?? p.callsign}</p>
                    <p className="truncate text-sm text-ink-muted">
                      {p.typeName}
                      {at && !isHere && <span className="font-mono text-[11px] uppercase text-ink-faint"> · at {spotName(at)}</span>}
                    </p>
                    {!at && <p className="truncate text-[13px] text-jade">{parkLine(data.parked, p, spot)}</p>}
                  </div>
                  <TierTag tier={p.tier} />
                  <Button size="sm" variant={isHere ? 'secondary' : 'dark'} disabled={isHere || busy !== null} loading={busy === p.catchId} onClick={() => void doPark(p.catchId)} className="w-[88px] shrink-0">
                    {isHere ? 'Here' : at ? 'Move' : 'Park'}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="flex gap-2 border-t border-cloud-100 px-4 py-3">
          <Button size="sm" variant="secondary" onClick={() => setPick({ kind: 'plot', plot: s.plot })}>
            Back to {plotName(s.plot)}
          </Button>
          {here && (
            <Button size="sm" variant="ghost" loading={busy === 'clear'} disabled={busy !== null} onClick={() => void doPark(null)}>
              Clear gate
            </Button>
          )}
        </div>
        <p className={PASS_FOOT}>A parked plane boosts its airline · up to +15% each</p>
      </div>
    </>
  );
}
