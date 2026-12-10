import { AIRCRAFT_TYPES, type NearbyAircraft } from '@tw/shared';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { NoPhoto } from './NoPhoto.tsx';
import { FRAME } from './PlaneCard.tsx';

export type HandCard = Pick<NearbyAircraft, 'hex' | 'callsign' | 'tier' | 'typeCode' | 'typeName' | 'photo'> & { caught?: boolean };

const W = 76; // one small card's width, px
const MAX = 340; // the big card's width: the hand never gets wider
const PEEK = 22; // with a lot of planes, at least this much of each card still shows

/**
 * The planes in your zones as a fanned hand of small trading cards above the big one (decided
 * 2026-12-09), each in its rarity frame with its photo, callsign and model. The one you're looking
 * at is lifted and outlined; tap another to play it. Overlaps more as the hand grows. Pointing at a
 * card rings its plane on the radar, and pointing at a plane there lifts its card.
 */
export function CardHand({
  cards,
  selected,
  onPick,
  hovered,
  onHover,
}: {
  cards: HandCard[];
  selected: string;
  onPick: (hex: string) => void;
  /** A plane pointed at on the radar: its card lifts. */
  hovered?: string | null;
  /** Pointing at a card here rings its plane on the radar. */
  onHover?: (hex: string | null) => void;
}) {
  const n = cards.length;
  // Room is left at the ends for the tilt.
  const gap = n < 2 ? 0 : Math.max(PEEK - W, Math.min(8, (MAX - 16 - W * n) / (n - 1)));
  const spread = Math.min(4, 14 / Math.max(1, n - 1)); // degrees between neighbours
  return (
    <div className="mx-auto flex max-w-[340px] justify-center pt-3" role="tablist" aria-label="Planes in your zones">
      {cards.map((q, i) => {
        const on = q.hex === selected;
        const tilt = (i - (n - 1) / 2) * spread;
        return (
          <button
            key={q.hex}
            type="button"
            role="tab"
            aria-selected={on}
            aria-label={`${q.callsign}, ${modelName(q)}${q.caught ? ', caught' : ''}`}
            onClick={() => onPick(q.hex)}
            onPointerEnter={(e) => e.pointerType === 'mouse' && onHover?.(q.hex)}
            onPointerLeave={(e) => e.pointerType === 'mouse' && onHover?.(null)}
            className="group relative shrink-0 rounded-[7px] text-left transition-transform duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-jade-dark motion-reduce:transition-none"
            style={{
              width: W,
              marginLeft: i ? gap : 0,
              zIndex: on ? n + 1 : i,
              transform: `translateY(${on ? -8 : 0}px) rotate(${on ? 0 : tilt}deg)`,
              transformOrigin: '50% 120%',
            }}
          >
            <span
              className={`block rounded-[7px] p-[3px] transition-transform duration-200 ${hovered === q.hex && !on ? '-translate-y-2' : ''} ${on ? 'ring-2 ring-ink ring-offset-2 ring-offset-cloud' : ''}`}
              style={{ background: FRAME[q.tier] }}
            >
              <span className={`flex aspect-[5/7] flex-col overflow-hidden rounded-[4px] bg-[#131D38] ${q.caught && !on ? 'opacity-60' : ''}`}>
                <Thumb card={q} />
                <span className="flex flex-1 flex-col justify-end px-1.5 pb-1.5">
                  <span className="flex items-center gap-0.5 font-mono text-[8px] uppercase leading-none tracking-wide text-white/60">
                    {q.caught && <Check size={9} strokeWidth={3} aria-hidden />}
                    {q.callsign}
                  </span>
                  <span className="mt-0.5 truncate font-display text-[13px] font-bold leading-tight text-white">{modelName(q)}</span>
                </span>
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function modelName(q: HandCard) {
  return q.typeCode ? (AIRCRAFT_TYPES[q.typeCode]?.name ?? q.typeName) : 'Unknown';
}

function Thumb({ card }: { card: HandCard }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="relative block aspect-[3/2] w-full shrink-0 overflow-hidden">
      {card.photo && !failed ? (
        <img src={card.photo.url} alt="" draggable={false} className="size-full select-none object-cover" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <NoPhoto tier={card.tier} typeCode={card.typeCode} size="sm" />
      )}
    </span>
  );
}
