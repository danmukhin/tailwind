import { AIRCRAFT_TYPES, splitModel, type NearbyAircraft } from '@tw/shared';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { NoPhoto } from './NoPhoto.tsx';
import { bigSize } from './SmallCard.tsx';
import { TIER_INK } from '../lib/format.ts';
import { cockpitPosition, useNoseFix } from '../lib/noseSide.ts';

export type HandCard = Pick<NearbyAircraft, 'hex' | 'callsign' | 'tier' | 'typeCode' | 'typeName' | 'photo'> & { caught?: boolean };

const W = 76; // one small card's width, px
const MAX = 340; // the big card's width: the hand never gets wider
const PEEK = 22; // with a lot of planes, at least this much of each card still shows

/**
 * The planes in your zones as a fanned hand of small trading cards above the big one (decided
 * 2026-12-09), each like the big card in miniature: solid rarity colour, the model's first number
 * above the whole photo, the callsign and the rest of the model below it. The one you're looking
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
              className={`relative flex aspect-[5/7] flex-col overflow-hidden rounded-[7px] [container-type:inline-size] transition-transform duration-200 ${hovered === q.hex && !on ? '-translate-y-2' : ''} ${on ? 'ring-2 ring-ink ring-offset-2 ring-offset-cloud' : ''} ${q.caught && !on ? 'opacity-60' : ''}`}
              style={{ background: TIER_INK[q.tier] }}
            >
              <span aria-hidden className="whitespace-nowrap px-1.5 pt-1.5 font-display font-bold leading-[0.8] tracking-[-0.02em] text-white" style={{ fontSize: bigSize(parts(q)[0], 86, 30) }}>
                {parts(q)[0]}
              </span>
              <span className="relative mt-[4cqw] block aspect-[3/2] w-full shrink-0 overflow-hidden">
                <Thumb card={q} />
              </span>
              {/* The rest of the model, then the callsign on its own line so it's never cut short */}
              <span className="mt-auto block px-1.5 pb-1.5 text-white">
                {parts(q)[1] && (
                  <span aria-hidden className="block whitespace-nowrap font-display font-bold leading-[0.8]" style={{ fontSize: bigSize(parts(q)[1], 86, 17) }}>
                    {parts(q)[1]}
                  </span>
                )}
                <span className="mt-1 flex items-center gap-0.5 whitespace-nowrap font-mono text-[8px] uppercase leading-none tracking-wide">
                  {q.caught && <Check size={9} strokeWidth={3} aria-hidden className="shrink-0" />}
                  {q.callsign}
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

/** The model in two, for the card's big numbers ("737" / "800"). */
function parts(q: HandCard): [string, string] {
  return q.typeCode ? splitModel(modelName(q)) : ['?', ''];
}

function Thumb({ card }: { card: HandCard }) {
  // Remembers which photo failed, so a newer photo for the same plane still gets its chance.
  const [failed, setFailed] = useState<string | null>(null);
  const url = card.photo && failed !== card.photo.url ? card.photo.url : null;
  const fix = useNoseFix(url);
  return url ? (
    <img
      src={url}
      alt=""
      draggable={false}
      loading="lazy"
      className="absolute inset-0 size-full select-none object-cover"
      style={{ objectPosition: cockpitPosition(fix) }}
      onError={() => setFailed(url)}
    />
  ) : (
    <NoPhoto tier={card.tier} typeCode={card.typeCode} size="sm" />
  );
}
