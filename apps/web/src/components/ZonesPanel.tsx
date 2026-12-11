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
import { isActive, useZoneStatus } from '../lib/zones.ts';
import { Button } from './Button.tsx';
import { InfoTip } from './InfoTip.tsx';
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
          {!placing && <InfoTip topic="zone" />}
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
        <InfoTip topic="fairness" />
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

      {open && (
        <div className="mt-2">
          <p className="text-sm">
            <span className="font-medium" style={{ color: RATING[f.rating].color }}>
              {RATING[f.rating].label}
            </span>
            <span className="text-ink-muted">
              {f.lowMultiplier !== f.multiplier
                ? `: ${fmtMultiplier(f.multiplier)}, ${fmtMultiplier(f.lowMultiplier)} below 10,000 ft`
                : `: ${fmtMultiplier(f.multiplier)} on every catch`}
            </span>
          </p>
          {pending && zone.inCoverage && (
            <p className="mt-1 inline-flex items-center gap-1 text-sm text-ink-muted">
              New and moved zones wait a few minutes before catching. <InfoTip topic="settle" />
            </p>
          )}
          {!zone.inCoverage && <p className="mt-1 text-sm text-ink-muted">It's outside live coverage. Move it to use it again.</p>}
          <Reasons reasons={f.reasons} />
          <div className="mt-2 flex flex-wrap items-center gap-1">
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

function Reasons({ reasons }: { reasons: FairnessReason[] }) {
  return (
    <ul className="mt-2 flex flex-col gap-1.5">
      {reasons.map((r, i) => (
        <li key={i} className="text-sm">
          <span className="block text-xs font-medium text-ink-faint">{SOURCE[r.source]}</span>
          <span style={r.severity === 'blocked' ? { color: DANGER } : undefined}>{r.text}</span>
        </li>
      ))}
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
          {why && <Reasons reasons={report.reasons} />}
          {report.allowed && (state?.zones.length ?? 0) > 0 && (
            <p className="mt-2 text-sm text-ink-faint">It starts catching {ZONE_SETTLE_MS / 60_000} minutes after you place it.</p>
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
