import type { RarityTier } from '@tw/shared';
import { TIER_HEX, TIER_INK, TIER_LABEL } from '../lib/format.ts';

/** Rarity: a small square in the tier color and the tier name in its darker ink. */
export function RarityMark({ tier, className = '' }: { tier: RarityTier; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${className}`} style={{ color: TIER_INK[tier] }}>
      <span className="size-2 rounded-[2px]" style={{ backgroundColor: TIER_HEX[tier] }} aria-hidden />
      {TIER_LABEL[tier]}
    </span>
  );
}
