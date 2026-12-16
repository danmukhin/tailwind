import type { RarityTier } from '@tw/shared';
import { PLANE_PATH, TIER_HEX, TIER_LABEL, TIER_TEXT } from '../lib/format.ts';

/**
 * Rarity: Tailwind's plane in the tier colour, then the tier name in its darker ink, so rarity looks
 * like the planes on the radar. On dark backgrounds (`onDark`) the name is white instead.
 * `inherit` takes the size of the text around it, so it can sit inside a heading line.
 */
export function RarityMark({
  tier,
  className = '',
  onDark = false,
  inherit = false,
}: {
  tier: RarityTier;
  className?: string;
  onDark?: boolean;
  inherit?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 ${inherit ? '' : 'text-sm font-semibold'} ${onDark ? 'text-white/90' : ''} ${className}`}
      style={onDark ? undefined : { color: TIER_TEXT[tier] }}
    >
      <svg viewBox="0 0 24 24" className={`${inherit ? 'size-[0.8em]' : 'size-4'} shrink-0 rotate-45`} style={{ fill: TIER_HEX[tier] }} aria-hidden>
        <path d={PLANE_PATH} />
      </svg>
      {TIER_LABEL[tier]}
    </span>
  );
}
