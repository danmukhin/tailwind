import type { RarityTier } from '@tw/shared';
import { TIER_HEX, TIER_LABEL, TIER_TEXT } from '../lib/format.ts';

/** The rarity in the app's outlined tag style (as on callsigns). Leaderboard and chat. */
export function TierTag({ tier, className = '' }: { tier: RarityTier; className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-[3px] px-1.5 pb-px pt-0.5 font-mono text-[11px] uppercase leading-tight tracking-[0.04em] ${className}`}
      style={{ color: TIER_TEXT[tier], boxShadow: `inset 0 0 0 1.5px ${TIER_HEX[tier]}` }}
    >
      {TIER_LABEL[tier]}
    </span>
  );
}
