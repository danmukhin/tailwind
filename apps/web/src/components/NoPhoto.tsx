import type { RarityTier } from '@tw/shared';
import { planePath, TIER_HEX, TIER_SOFT } from '../lib/format.ts';

/**
 * Where a plane has no photo (or it's still loading): a soft sky fading into the plane's rarity
 * tint, with its silhouette climbing across it in the rarity colour. Fills its `relative` parent.
 */
export function NoPhoto({ tier, typeCode, size = 'lg' }: { tier: RarityTier; typeCode: string | null; size?: 'sm' | 'lg' }) {
  return (
    <div
      aria-hidden
      className="absolute inset-0"
      style={{ background: `linear-gradient(160deg, #EAF2FB 10%, ${TIER_SOFT[tier]} 60%, ${TIER_HEX[tier]}55)` }}
    >
      <svg viewBox="0 0 24 24" className={`absolute inset-0 m-auto ${size === 'lg' ? 'size-24' : 'size-6'}`} style={{ fill: TIER_HEX[tier], transform: 'rotate(35deg)' }}>
        <path d={planePath(typeCode)} />
      </svg>
    </div>
  );
}
