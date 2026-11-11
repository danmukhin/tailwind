import type { RarityTier } from '@tw/shared';
import { TIER_HEX, TIER_LABEL } from '../lib/format.ts';

/** Small solid pill. Sits on top of photos, so it's opaque white with a colored dot. */
export function RarityBadge({ tier }: { tier: RarityTier }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-cloud/95 px-2.5 py-1 text-xs font-bold text-ink shadow-sm">
      <span className="size-2 rounded-full" style={{ backgroundColor: TIER_HEX[tier] }} aria-hidden />
      {TIER_LABEL[tier]}
    </span>
  );
}
