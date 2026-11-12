import type { RarityTier } from '@tw/shared';
import { TIER_HEX, TIER_INK, TIER_LABEL, TIER_SOFT } from '../lib/format.ts';

/** Rarity tag: pastel background, dark tier text, solid dot. */
export function RarityMark({ tier, className = '' }: { tier: RarityTier; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs font-medium ${className}`}
      style={{ backgroundColor: TIER_SOFT[tier], color: TIER_INK[tier] }}
    >
      <span className="size-1.5 rounded-full" style={{ backgroundColor: TIER_HEX[tier] }} aria-hidden />
      {TIER_LABEL[tier]}
    </span>
  );
}
