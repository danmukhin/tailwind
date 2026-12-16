import type { RarityTier } from '@tw/shared';
import { Check } from 'lucide-react';
import { TIER_HEX, TIER_INK, TIER_TEXT } from '../lib/format.ts';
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
          : { color: TIER_TEXT[tier], boxShadow: `inset 0 0 0 1.5px ${TIER_HEX[tier]}`, opacity: caught ? 0.6 : undefined }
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
      {/* When space runs out, the type name shortens; the rarity (or Caught) always stays whole. */}
      <span className="flex min-w-0 items-center text-ink-muted">
        <span className="truncate">{type}</span>
        <span aria-hidden className="shrink-0 whitespace-pre"> · </span>
        {caught ? (
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-caught">
            <Check size={15} strokeWidth={3} aria-hidden />
            Caught
          </span>
        ) : (
          <RarityMark tier={tier} inherit className="shrink-0 whitespace-nowrap" />
        )}
      </span>
    </span>
  );
}
