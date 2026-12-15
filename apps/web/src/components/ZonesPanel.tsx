import {
  fmtMultiplier,
  RANKS,
  ZONES_BY_LEVEL,
  ZONE_SETTLE_MS,
  type FairnessRating,
  type FairnessReason,
  type FairnessReport,
  type PlacementReport,
  type Zone,
  type ZonesResponse,
} from '@tw/shared';
import { ChevronDown, Move, X } from 'lucide-react';
import { useState } from 'react';
import { DANGER } from '../lib/format.ts';
import { usePilot } from '../lib/catches.ts';
import { isActive, useRooting, useZoneStatus } from '../lib/zones.ts';
import { ZonesAway } from './ZonesAway.tsx';
import { Button } from './Button.tsx';
import { nextUnlock } from './LevelLadder.tsx';
import { StateTag } from './StateTag.tsx';

export type Placing = { kind: 'add' } | { kind: 'move'; zoneId: number } | { kind: 'home' };

export interface Proposal {
  lat: number;
  lon: number;
  report: PlacementReport | null;
  loading: boolean;
  error: string | null;
}

const RATING: Record<FairnessRating, { label: string; color: string }> = {
  low: { label: 'Low penalty', color: '#0C6354' },
  moderate: { label: 'Moderate penalty', color: '#826819' },
  high: { label: 'High penalty', color: '#A32D2D' },
  blocked: { label: 'Not allowed', color: DANGER },
};

const SOURCE: Record<FairnessReason['source'], string> = {
  verified: 'Verified airport data',
  estimated: 'Estimated',
  measured: 'Measured by Tailwind',
  rule: 'Game rule',
};

interface ZonesPanelProps {
  state: ZonesResponse | undefined;
  placing: Placing | null;
  proposal: Proposal | null;
  busy: boolean;
  error: string | null;
  layersOn: boolean;
  onLayers: (on: boolean) => void;
  onStart: (p: Placing) => void;
  onConfirm: () => void;
  onCancel: () => void;
  onRemove: (id: number) => void;
  onClose: () => void;
}

/** Your detection zones: what each is worth and why, plus placing, moving and removing them. */
export function ZonesPanel(props: ZonesPanelProps) {
  const { state, placing } = props;
  return (
    <div>
      <div className="mb-2 flex items-start justify-between gap-3">
        <h2 className="flex items-center gap-1 text-2xl">
          {placing ? placingTitle(placing, state) : 'Detection zones'}
        </h2>
        <Button variant="ghost" icon={X} onClick={placing ? props.onCancel : props.onClose} aria-label={placing ? 'Cancel' : 'Close zones'} className="!px-2.5" />
      </div>
      {placing ? <PlacingView {...props} placing={placing} /> : <ListView {...props} />}
    </div>
  );
}

function placingTitle(p: Placing, state: ZonesResponse | undefined) {
  if (p.kind === 'home') return 'Pick your home';
  if (p.kind === 'move') return `Move zone ${(state?.zones.findIndex((z) => z.id === p.zoneId) ?? 0) + 1}`;
  return `Place zone ${(state?.zones.length ?? 0) + 1}`;
}

function ListView({ state, busy, error, layersOn, onLayers, onStart, onRemove }: ZonesPanelProps) {
  if (!state) return <p className="text-ink-muted">Loading your zones…</p>;
  const used = state.zones.length;
  const active = state.zones.filter((z) => z.inCoverage && isActive(z)).length;
  const maxSlots = ZONES_BY_LEVEL[ZONES_BY_LEVEL.length - 1]!;
  return (
    <>
      <p className="text-ink-muted">
        <span className="tabular font-semibold text-ink">
          {active} of {state.allowed}
        </span>{' '}
        {state.allowed === 1 ? 'zone' : 'zones'} catching
      </p>
      <ZonesAway className="mt-3" />

      {!state.home && (
        <div className="mt-4">
          <p>Set your home first: zones are placed around it.</p>
          <Button size="sm" variant="secondary" className="mt-2" onClick={() => onStart({ kind: 'home' })}>
            Pick home on the map
          </Button>
        </div>
      )}

      {/* Every slot, in order: your zones, empty slots you can fill, and slots still locked */}
      <ol className="mt-4 border-t border-cloud-200">
        {state.zones.map((z, i) => (
          <ZoneRow key={z.id} zone={z} n={i + 1} busy={busy} onMove={() => onStart({ kind: 'move', zoneId: z.id })} onRemove={() => onRemove(z.id)} />
        ))}
        {Array.from({ length: Math.max(0, state.allowed - used) }, (_, k) => (
          <li key={`free-${k}`} className="flex items-center justify-between gap-3 border-b border-cloud-200 py-3">
            <div className="flex items-baseline gap-3">
              <p className="font-display text-lg font-semibold">Zone {used + k + 1}</p>
              <StateTag state="available">Not placed</StateTag>
            </div>
            {k === 0 && (
              <Button size="sm" onClick={() => onStart({ kind: 'add' })} disabled={!state.home || busy}>
                Place it
              </Button>
            )}
          </li>
        ))}
        {/* Only the next locked slot, in one line; the rest is the level ladder's job */}
        {state.allowed < maxSlots &&
          (() => {
            const n = state.allowed + 1;
            const lvl = ZONES_BY_LEVEL.findIndex((z) => z >= n) + 1;
            const need = RANKS[lvl - 1]!.minXp - state.verifiedXp;
            return (
              <li className="flex items-baseline justify-between gap-3 border-b border-cloud-200 py-3 text-ink-faint">
                <p className="font-display text-lg font-semibold">Zone {n}</p>
                <StateTag state="locked">
                  Level {lvl}, {need.toLocaleString()} XP to go
                </StateTag>
              </li>
            );
          })()}
      </ol>

      {error && <p className="mt-3 text-sm" style={{ color: DANGER }}>{error}</p>}

      <p className="mt-4 text-sm text-ink-muted">
        Zones must be centered within {state.reachKm} km of home at level {state.level}. <NextReach xp={state.verifiedXp} />
      </p>

      <label className="mt-5 flex cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" checked={layersOn} onChange={(e) => onLayers(e.target.checked)} className="size-4 accent-ink" />
        Show airports, corridors and traffic on the map
      </label>
      {layersOn && <Legend />}
    </>
  );
}

/** When reach grows next, in words. */
function NextReach({ xp }: { xp: number }) {
  const n = nextUnlock(xp);
  if (!n) return null;
  return (
    <>
      Level {n.level} ({n.xpNeeded.toLocaleString()} more XP) extends that to {n.reachKm} km.
    </>
  );
}

function ZoneRow({ zone, n, busy, onMove, onRemove }: { zone: Zone; n: number; busy: boolean; onMove: () => void; onRemove: () => void }) {
  const status = useZoneStatus(zone);
  const rooting = useRooting(zone, usePilot().level);
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const pending = status !== 'Active';
  const f = zone.fairness;
  return (
    <li className="border-b border-cloud-200 py-3">
      {/* One line: name and state, what it pays, Move. Details holds the rest. */}
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
          <p className="font-display text-lg font-semibold">Zone {n}</p>
          {!zone.inCoverage ? (
            <StateTag state="inactive">Out of coverage</StateTag>
          ) : pending ? (
            <StateTag state="pending">{status}</StateTag>
          ) : (
            <StateTag state="active">Catching</StateTag>
          )}
        </div>
        <span className="tabular shrink-0 font-display font-semibold" style={{ color: RATING[f.rating].color }} title={RATING[f.rating].label}>
          {fmtMultiplier(f.multiplier)}
        </span>
        <Button size="sm" variant="secondary" icon={Move} onClick={onMove} disabled={busy}>
          Move
        </Button>
        <Button
          size="sm"
          variant="ghost"
          icon={ChevronDown}
          onClick={() => {
            setOpen((v) => !v);
            setConfirming(false);
          }}
          aria-expanded={open}
          aria-label={`${open ? 'Hide' : 'Show'} zone ${n} details`}
          className={`!px-2 [&_svg]:transition-transform ${open ? '[&_svg]:rotate-180' : ''}`}
        />
      </div>
      {/* Taking root: after a move, rarer planes need the zone to have been there longer. */}
      {zone.inCoverage && rooting && <p className="mt-1 text-sm text-ink-muted">{rooting}</p>}

      {open && (
        <div className="mt-2">
          {(pending || rooting) && zone.inCoverage && (
            <p className="mb-2 text-sm text-ink-muted">
              New and moved zones catch common planes after {ZONE_SETTLE_MS / 60_000} minutes, rare after 1 hour, epic after 3 and legendary after 12, so zones can't chase planes.
            </p>
          )}
          {!zone.inCoverage && <p className="mb-2 text-sm text-ink-muted">It's outside live coverage. Move it to use it again.</p>}
          <Factors f={f} />
          <div className="mt-2 flex flex-wrap items-center justify-end gap-1">
            {confirming ? (
              <>
                <span className="mr-2 text-sm">Remove zone {n}? It stops catching right away.</span>
                <Button size="sm" variant="dark" onClick={onRemove} disabled={busy}>
                  Remove
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                  Keep
                </Button>
              </>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => setConfirming(true)} disabled={busy} className="!px-0">
                Remove zone
              </Button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

function Rating({ f }: { f: Pick<FairnessReport, 'rating'> }) {
  const r = RATING[f.rating];
  return (
    <span className="shrink-0 text-sm font-medium" style={{ color: r.color }}>
      {r.label}
    </span>
  );
}

function Multipliers({ f }: { f: FairnessReport }) {
  return (
    <p className="tabular text-sm text-ink-muted">
      {fmtMultiplier(f.multiplier)}
      {f.lowMultiplier !== f.multiplier && `, ${fmtMultiplier(f.lowMultiplier)} below 10,000 ft`}
    </p>
  );
}

type Factor = { label: string; effect: string; tone: 'bad' | 'meh' | 'good' | 'none' | 'blocked' };
const fmtX = (v: number) => `×${Math.round(v * 100) / 100}`;
const densityX = (ratio: number) => Math.round(Math.min(1.25, Math.max(0.45, ratio ** -0.5)) * 20) / 20;

/** One reason as a short line plus its effect. Reads the server's sentence templates (they're
 *  ours and stored with each zone); anything unrecognised shows its full sentence. */
function toFactor(r: FairnessReason): Factor {
  const t = r.text;
  const tone: Factor['tone'] = r.severity === 'blocked' ? 'blocked' : r.severity === 'high' ? 'bad' : r.severity === 'moderate' ? 'meh' : 'none';
  let m: RegExpMatchArray | null;
  if ((m = t.match(/^Within \d+ km of the runways at .*\(([^)]+)\)/))) return { label: `Right by ${m[1]}'s runways`, effect: '×0.5 low', tone };
  if ((m = t.match(/^Covers the runways of (.+?), where/))) return { label: `${m[1]} runways`, effect: 'low', tone };
  if ((m = t.match(/corridors for (.+?) run through it, so planes below 10,000 ft here pay (×\d+(?:\.\d+)?)/))) return { label: `${m[1]} approach paths`, effect: `${m[2]} low`, tone };
  if ((m = t.match(/^Not enough traffic measured yet \((\d+) of 15 minutes\)/))) return { label: `Traffic (${m[1]} of 15 min measured)`, effect: 'not yet', tone: 'none' };
  if (t.startsWith('No traffic measured')) return { label: 'Traffic (not measured yet)', effect: 'not yet', tone: 'none' };
  if ((m = t.match(/^([\d.]+)× the traffic/))) return { label: `Busy: ${m[1]}× average traffic`, effect: fmtX(densityX(Number(m[1]))), tone };
  if ((m = t.match(/^Quieter than average \(([\d.]+)×/))) return { label: `Quiet: ${m[1]}× average traffic`, effect: fmtX(densityX(Number(m[1]))), tone: 'good' };
  if (t.startsWith('About average traffic')) return { label: 'Average traffic', effect: '×1', tone: 'none' };
  if ((m = t.match(/^Overlaps your other zones by (\d+)%\. The limit is (\d+)%/))) return { label: `Overlaps your zones ${m[1]}% (limit ${m[2]}%)`, effect: 'not allowed', tone };
  if ((m = t.match(/^Overlaps your other zones by (\d+)%/))) return { label: `Overlaps your zones ${m[1]}%`, effect: `−${m[1]}%`, tone };
  return { label: t, effect: '', tone };
}

const TONE: Record<Factor['tone'], string> = { bad: '#A32D2D', meh: '#826819', good: '#0C6354', none: '#C7D1EC', blocked: DANGER };

/** Why a zone pays what it does, as a receipt: one line per factor, then what it pays. */
function Factors({ f }: { f: Pick<FairnessReport, 'reasons' | 'multiplier' | 'lowMultiplier' | 'rating'> }) {
  const split = f.lowMultiplier !== f.multiplier;
  const total = (label: string, v: number) => (
    <li className="grid grid-cols-[14px_minmax(0,1fr)_auto] items-baseline gap-2.5 py-2 text-[15px] font-semibold">
      <span />
      <span>{label}</span>
      <span className="tabular font-display" style={{ color: v >= 1 ? '#0C6354' : v >= 0.6 ? '#826819' : '#A32D2D' }}>
        {fmtX(v)}
      </span>
    </li>
  );
  return (
    <ul className="border-t border-cloud-200">
      {f.reasons.map((r, i) => {
        const x = toFactor(r);
        return (
          <li key={i} title={`${SOURCE[r.source]}: ${r.text}`} className="grid grid-cols-[14px_minmax(0,1fr)_auto] items-baseline gap-2.5 border-b border-cloud-200 py-2 text-[15px]">
            <span aria-hidden className="size-2 translate-y-[-1px] rounded-full" style={{ backgroundColor: TONE[x.tone] }} />
            <span className={x.tone === 'none' ? 'text-ink-muted' : ''}>{x.label}</span>
            <span className="tabular font-display font-semibold" style={{ color: x.tone === 'none' ? '#8590AA' : TONE[x.tone] }}>
              {x.effect}
            </span>
          </li>
        );
      })}
      {f.rating !== 'blocked' && (
        <>
          <li aria-hidden className="border-b border-ink" />
          {split ? (
            <>
              {total('Above 10,000 ft', f.multiplier)}
              {total('Below 10,000 ft', f.lowMultiplier)}
            </>
          ) : (
            total('Every catch', f.multiplier)
          )}
        </>
      )}
    </ul>
  );
}

function PlacingView({ state, placing, proposal, busy, error, onConfirm, onCancel }: ZonesPanelProps & { placing: Placing }) {
  if (placing.kind === 'home') {
    return (
      <>
        <p className="text-ink-muted">
          Tap the map where you spot from. It's rounded to about 1 km. A home picked on the map can be changed once every 12 hours; your device
          location can update it any time.
        </p>
        {proposal && (
          <div className="mt-4 flex gap-2">
            <Button onClick={onConfirm} loading={busy}>
              Set home here
            </Button>
            <Button variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          </div>
        )}
        {error && <p className="mt-3 text-sm" style={{ color: DANGER }}>{error}</p>}
      </>
    );
  }

  return <ZonePlacing state={state} placing={placing} proposal={proposal} busy={busy} error={error} onConfirm={onConfirm} onCancel={onCancel} />;
}

/** Placing or moving a zone: tap the map, see if the spot is allowed, then confirm. */
function ZonePlacing({ state, placing, proposal, busy, error, onConfirm, onCancel }: Pick<ZonesPanelProps, 'state' | 'proposal' | 'busy' | 'error' | 'onConfirm' | 'onCancel'> & { placing: Placing }) {
  const [why, setWhy] = useState(false);
  const report = proposal?.report;
  const problems = report ? report.problems.filter((p) => !report.reasons.some((r) => r.text === p)) : [];
  return (
    <>
      <p className="text-lg">{proposal ? 'Tap somewhere else to try another spot.' : 'Tap the map inside the dashed circle.'}</p>
      <p className="mt-1 text-sm text-ink-muted">
        It has to be within {state?.reachKm ?? 0} km of home. Spots by an airport (red) or in busy areas pay less XP.
      </p>
      {proposal?.loading && <p className="mt-4 text-ink-muted">Checking that spot…</p>}
      {proposal?.error && <p className="mt-4 text-sm" style={{ color: DANGER }}>{proposal.error}</p>}
      {report && (
        <div className="mt-4 border-t border-cloud-200 pt-3">
          <div className="flex items-baseline justify-between gap-3">
            <Rating f={report} />
            {report.rating !== 'blocked' && <Multipliers f={report} />}
          </div>
          {problems.length > 0 && (
            <ul className="mt-2 flex flex-col gap-1 text-sm" style={{ color: DANGER }}>
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button onClick={onConfirm} disabled={!report.allowed} loading={busy}>
              {placing.kind === 'move' ? 'Move zone here' : 'Place zone here'}
            </Button>
            <Button variant="ghost" onClick={() => setWhy((v) => !v)} aria-expanded={why}>
              {why ? 'Hide why' : 'Why this rating'}
            </Button>
          </div>
          {why && (
            <div className="mt-3">
              <Factors f={report} />
            </div>
          )}
          {report.allowed && (state?.zones.length ?? 0) > 0 && (
            <p className="mt-2 text-sm text-ink-faint">
              It catches common planes {ZONE_SETTLE_MS / 60_000} minutes after you place it, rare after 1 hour, epic after 3 and legendary after 12.
            </p>
          )}
        </div>
      )}
      {!proposal && <Legend />}
      {error && <p className="mt-3 text-sm" style={{ color: DANGER }}>{error}</p>}
      <Button variant="ghost" size="sm" className="mt-4" onClick={onCancel}>
        Cancel
      </Button>
    </>
  );
}

/** What the fairness layers on the map mean, and where each comes from. */
function Legend() {
  return (
    <ul className="mt-3 flex flex-col gap-1.5 text-sm">
      <li className="flex items-center gap-2">
        <span className="h-3 w-5 shrink-0 rounded-sm border border-[#E5484D] bg-[#E5484D]/20" aria-hidden />
        Right by the runways: low planes pay half XP (verified runways)
      </li>
      <li className="flex items-center gap-2">
        <span className="h-3 w-5 shrink-0 rounded-sm border border-dashed border-[#B98000] bg-[#B98000]/15" aria-hidden />
        Approach and departure corridors (estimated)
      </li>
      <li className="flex items-center gap-2">
        <span className="h-3 w-5 shrink-0 rounded-sm bg-gradient-to-r from-[#DCE3F5] to-[#5A6FB0]" aria-hidden />
        Airliner traffic, quiet to busy (measured)
      </li>
    </ul>
  );
}
