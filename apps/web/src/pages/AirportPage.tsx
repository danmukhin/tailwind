import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import {
  AIRPORT_CLASSES,
  airportClass,
  airportSpots,
  buildEffect,
  cantBuild,
  GATE_NEEDS,
  gateFits,
  PIECES,
  planeRateAt,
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
import { useAirport, useAirportActions, usePending } from '../lib/airport.ts';
import { gameSfx } from '../lib/gameSound.ts';
import { useReducedMotion } from '../lib/motion.ts';
import { useMedia } from '../lib/useMedia.ts';

gsap.registerPlugin(useGSAP);

/**
 * My Airport (2026-12-13, the user: "build your own airport with xp and you use your existing
 * planes to somehow expand the airport"). A 3D diorama you spin and zoom: tap a plot to build or
 * upgrade, tap a gate to park one of your catches. Planes at gates fly and earn cash (the simulation
 * in @tw/shared airportSim.ts), which piles up while you're away until you collect it. Building
 * spends the budget: XP ($1 each) plus cash collected, minus what's built; XP itself never goes down.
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
  const cls = airportClass(data?.sim.passengersPerDay ?? 0);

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
            <div className="flex items-end gap-5">
              <div className="sm:text-right">
                <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-ink-faint">Budget</p>
                <p className="tabular font-mono text-2xl leading-tight text-jade">{money(data.budget)}</p>
              </div>
              <Collect data={data} />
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

const money = (n: number) => `$${Math.round(n).toLocaleString()}`;
const perHour = (n: number) => (n > 0 && n < 10 ? `$${n.toFixed(1)}/h` : `$${Math.round(n).toLocaleString()}/h`);
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Collect what your flights have earned: it ticks up live, and stops at the cap until you collect. */
function Collect({ data }: { data: AirportState }) {
  const { collect } = useAirportActions();
  const { amount, full } = usePending(data);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const err = await collect();
    setBusy(false);
    if (!err) [0, 2, 4].forEach((step, i) => window.setTimeout(() => gameSfx.hit(step), i * 80)); // coins
  };
  return (
    <div className="text-right">
      <Button size="md" variant={amount >= 1 ? 'dark' : 'secondary'} disabled={amount < 1} loading={busy} onClick={() => void go()} className="tabular">
        Collect {money(amount)}
      </Button>
      <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">
        {full ? `Full · ${data.capHours} h max` : data.sim.cashPerHour > 0 ? `+${perHour(data.sim.cashPerHour)}` : 'No flights yet'}
      </p>
    </div>
  );
}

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

/** The ops board: what the airport does right now, and what would help most. */
function Overview({ data, setPick }: PanelProps) {
  const sim = data.sim;
  const cls = airportClass(sim.passengersPerDay);
  const from = AIRPORT_CLASSES[cls.index]!.from;
  const pct = cls.next ? Math.min(1, (sim.passengersPerDay - from) / (cls.next.at - from)) : 1;
  const use = sim.runway.cap > 0 ? sim.runway.wanted / sim.runway.cap : 0;
  const tip = sim.tip;
  const target = tip.spot ? ({ kind: 'spot', spot: tip.spot } as const) : tip.plot ? ({ kind: 'plot', plot: tip.plot } as const) : null;
  return (
    <>
      <dl className={PASS_TOP}>
        <PassField label="Earning">{perHour(sim.cashPerHour)}</PassField>
        <PassField label="Flights an hour">{round1(sim.flightsPerHour)}</PassField>
        <PassField label="Passengers a day">{sim.passengersPerDay.toLocaleString()}</PassField>
        <PassField label={sim.cargoPerDay > 0 ? 'Cargo a day' : 'Flights that run'}>
          {sim.cargoPerDay > 0 ? `${sim.cargoPerDay.toLocaleString()} t` : `${Math.round(sim.reliability * 100)}%`}
        </PassField>
      </dl>
      <Perforation />
      <div className={PASS_BOTTOM}>
        <div className="flex items-start gap-3 px-4 pb-3 pt-2">
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">Next move</p>
            <p className="text-[15px] leading-snug">{tip.text}</p>
          </div>
          {target && (
            <Button size="sm" variant="secondary" onClick={() => setPick(target)} className="shrink-0">
              Show me
            </Button>
          )}
        </div>
        <div className="border-t border-cloud-100 px-4 py-3">
          <div className="flex justify-between font-mono text-[11px] uppercase text-ink-muted">
            <span>Runway</span>
            <span className="tabular">
              {use > 1 ? 'Full · ' : ''}
              {round1(Math.min(sim.runway.wanted, sim.runway.cap) / 2)} of {round1(sim.runway.cap / 2)} flights an hour
            </span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-cloud-200" aria-hidden>
            <div className={`h-full rounded-full ${use > 1 ? 'bg-ink' : 'bg-jade'}`} style={{ width: `${Math.min(1, use) * 100}%` }} />
          </div>
        </div>
        <div className="border-t border-cloud-100 px-4 py-3">
          <div className="flex justify-between font-mono text-[11px] uppercase text-ink-muted">
            <span>{cls.name}</span>
            <span>{cls.next ? cls.next.name : 'Top class'}</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-cloud-200" aria-hidden>
            <div className="h-full rounded-full bg-jade" style={{ width: `${pct * 100}%` }} />
          </div>
          {cls.next && (
            <p className="mt-1.5 font-mono text-[11px] uppercase text-ink-muted">
              {(cls.next.at - sim.passengersPerDay).toLocaleString()} more passengers a day makes it a {cls.next.name.toLowerCase()}
            </p>
          )}
          <p className="mt-3 text-sm text-ink-muted">
            Planes at your gates fly and earn cash, even while you're away (up to {data.capHours} hours' worth, then collect). Rarer planes earn more. Cash and XP both go into your budget; your XP never goes down.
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
        <PassField label="Budget">{money(data.budget)}</PassField>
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
                    const rate = data.sim.planes.find((x) => x.spot === s.spot)?.cashPerHour;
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
                          {p && rate !== undefined && <span className="tabular shrink-0 font-mono text-[11px] text-jade">{perHour(rate)}</span>}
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
              const fx = buildEffect(data, plot, piece);
              return (
                <li key={piece} className="flex items-start gap-3 border-b border-cloud-100 px-4 py-3 last:border-b-0">
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-[17px] font-semibold leading-tight">{pi.name}</p>
                    <Effect fx={fx} />
                    {why && <p className="mt-1 font-mono text-[11px] uppercase leading-snug text-ink-faint">{why}</p>}
                  </div>
                  <Button size="sm" variant={why ? 'secondary' : 'dark'} disabled={!!why || busy !== null} loading={busy === piece} onClick={() => void doBuild(piece)} className="shrink-0">
                    {money(first.cost)}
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
  const fx = buildEffect(data, plot, piece);
  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">{level === 0 ? 'Build' : 'Upgrade to'}</p>
        <p className="font-display text-[17px] font-semibold leading-tight">{next.name}</p>
        <Effect fx={fx} />
        {why && <p className="mt-1 font-mono text-[11px] uppercase leading-snug text-ink-faint">{why}</p>}
      </div>
      <Button size="sm" variant={why ? 'secondary' : 'dark'} disabled={!!why} loading={busy} onClick={() => onBuild(piece)} className="shrink-0">
        {money(next.cost)}
      </Button>
    </div>
  );
}

/** What a build does, before you buy it: its job in a few words, and the $/hour it adds. */
function Effect({ fx }: { fx: { cashPerHour: number; line: string } }) {
  return (
    <p className="text-sm leading-snug text-ink-muted">
      {fx.line}
      {fx.cashPerHour >= 0.05 && <span className="tabular font-mono text-[12px] text-jade"> · +{perHour(fx.cashPerHour)}</span>}
    </p>
  );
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
  const flies = s.kind !== 'any';
  const now = data.sim.planes.find((x) => x.spot === spot);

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
        <PassField label="Earns">{!flies ? 'For show' : now ? perHour(now.cashPerHour) : '—'}</PassField>
      </dl>
      <Perforation />
      <div className={PASS_BOTTOM}>
        {error && (
          <p role="alert" className="px-4 pt-3 text-sm text-ink-muted">
            {error}
          </p>
        )}
        {now?.note && <p className="px-4 pt-3 font-mono text-[11px] uppercase text-ink-muted">{now.note}</p>}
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
                  </div>
                  {flies && <span className="tabular shrink-0 font-mono text-[11px] text-jade">{perHour(planeRateAt(data, spot, p))}</span>}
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
        <p className={PASS_FOOT}>{flies ? 'Rarer planes earn more · each one parks at one gate' : 'Hangar bays are for show · planes here don’t fly'}</p>
      </div>
    </>
  );
}
