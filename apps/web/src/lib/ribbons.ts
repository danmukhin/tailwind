import { COLLECTION_SETS, setProgress, type Caught, type NearbyAircraft } from '@tw/shared';
import { BADGES } from './badges.ts';
import type { LocalCatch } from './catches.ts';
import { ageTag, BRAND_NEW_YEARS, TIER_RANK, VINTAGE_YEARS } from './format.ts';

/**
 * Ribbons: corner bands that say one thing about a plane, worked out from your catches and the
 * plane's data. Each has its own colour (picked 2026-12-02). On a live plane they're reasons to catch
 * it; in the Hangar they mark what a catch earned. At most two show, in this order.
 */
export type RibbonId =
  | 'caught'
  | 'badge'
  | 'new-type'
  | 'new-airline'
  | 'for-set'
  | 'set'
  | 'record'
  | 'vintage'
  | 'brand-new'
  | 'first';

export const RIBBONS: Record<RibbonId, { label: string; color: string; meaning: string }> = {
  caught: { label: 'CAUGHT', color: '#0C6354', meaning: 'You caught this airframe today.' },
  badge: { label: 'BADGE', color: '#5B3F8C', meaning: 'Catching it unlocks a badge you don’t have yet.' },
  'new-type': { label: 'NEW TYPE', color: '#C2462E', meaning: 'No plane of this type in your Hangar yet.' },
  'new-airline': { label: 'NEW AIRLINE', color: '#A33B6A', meaning: 'You’ve never caught this airline.' },
  'for-set': { label: 'FOR SET', color: '#2F5C8A', meaning: 'A missing piece of a collection set.' },
  set: { label: 'SET', color: '#2F5C8A', meaning: 'Part of a collection set you finished.' },
  record: { label: 'RECORD', color: '#1E2A4A', meaning: 'It would be your rarest or oldest plane.' },
  vintage: { label: 'VINTAGE', color: '#7A5B3A', meaning: `Built ${VINTAGE_YEARS} or more years ago.` },
  'brand-new': { label: 'BRAND NEW', color: '#3A6FB8', meaning: `Built in the last ${BRAND_NEW_YEARS} years.` },
  first: { label: 'FIRST', color: '#4A5677', meaning: 'Your very first catch.' },
};

/** Badges earned by catching enough planes, whichever they are. */
const COUNT_BADGES = new Set(['first', 'log10']);

/** How many ribbons a photo shows at once (the rest still count, they just aren't drawn). */
export const MAX_RIBBONS = 2;

const caughtSets = (catches: LocalCatch[]): Caught => ({
  types: new Set(catches.flatMap((c) => (c.typeCode ? [c.typeCode] : []))),
  airlines: new Set(catches.map((c) => c.airlineIcao)),
});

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
  // The catch as it would be logged, to test badges against.
  const asCatch: LocalCatch = {
    hex: plane.hex,
    callsign: plane.callsign,
    typeCode: plane.typeCode,
    typeName: plane.typeName,
    airlineIcao: plane.airlineIcao,
    yearBuilt: plane.yearBuilt,
    tier: plane.tier,
    xp: 0,
    isRemote: false,
    caughtAt: Date.now(),
  };
  const after = [...catches, asCatch];
  // Badges any plane would earn (catch counts) don't single this one out.
  if (BADGES.some((b) => !COUNT_BADGES.has(b.id) && !b.earned(catches) && b.earned(after))) out.push('badge');

  if (plane.typeCode != null && !catches.some((c) => c.typeCode === plane.typeCode)) out.push('new-type');
  if (plane.airlineIcao && !catches.some((c) => c.airlineIcao === plane.airlineIcao)) out.push('new-airline');

  const before = caughtSets(catches);
  const with_ = caughtSets(after);
  if (COLLECTION_SETS.some((s) => {
    const was = setProgress(s, before);
    return !was.complete && setProgress(s, with_).have > was.have;
  })) out.push('for-set');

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
