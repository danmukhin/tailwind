import { AIRCRAFT_TYPES, splitModel, type NearbyAircraft } from '@tw/shared';
import { Check, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { NoPhoto } from './NoPhoto.tsx';
import { bigSize } from './SmallCard.tsx';
import { TIER_INK, TIER_RANK } from '../lib/format.ts';
import { cockpitPosition, useNoseFix } from '../lib/noseSide.ts';

export type HandCard = Pick<NearbyAircraft, 'hex' | 'callsign' | 'tier' | 'typeCode' | 'typeName' | 'photo' | 'airlineName' | 'distanceKm'> & { caught?: boolean };

const W = 76; // one small card's width, px
const MAX = 340; // the big card's width: the hand never gets wider
const PEEK = 22; // with a lot of planes, at least this much of each card still shows
/**
 * At most this many cards in the hand (2026-12-14, the user: "theres too many planes", picked "Top 5 +
 * more"). With more planes the hand is a deck you page through, five at a time (the user, 2026-12-15:
 * "i like the stack but i dont like the menu it opens up underneath"): a "+N" card at the end deals
 * the next five, and on the last page it goes back to the first. Swiping the hand pages too. Picking
 * a plane elsewhere (on the radar) turns to its page.
 */
const SHOW = 5;

/**
 * The hand keeps a steady order so pages don't reshuffle as planes move (2026-12-15, the user: "i dont
 * think the stacking works on mobile"; live updates re-sorted by distance every few seconds): planes
 * you can still catch first, rarest first, then in the order they showed up. Kept outside the
 * component, along with the page you're on, because the hand is rebuilt whenever the big card
 * changes plane.
 */
const firstSeen = new Map<string, number>();
let seenCount = 0;
let lastPage = 0;
function steadyOrder(cards: HandCard[]): HandCard[] {
  for (const q of cards) if (!firstSeen.has(q.hex)) firstSeen.set(q.hex, seenCount++);
  if (firstSeen.size > 500) firstSeen.clear(); // a long session: start over rather than grow forever
  return [...cards].sort((a, b) => Number(!!a.caught) - Number(!!b.caught) || TIER_RANK[b.tier] - TIER_RANK[a.tier] || (firstSeen.get(a.hex) ?? 0) - (firstSeen.get(b.hex) ?? 0));
}

/**
 * The planes in your zones as a fanned hand of small trading cards above the big one (decided
 * 2026-12-09), each like the big card in miniature: solid rarity colour, the model's first number
 * above the whole photo, the callsign and the rest of the model below it. The one you're looking
 * at is lifted and outlined; tap another to play it. Overlaps more as the hand grows. Pointing at a
 * card rings its plane on the radar, and pointing at a plane there lifts its card.
 */
export function CardHand({
  cards: incoming,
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
  const cards = useMemo(() => steadyOrder(incoming), [incoming]);
  const [pageWanted, setPageState] = useState(() => lastPage);
  const setPage = (next: number | ((p: number) => number)) =>
    setPageState((p) => {
      const v = typeof next === 'function' ? next(p) : next;
      lastPage = v;
      return v;
    });
  const pages = Math.max(1, Math.ceil(cards.length / SHOW));
  const page = Math.min(pageWanted, pages - 1);
  const shown = cards.slice(page * SHOW, page * SHOW + SHOW);
  const after = cards.length - (page + 1) * SHOW; // planes on the pages after this one
  const paged = pages > 1;
  // The deal animation plays only when you turn a page, not when the hand is rebuilt for another
  // plane (the user, 2026-12-15: "everytime i press a card on desktop it does a reshuffling animation").
  const [dealing, setDealing] = useState(false);
  const turn = (by: number) => {
    setDealing(true);
    setPage((p) => (Math.min(p, pages - 1) + by + pages) % pages);
  };
  // A plane picked elsewhere (the radar) turns the hand to its page, if it isn't on this one. Only
  // when the pick changes, so paging past the plane you're looking at doesn't snap back.
  useEffect(() => {
    const i = cards.findIndex((q) => q.hex === selected);
    if (i >= 0 && Math.floor(i / SHOW) !== page) setPage(Math.floor(i / SHOW));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);
  // Swipe the hand left or right to page (a swipe isn't also a tap on the card under it).
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const onPointerDown = (e: React.PointerEvent) => {
    swiped.current = false;
    swipe.current = paged ? { x: e.clientX, y: e.clientY } : null;
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const s0 = swipe.current;
    swipe.current = null;
    if (!s0) return;
    const dx = e.clientX - s0.x;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(e.clientY - s0.y)) {
      swiped.current = true;
      // Only the click this swipe ends in is swallowed; a later keyboard press still counts.
      setTimeout(() => (swiped.current = false), 50);
      turn(dx < 0 ? 1 : -1);
    }
  };
  const n = shown.length + (paged ? 1 : 0);
  // Room is left at the ends for the tilt.
  const gap = n < 2 ? 0 : Math.max(PEEK - W, Math.min(8, (MAX - 16 - W * n) / (n - 1)));
  const spread = Math.min(4, 14 / Math.max(1, n - 1)); // degrees between neighbours
  return (
    <div className="mx-auto max-w-[340px]">
    <div
      key={page}
      className="flex touch-pan-y justify-center pt-3"
      role="tablist"
      aria-label={paged ? `Planes in your zones, ${page * SHOW + 1} to ${page * SHOW + shown.length} of ${cards.length}` : 'Planes in your zones'}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => (swipe.current = null)}
    >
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
            onClick={() => !swiped.current && onPick(q.hex)}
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
              className={`${dealing ? 'hand-deal ' : ''}relative flex aspect-[5/7] flex-col overflow-hidden rounded-[7px] [container-type:inline-size] transition-transform duration-200 ${hovered === q.hex && !on ? '-translate-y-2' : ''} ${on ? 'ring-2 ring-ink ring-offset-2 ring-offset-cloud' : ''} ${q.caught && !on ? 'opacity-60' : ''}`}
              style={{ background: TIER_INK[q.tier], animationDelay: `${i * 35}ms` }}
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
      {paged && (
        // The deck: deals the next five, or on the last page goes back to the first.
        <button
          type="button"
          aria-label={after > 0 ? `Next ${Math.min(SHOW, after)} planes, ${after} more in your zones` : 'Back to the first planes'}
          onClick={() => !swiped.current && turn(1)}
          className="group relative shrink-0 rounded-[7px] text-left transition-transform duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-jade-dark motion-reduce:transition-none"
          style={{
            width: W,
            marginLeft: gap,
            zIndex: n,
            transform: `rotate(${((n - 1) / 2) * spread}deg)`,
            transformOrigin: '50% 120%',
          }}
        >
          {/* A couple of card edges behind it, so it reads as a pile */}
          <span aria-hidden className="absolute inset-0 translate-x-[5px] translate-y-[3px] rounded-[7px] border border-cloud-300 bg-white" />
          <span aria-hidden className="absolute inset-0 translate-x-[2.5px] translate-y-[1.5px] rounded-[7px] border border-cloud-300 bg-white" />
          <span className="relative flex aspect-[5/7] flex-col items-center justify-center rounded-[7px] border border-cloud-300 bg-white text-ink transition-transform duration-150 group-hover:-translate-y-1 group-active:translate-y-0.5">
            {after > 0 ? (
              <span className="font-display text-[34px] font-bold leading-none tracking-[-0.02em]">+{after}</span>
            ) : (
              <RotateCcw size={26} strokeWidth={2.25} aria-hidden />
            )}
            <span className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.08em] text-ink-muted">{after > 0 ? 'Next' : 'First'}</span>
          </span>
        </button>
      )}
    </div>
    {paged && (
      // Where you are in the deck: one short bar per page.
      <div className="mt-3 flex justify-center gap-1" aria-hidden>
        {Array.from({ length: pages }, (_, p) => (
          <span key={p} className={`h-[3px] w-4 rounded-full ${p === page ? 'bg-ink' : 'bg-cloud-300'}`} />
        ))}
      </div>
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
