import { AIRCRAFT_TYPES, splitModel, type RarityTier } from '@tw/shared';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { NoPhoto } from './NoPhoto.tsx';
import { TIER_INK } from '../lib/format.ts';
import { cockpitPosition, useNoseFix } from '../lib/noseSide.ts';
import { CARD_NAVY } from './PlaneCard.tsx';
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
 * Big-number lettering sized from the card's width (the card is a size container): as large as
 * `cap`% of the width, or smaller so the text fits in `room`% of it. Barlow Semi Condensed's figures
 * and capitals run about 0.54 of their size wide.
 */
export function bigSize(text: string, room: number, cap: number) {
  return `${Math.min(cap, room / (0.54 * Math.max(1, text.length))).toFixed(1)}cqw`;
}

/**
 * A plane as a small trading card for lists (decided 2026-12-09): the big card in miniature, in
 * "big numbers" (2026-12-10). Solid rarity colour, the model's first number above the whole photo
 * and the rest below it beside the rarity and airline, then the readout (when it arrives or where it is) and
 * callsign; a bookmark tab (×N IN HANGAR, NEW TYPE, or CAUGHT). Tap to open it as the big card.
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
  const fix = useNoseFix(shown?.url);
  const [upper, lower] = typeCode || model !== 'Model not broadcast' ? splitModel(model) : ['?', 'Unknown'];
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
        className={`card-dim relative flex aspect-[5/7] flex-col overflow-hidden rounded-[11px] [container-type:inline-size] transition-transform duration-200 group-hover:-translate-y-1 motion-reduce:transition-none ${selected ? 'ring-2 ring-ink ring-offset-2 ring-offset-cloud' : ''} ${caught ? 'opacity-60' : ''}`}
        style={{ background: TIER_INK[tier] }}
      >
        <span
          aria-hidden
          className="block whitespace-nowrap px-2 pt-2 font-display font-bold leading-[0.8] tracking-[-0.02em] text-white"
          style={{ fontSize: bigSize(upper, tab ? 62 : 86, 28) }}
        >
          {upper}
        </span>

        <span className="relative mt-[2.5cqw] block aspect-[3/2] w-full shrink-0 overflow-hidden">
          {shown ? (
            <img
              src={shown.url}
              alt=""
              draggable={false}
              loading="lazy"
              className="absolute inset-0 size-full select-none object-cover"
              style={{ objectPosition: cockpitPosition(fix) }}
              onError={() => setFailed(true)}
            />
          ) : (
            <NoPhoto tier={tier} typeCode={typeCode} size="sm" />
          )}
          {/* Planespotters asks for the photographer's name wherever a photo is shown. */}
          {shown?.credit && <span className="card-words absolute inset-x-1.5 bottom-1 truncate text-[8px] text-white/90">© {shown.credit}</span>}
        </span>

        <span className="flex items-end gap-2 px-2.5 pt-[2.5cqw] text-white">
          <span className="min-w-0 flex-1 pb-px">
            <RarityMark tier={tier} onDark className="!text-[9px] !font-normal font-mono uppercase tracking-[0.08em] [&>svg]:!size-2.5" />
            <span className="mt-0.5 block truncate font-display text-xs font-semibold leading-tight text-white/90">{airline}</span>
          </span>
          <span aria-hidden className="shrink-0 whitespace-nowrap font-display font-bold leading-[0.8] tracking-[-0.01em]" style={{ fontSize: bigSize(lower, 55, 17) }}>
            {lower}
          </span>
        </span>

        <span className="mt-auto flex items-baseline justify-between gap-2 px-2.5 pb-2 font-mono uppercase text-white">
          <span className="truncate text-[11px] tracking-wide">{readout}</span>
          <span className="shrink-0 text-[9px] tracking-wide text-white/80">{callsign}</span>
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
    </button>
  );
}
