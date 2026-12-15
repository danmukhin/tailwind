import { insigniaFor, RANKS } from '@tw/shared';

/**
 * A pilot's shoulder board for a level: navy, rounded at the top, with stripes and then stars
 * (progression.ts `insigniaFor`). From Flying Ace (25) the stripes and stars are gold; Tailwind
 * Legend wears a black board with gold. `outline` draws the one you're working towards, empty and faint.
 */
export function ShoulderBoard({ level, width = 28, outline = false, className = '' }: { level: number; width?: number; outline?: boolean; className?: string }) {
  const { stripes, stars, gold, goldBoard } = insigniaFor(level);
  const mark = outline ? 'bg-ink-faint' : gold ? 'bg-gradient-to-b from-[#ffe48a] to-[#c9971c]' : 'bg-cloud-100';
  const pad = Math.max(3, Math.round(width / 8));
  const stripeH = Math.max(2, Math.round(width / 11));
  const star = Math.max(3, Math.round(width / 9));
  return (
    <span
      role="img"
      aria-label={`${RANKS[level - 1]?.title ?? ''} shoulder board: ${gold ? 'gold, ' : ''}${stripes} ${stripes === 1 ? 'stripe' : 'stripes'}${stars ? `, ${stars} ${stars === 1 ? 'star' : 'stars'}` : ''}`}
      className={`inline-flex shrink-0 flex-col justify-end ${outline ? 'ring-1 ring-inset ring-ink-faint' : goldBoard ? 'bg-[#0c0c0e] ring-1 ring-inset ring-[#e0a410]' : 'bg-ink'} ${className}`}
      style={{
        width,
        height: Math.round(width * 1.5),
        borderRadius: `${width / 2}px ${width / 2}px 3px 3px`,
        padding: `0 ${pad}px ${pad + 1}px`,
        gap: Math.max(2, Math.round(stripeH * 0.8)),
      }}
    >
      {stars > 0 && (
        <span className="mb-auto flex justify-center" style={{ gap: Math.max(1, star / 2), marginTop: width / 3 }}>
          {Array.from({ length: stars }, (_, i) => (
            <span key={i} className={`rotate-45 ${mark}`} style={{ width: star, height: star }} />
          ))}
        </span>
      )}
      {Array.from({ length: stripes }, (_, i) => (
        <span key={i} className={`rounded-[1px] ${mark}`} style={{ height: stripeH }} />
      ))}
    </span>
  );
}
