import { AIRCRAFT_TYPES, COLLECTION_SETS, setProgress, type RarityTier } from '@tw/shared';
import { BADGES } from './badges.ts';
import type { LocalCatch } from './catches.ts';
import { ageTag, TIER_RANK } from './format.ts';
import type { RibbonId } from './ribbons.ts';

/** Types that aren't airliners; left out of the collection. */
const NOT_AIRLINERS = new Set(['C17', 'C130', 'A400', 'PC12', 'B350', 'FA20', 'E55P', 'C208', 'B190']);

/** Every airliner type there is to collect, by designator. */
export const AIRLINER_CODES = Object.keys(AIRCRAFT_TYPES).filter((c) => !NOT_AIRLINERS.has(c));

/** How many airliner types there are to collect. */
export const AIRLINER_TYPES = AIRLINER_CODES.length;

/** A type's full name, maker first ("Boeing 737-800"). */
export const typeFullName = (code: string, fallback = code) =>
  AIRCRAFT_TYPES[code] ? `${AIRCRAFT_TYPES[code].manufacturer} ${AIRCRAFT_TYPES[code].name}` : fallback;

/** Badges earned by catching enough planes, whichever they are: they don't single out a type. */
const COUNT_BADGES = new Set(['first', 'log10']);

/** The order ribbons show in the Hangar, most telling first. */
export const HANGAR_RIBBONS: RibbonId[] = ['badge', 'set', 'record', 'first', 'vintage', 'brand-new'];

export interface TypeEntry {
  code: string;
  name: string;
  count: number;
  /** The catch whose photo stands for the type: one with a photo, the rarest, then the latest. */
  best: LocalCatch;
  tier: RarityTier;
  ribbons: RibbonId[];
}

/**
 * Every type you've caught, most caught first, with the ribbons it has earned: BADGE (its catch
 * earned a badge), SET (part of a set you finished), RECORD (your rarest or
 * oldest plane), FIRST (your first catch), VINTAGE and BRAND NEW (by airframe age).
 */
export function hangarTypes(catches: LocalCatch[]): TypeEntry[] {
  const byType = new Map<string, LocalCatch[]>();
  for (const c of catches) if (c.typeCode) byType.set(c.typeCode, [...(byType.get(c.typeCode) ?? []), c]);

  const ribbons = new Map<string, Set<RibbonId>>();
  const give = (code: string | null | undefined, r: RibbonId) => {
    if (!code) return;
    ribbons.set(code, (ribbons.get(code) ?? new Set()).add(r));
  };

  const oldestFirst = [...catches].sort((a, b) => a.caughtAt - b.caughtAt);
  give(oldestFirst[0]?.typeCode, 'first');

  // BADGE: the catch that tipped each badge over (count-only badges don't belong to a type).
  let left = BADGES.filter((b) => !COUNT_BADGES.has(b.id) && b.earned(catches));
  for (let i = 0; i < oldestFirst.length && left.length; i++) {
    const upTo = oldestFirst.slice(0, i + 1);
    const won = left.filter((b) => b.earned(upTo));
    if (won.length) give(oldestFirst[i]!.typeCode, 'badge');
    left = left.filter((b) => !won.includes(b));
  }

  // SET: types in a type set you've finished.
  const caught = { types: new Set(byType.keys()), airlines: new Set(catches.map((c) => c.airlineIcao)) };
  for (const set of COLLECTION_SETS) {
    if (set.by !== 'type' || !setProgress(set, caught).complete) continue;
    for (const code of byType.keys()) if (set.members.some((m) => m.codes.includes(code))) give(code, 'set');
  }

  // RECORD: your rarest catch (the first at the top tier) and your oldest airframe.
  if (catches.length) {
    const top = Math.max(...catches.map((c) => TIER_RANK[c.tier]));
    give(oldestFirst.find((c) => TIER_RANK[c.tier] === top)?.typeCode, 'record');
    const dated = catches.filter((c) => c.yearBuilt != null);
    if (dated.length) give(dated.reduce((a, b) => (b.yearBuilt! < a.yearBuilt! ? b : a)).typeCode, 'record');
  }

  const out: TypeEntry[] = [];
  for (const [code, list] of byType) {
    for (const c of list) {
      const age = ageTag(c.yearBuilt);
      if (age === 'Vintage') give(code, 'vintage');
      if (age === 'Brand new') give(code, 'brand-new');
    }
    const best = [...list].sort(
      (a, b) => Number(Boolean(b.photoUrl)) - Number(Boolean(a.photoUrl)) || TIER_RANK[b.tier] - TIER_RANK[a.tier] || b.caughtAt - a.caughtAt,
    )[0]!;
    const mine = ribbons.get(code) ?? new Set<RibbonId>();
    out.push({
      code,
      name: typeFullName(code, best.typeName),
      count: list.length,
      best,
      // Rarity depends on the airline too; a type shows the rarest one you have.
      tier: list.reduce((t, c) => (TIER_RANK[c.tier] > TIER_RANK[t] ? c.tier : t), list[0]!.tier),
      ribbons: HANGAR_RIBBONS.filter((r) => mine.has(r)),
    });
  }
  // Most caught first; ties go to the rarer type, then the one caught most recently.
  return out.sort((a, b) => b.count - a.count || TIER_RANK[b.tier] - TIER_RANK[a.tier] || b.best.caughtAt - a.best.caughtAt);
}

export interface AirlineEntry {
  icao: string;
  name: string;
  count: number;
  /** The types you've caught from this airline, most caught first. */
  types: string[];
  /** The catch whose photo stands for the airline (the latest one with a photo). */
  best: LocalCatch;
}

/** Every airline you've caught, most caught first. */
export function hangarAirlines(catches: LocalCatch[]): AirlineEntry[] {
  const byAirline = new Map<string, LocalCatch[]>();
  for (const c of catches) byAirline.set(c.airlineIcao, [...(byAirline.get(c.airlineIcao) ?? []), c]);
  return [...byAirline.entries()]
    .map(([icao, list]) => {
      const typeCounts = new Map<string, number>();
      for (const c of list) if (c.typeCode) typeCounts.set(c.typeCode, (typeCounts.get(c.typeCode) ?? 0) + 1);
      const latest = [...list].sort((a, b) => b.caughtAt - a.caughtAt);
      return {
        icao,
        name: latest.find((c) => c.airlineName)?.airlineName ?? icao,
        count: list.length,
        types: [...typeCounts.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t),
        best: latest.find((c) => c.photoUrl) ?? latest[0]!,
      };
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
