import { MAX_RIBBONS, RIBBONS, type RibbonId } from '../lib/ribbons.ts';

/**
 * Up to two ribbons across the top-right corner of a photo, the second further in with a gap between.
 * Put it inside the photo's `relative overflow-hidden` box. The words are read out once for screen
 * readers, since the bands themselves are decoration.
 */
export function Ribbons({ ids }: { ids: RibbonId[] }) {
  const shown = ids.slice(0, MAX_RIBBONS);
  if (!shown.length) return null;
  return (
    <>
      <span className="sr-only">{shown.map((id) => RIBBONS[id].label).join(', ')}</span>
      {/* Drawn back to front, so the first ribbon sits on top. */}
      {shown
        .map((id, i) => (
          <span
            key={id}
            aria-hidden
            className={`pointer-events-none absolute rotate-45 py-1 text-center font-mono text-xs tracking-wider text-white ${
              i === 0 ? '-right-[46px] top-[26px] w-[180px]' : '-right-[52px] top-[50px] w-[220px]'
            }`}
            style={{ background: RIBBONS[id].color }}
          >
            {RIBBONS[id].label}
          </span>
        ))
        .reverse()}
    </>
  );
}
