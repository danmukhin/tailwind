import { PRESET_SPOTS, useSpot } from '../lib/spot.tsx';

/** Where you're spotting from: a preset place (remote mode) or your GPS location. */
export function SpotPicker() {
  const { spot, setSpot, locate, locating, locateError } = useSpot();

  const option = (active: boolean) =>
    `rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
      active ? 'bg-white text-ink shadow-soft' : 'text-ink-muted hover:text-ink'
    }`;

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div role="group" aria-label="Spotting from" className="inline-flex gap-1 rounded-lg bg-cloud-100 p-1">
        {PRESET_SPOTS.map((s) => (
          <button key={s.id} onClick={() => setSpot(s)} className={option(spot.id === s.id)} aria-pressed={spot.id === s.id}>
            {s.label}
          </button>
        ))}
        <button onClick={locate} disabled={locating} className={option(spot.id === 'gps')} aria-pressed={spot.id === 'gps'}>
          {locating ? 'Locating…' : 'My location'}
        </button>
      </div>
      {locateError && <span className="text-sm text-tier-epic-ink">{locateError}</span>}
    </div>
  );
}
