import { GraduationCap, LocateFixed, PlaneLanding } from 'lucide-react';
import { PRESET_SPOTS, useSpot } from '../lib/spot.tsx';
import { Segmented } from './Button.tsx';

const ICONS = { washu: GraduationCap, stl: PlaneLanding } as const;

/** Where you're spotting from: a preset place (remote mode) or your GPS location. */
export function SpotPicker({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const { spot, setSpot, locate, locating, locateError } = useSpot();

  const options = [
    ...PRESET_SPOTS.map((s) => ({ value: s.id, label: s.label, icon: ICONS[s.id as keyof typeof ICONS] })),
    { value: 'gps', label: locating ? 'Locating…' : 'Near me', icon: LocateFixed },
  ];

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Segmented
        label="Spotting from"
        size={size}
        options={options}
        value={spot.id}
        onChange={(id) => {
          if (id === 'gps') locate();
          else setSpot(PRESET_SPOTS.find((s) => s.id === id)!);
        }}
      />
      {locateError && <span className="text-sm text-tier-epic-ink">{locateError}</span>}
    </div>
  );
}
