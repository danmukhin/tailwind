import { PRESET_SPOTS, useSpot } from '../lib/spot.tsx';

/** Where you're spotting from: GPS, or a preset place (remote mode). */
export function SpotPicker() {
  const { spot, setSpot, locate, locating, locateError } = useSpot();

  const option = (active: boolean) =>
    `px-3 py-1.5 text-sm font-semibold transition-colors ${
      active ? 'bg-ink text-white' : 'bg-white text-ink hover:bg-lowland'
    }`;

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div role="group" aria-label="Spotting from" className="inline-flex gap-px bg-ink p-px">
        {PRESET_SPOTS.map((s) => (
          <button key={s.id} onClick={() => setSpot(s)} className={option(spot.id === s.id)} aria-pressed={spot.id === s.id}>
            {s.label}
          </button>
        ))}
        <button onClick={locate} disabled={locating} className={option(spot.id === 'gps')} aria-pressed={spot.id === 'gps'}>
          {locating ? 'Locating…' : 'My location'}
        </button>
      </div>
      {locateError && <span className="text-sm text-magenta">{locateError}</span>}
    </div>
  );
}
