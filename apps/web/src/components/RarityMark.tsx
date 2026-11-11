import type { RarityTier } from '@tw/shared';
import { TIER_HEX, TIER_LABEL } from '../lib/format.ts';

/** Rarity as a small square swatch and the tier name in the tier's color. */
export function RarityMark({ tier }: { tier: RarityTier }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold" style={{ color: TIER_HEX[tier] }}>
      <span className="size-2.5" style={{ backgroundColor: TIER_HEX[tier] }} aria-hidden />
      {TIER_LABEL[tier]}
    </span>
  );
}
