import { PRESET_SPOTS, useSpot } from '../lib/spot.tsx';

/** Segmented control: spot from your GPS location or a preset place (remote mode). */
export function SpotPicker() {
  const { spot, setSpot, locate, locating, locateError } = useSpot();

  const option = (active: boolean) =>
    `rounded-full px-3.5 py-1.5 text-sm font-bold transition-colors ${
      active ? 'bg-ink text-cloud' : 'text-ink-soft hover:bg-air-deep'
    }`;

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div role="group" aria-label="Spotting from" className="inline-flex rounded-full bg-cloud p-1 shadow-card">
        <button onClick={locate} disabled={locating} className={option(spot.id === 'gps')} aria-pressed={spot.id === 'gps'}>
          {locating ? 'Finding you…' : 'My location'}
        </button>
        {PRESET_SPOTS.map((s) => (
          <button key={s.id} onClick={() => setSpot(s)} className={option(spot.id === s.id)} aria-pressed={spot.id === s.id}>
            {s.label}
          </button>
        ))}
      </div>
      {locateError && <span className="text-sm text-windsock-dark">{locateError}</span>}
    </div>
  );
}
