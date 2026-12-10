import { AIRCRAFT_TYPES, type RarityTier } from '@tw/shared';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { NoPhoto } from './NoPhoto.tsx';
import { CARD_NAVY, FRAME } from './PlaneCard.tsx';
import { RarityMark } from './RarityMark.tsx';

const NEW_RED = '#C2462E';
const CAUGHT_JADE = '#0C6354';

/** The model without its maker ("737 MAX 8"), like the big card. */
export function modelName(typeCode: string | null, typeName: string) {
  if (typeCode && AIRCRAFT_TYPES[typeCode]) return AIRCRAFT_TYPES[typeCode].name;
  // Forecasts only carry the full name ("Boeing 737 MAX 8"): find the type by it.
  const byName = Object.values(AIRCRAFT_TYPES).find((t) => `${t.manufacturer} ${t.name}` === typeName);
  return byName?.name ?? (typeName || 'Model not broadcast');
}

/**
 * A plane as a small trading card for lists (decided 2026-12-09): the big card in miniature. Its
 * rarity frame, the photo, a bookmark tab (×N IN HANGAR, NEW TYPE, or CAUGHT), then on navy a
 * readout line (when it arrives or where it is), the rarity, the model and the airline. Tap to open
 * it as the big card.
 */
export function SmallCard({
  tier,
  photo,
  typeCode,
  callsign,
  model,
  airline,
  readout,
  inHangar,
  caught = false,
  selected = false,
  onPick,
}: {
  tier: RarityTier;
  photo: { url: string; credit: string | null } | null;
  typeCode: string | null;
  callsign: string;
  model: string;
  airline: string;
  readout: string;
  /** Planes of this type in your Hangar; null when the type isn't known. */
  inHangar: number | null;
  caught?: boolean;
  selected?: boolean;
  onPick: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const shown = photo && !failed ? photo : null;
  const tab = caught
    ? { color: CAUGHT_JADE, big: <Check size={13} strokeWidth={3} />, small: 'CAUGHT' }
    : inHangar === 0
      ? { color: NEW_RED, big: 'NEW', small: 'TYPE' }
      : inHangar != null
        ? { color: CARD_NAVY, big: `×${inHangar}`, small: 'HANGAR' }
        : null;
  return (
    <button
      type="button"
      data-reveal
      onClick={onPick}
      aria-current={selected || undefined}
      aria-label={`${callsign}, ${airline} ${model}, ${readout}${caught ? ', caught today' : inHangar === 0 ? ', a new type' : ''}`}
      className="group block w-full rounded-[11px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-jade-dark focus-visible:ring-offset-2 focus-visible:ring-offset-cloud"
    >
      <span
        className={`block rounded-[11px] p-[5px] transition-transform duration-200 group-hover:-translate-y-1 motion-reduce:transition-none ${selected ? 'ring-2 ring-ink ring-offset-2 ring-offset-cloud' : ''}`}
        style={{ background: FRAME[tier] }}
      >
        <span className={`relative flex aspect-[5/7] flex-col overflow-hidden rounded-[7px] ${caught ? 'opacity-60' : ''}`} style={{ background: CARD_NAVY }}>
          <span className="relative block aspect-[3/2] w-full shrink-0 overflow-hidden">
            {shown ? (
              <img src={shown.url} alt="" draggable={false} loading="lazy" className="size-full select-none object-cover" onError={() => setFailed(true)} />
            ) : (
              <NoPhoto tier={tier} typeCode={typeCode} size="sm" />
            )}
            {/* Planespotters asks for the photographer's name wherever a photo is shown. */}
            {shown?.credit && (
              <span className="pointer-events-none absolute bottom-1 left-1.5 max-w-[85%] truncate text-[8px] text-white/90 [text-shadow:0_1px_2px_rgb(0_0_0/0.8)]">
                © {shown.credit}
              </span>
            )}
          </span>

          <span className="flex min-h-0 flex-1 flex-col justify-between px-2.5 pb-2.5 pt-2 text-white">
            <span className="block truncate border-b border-white/[0.12] pb-1.5 font-mono text-[11px] uppercase tracking-wide">{readout}</span>
            <span className="block min-w-0">
              <span className="flex items-center justify-between gap-2">
                <RarityMark tier={tier} onDark className="!text-[9px] !font-normal font-mono uppercase tracking-[0.08em] [&>svg]:!size-2.5" />
                <span className="font-mono text-[9px] tracking-wide text-white/55">{callsign}</span>
              </span>
              <span className="mt-1 block truncate font-display text-[22px] font-bold leading-none tracking-[-0.01em]">{model}</span>
              <span className="mt-1 block truncate font-display text-sm font-semibold text-white/80">{airline}</span>
            </span>
          </span>

          {tab && (
            <span aria-hidden className="absolute right-2 top-0 [filter:drop-shadow(0_1px_2px_rgb(0_0_0/0.35))]">
              <span
                className="block w-9 pb-[9px] pt-1.5 text-center text-white [clip-path:polygon(0_0,100%_0,100%_100%,50%_84%,0_100%)]"
                style={{ background: tab.color }}
              >
                <span className="flex h-3.5 items-center justify-center font-mono text-[13px] leading-none">{tab.big}</span>
                <span className="mt-0.5 block font-mono text-[6.5px] leading-tight tracking-[0.06em]">{tab.small}</span>
              </span>
            </span>
          )}
        </span>
      </span>
    </button>
  );
}
