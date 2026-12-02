import type { RarityTier } from '@tw/shared';
import { Check } from 'lucide-react';
import { TIER_HEX, TIER_INK } from '../lib/format.ts';
import { RarityMark } from './RarityMark.tsx';

/**
 * A callsign as a tag coloured by rarity, the same as above the plane card and on the radar: filled
 * in the tier's dark shade for the plane you're on, outlined in the tier colour otherwise. A caught
 * plane gets a check, and an outlined one fades.
 */
export function CallsignTag({
  callsign,
  tier,
  filled = false,
  caught = false,
  className = '',
}: {
  callsign: string;
  tier: RarityTier;
  filled?: boolean;
  caught?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`tabular inline-flex shrink-0 items-center whitespace-nowrap rounded-[3px] px-1.5 py-0.5 font-display text-base font-semibold leading-tight ${filled ? 'text-white' : ''} ${className}`}
      style={
        filled
          ? { backgroundColor: TIER_INK[tier] }
          : { color: TIER_INK[tier], boxShadow: `inset 0 0 0 1.5px ${TIER_HEX[tier]}`, opacity: caught ? 0.6 : undefined }
      }
    >
      {caught && <Check size={14} strokeWidth={3} className="-ml-0.5 mr-1" aria-label="Caught" />}
      {callsign}
    </span>
  );
}

/**
 * Airline over type, two lines the same size and weight (type in grey), with the rarity on the type
 * line, as on the plane card. `caught` swaps the rarity for a check.
 */
export function PlaneName({
  airline,
  type,
  tier,
  caught = false,
}: {
  airline: string;
  type: string;
  tier: RarityTier;
  caught?: boolean;
}) {
  return (
    <span className="block min-w-0 font-semibold leading-snug">
      <span className="block truncate">{airline}</span>
      <span className="block truncate text-ink-muted">
        {type}
        <span aria-hidden> · </span>
        {caught ? (
          <span className="inline-flex items-center gap-1 whitespace-nowrap text-caught">
            <Check size={15} strokeWidth={3} aria-hidden />
            Caught
          </span>
        ) : (
          <RarityMark tier={tier} inherit className="whitespace-nowrap align-baseline" />
        )}
      </span>
    </span>
  );
}
