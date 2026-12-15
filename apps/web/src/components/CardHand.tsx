import { AIRCRAFT_TYPES, splitModel, type NearbyAircraft } from '@tw/shared';
import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { NoPhoto } from './NoPhoto.tsx';
import { bigSize } from './SmallCard.tsx';
import { TIER_INK, TIER_LABEL } from '../lib/format.ts';
import { cockpitPosition, useNoseFix } from '../lib/noseSide.ts';

export type HandCard = Pick<NearbyAircraft, 'hex' | 'callsign' | 'tier' | 'typeCode' | 'typeName' | 'photo' | 'airlineName' | 'distanceKm'> & { caught?: boolean };

const W = 76; // one small card's width, px
const MAX = 340; // the big card's width: the hand never gets wider
const PEEK = 22; // with a lot of planes, at least this much of each card still shows
/**
 * At most this many cards in the hand (2026-12-14, the user: "theres too many planes", picked "Top 5 +
 * more"): the first five (the rarest you can still catch come first), then a "+N more" card that opens
 * a plain list of the rest. The plane you're looking at always has a card, in the fifth spot if need be.
 */
const SHOW = 5;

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
  const [listOpen, setListOpen] = useState(false);
  // More than five planes: five cards, the rest in the list (the user, 2026-12-14: "i thought it was
  // supposed to stack when theres more than 5").
  const crowded = cards.length > SHOW;
  let shown = crowded ? cards.slice(0, SHOW) : cards;
  if (crowded && !shown.some((q) => q.hex === selected)) {
    const pick = cards.find((q) => q.hex === selected);
    if (pick) shown = [...cards.slice(0, SHOW - 1), pick];
  }
  const rest = crowded ? cards.filter((q) => !shown.includes(q)) : [];
  useEffect(() => {
    if (!rest.length) setListOpen(false);
  }, [rest.length]);
  useEffect(() => {
    if (!listOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setListOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [listOpen]);
  const n = shown.length + (rest.length ? 1 : 0);
  // Room is left at the ends for the tilt.
  const gap = n < 2 ? 0 : Math.max(PEEK - W, Math.min(8, (MAX - 16 - W * n) / (n - 1)));
  const spread = Math.min(4, 14 / Math.max(1, n - 1)); // degrees between neighbours
  return (
    <div className="mx-auto max-w-[340px]">
    <div className="flex justify-center pt-3" role="tablist" aria-label="Planes in your zones">
      {shown.map((q, i) => {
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
      {rest.length > 0 && (
        // The rest of the planes: a plain card with the count, at the end of the fan.
        <button
          type="button"
          aria-expanded={listOpen}
          aria-controls="hand-more"
          aria-label={`${rest.length} more planes in your zones`}
          onClick={() => setListOpen((o) => !o)}
          className="relative shrink-0 rounded-[7px] text-left transition-transform duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-jade-dark motion-reduce:transition-none"
          style={{
            width: W,
            marginLeft: gap,
            zIndex: n,
            transform: `translateY(${listOpen ? -8 : 0}px) rotate(${listOpen ? 0 : ((n - 1) / 2) * spread}deg)`,
            transformOrigin: '50% 120%',
          }}
        >
          <span className={`flex aspect-[5/7] flex-col items-center justify-center rounded-[7px] border border-cloud-300 bg-white text-ink ${listOpen ? 'ring-2 ring-ink ring-offset-2 ring-offset-cloud' : ''}`}>
            <span className="font-display text-[34px] font-bold leading-none tracking-[-0.02em]">+{rest.length}</span>
            <span className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.08em] text-ink-muted">{listOpen ? 'Close' : 'More'}</span>
          </span>
        </button>
      )}
    </div>
    {listOpen && rest.length > 0 && (
      // A plain list of the planes without a card: rarity, model, airline, how far. Tap one to look at it.
      <ul id="hand-more" aria-label="More planes in your zones" className="mt-4 border-t border-ink">
        {rest.map((q) => (
          <li key={q.hex} className="border-b border-cloud-300">
            <button
              type="button"
              onClick={() => {
                setListOpen(false);
                onPick(q.hex);
              }}
              onPointerEnter={(e) => e.pointerType === 'mouse' && onHover?.(q.hex)}
              onPointerLeave={(e) => e.pointerType === 'mouse' && onHover?.(null)}
              className="flex min-h-[44px] w-full items-center gap-3 px-1 py-2 text-left hover:bg-white focus-visible:bg-white focus-visible:outline-none"
            >
              <span aria-hidden className="size-2.5 shrink-0 rotate-45 rounded-[1px]" style={{ background: TIER_INK[q.tier] }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-display text-[15px] font-semibold leading-tight">{modelName(q)}</span>
                <span className="block truncate font-mono text-[10px] uppercase tracking-[0.06em] text-ink-muted">
                  {TIER_LABEL[q.tier]} · {q.airlineName ?? q.callsign}
                </span>
              </span>
              <span className="tabular shrink-0 text-right font-mono text-[11px] text-ink-muted">
                {q.caught ? (
                  <span className="inline-flex items-center gap-0.5">
                    <Check size={10} strokeWidth={3} aria-hidden />
                    CAUGHT
                  </span>
                ) : (
                  `${Math.round(q.distanceKm)} KM`
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
    )}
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
