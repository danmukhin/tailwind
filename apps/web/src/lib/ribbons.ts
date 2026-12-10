import type { NearbyAircraft } from '@tw/shared';
import type { LocalCatch } from './catches.ts';
import { ageTag, BRAND_NEW_YEARS, TIER_RANK, VINTAGE_YEARS } from './format.ts';

/**
 * Ribbons: corner bands that say one thing about a plane, worked out from your catches and the
 * plane's data. Each has its own colour (picked 2026-12-02). On a live plane they're reasons to catch
 * it; in the Hangar they mark what a catch earned. At most two show, in this order.
 * (BADGE, SET and FOR SET were dropped 2026-12-10 with the Hangar's sets and logbook.)
 */
export type RibbonId =
  | 'caught'
  | 'new-type'
  | 'new-airline'
  | 'record'
  | 'vintage'
  | 'brand-new'
  | 'first';

export const RIBBONS: Record<RibbonId, { label: string; color: string; meaning: string }> = {
  caught: { label: 'CAUGHT', color: '#0C6354', meaning: 'You caught this airframe today.' },
  'new-type': { label: 'NEW TYPE', color: '#C2462E', meaning: 'No plane of this type in your Hangar yet.' },
  'new-airline': { label: 'NEW AIRLINE', color: '#A33B6A', meaning: 'You’ve never caught this airline.' },
  record: { label: 'RECORD', color: '#1E2A4A', meaning: 'It would be your rarest or oldest plane.' },
  vintage: { label: 'VINTAGE', color: '#7A5B3A', meaning: `Built ${VINTAGE_YEARS} or more years ago.` },
  'brand-new': { label: 'BRAND NEW', color: '#3A6FB8', meaning: `Built in the last ${BRAND_NEW_YEARS} years.` },
  first: { label: 'FIRST', color: '#4A5677', meaning: 'Your very first catch.' },
};

/** How many ribbons a photo shows at once (the rest still count, they just aren't drawn). */
export const MAX_RIBBONS = 2;

/** Vintage or brand new, by the same rule as the card's age note (FAA year; unknown for non-US planes). */
function ageRibbon(yearBuilt: number | null | undefined): RibbonId | null {
  const tag = ageTag(yearBuilt);
  return tag === 'Vintage' ? 'vintage' : tag === 'Brand new' ? 'brand-new' : null;
}

/**
 * The ribbons for a live plane, most important first. Once it's caught, only CAUGHT and facts about
 * the airframe (its age) are left: the rest were reasons to catch it.
 */
export function planeRibbons(plane: NearbyAircraft, catches: LocalCatch[], caught: boolean): RibbonId[] {
  const age = ageRibbon(plane.yearBuilt);
  if (caught) return age ? ['caught', age] : ['caught'];

  const out: RibbonId[] = [];
  if (plane.typeCode != null && !catches.some((c) => c.typeCode === plane.typeCode)) out.push('new-type');
  if (plane.airlineIcao && !catches.some((c) => c.airlineIcao === plane.airlineIcao)) out.push('new-airline');

  // A personal best only counts once there's one to beat.
  if (catches.length > 0) {
    const rarest = Math.max(...catches.map((c) => TIER_RANK[c.tier]));
    const years = catches.flatMap((c) => (c.yearBuilt != null ? [c.yearBuilt] : []));
    const rarer = TIER_RANK[plane.tier] > rarest;
    const older = plane.yearBuilt != null && years.length > 0 && plane.yearBuilt < Math.min(...years);
    if (rarer || older) out.push('record');
  }

  if (age) out.push(age);
  return out;
}
