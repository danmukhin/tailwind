import type { RarityTier } from '@tw/shared';

/**
 * How fast catch games run: 1 normally. Record perk "Wobble": RadarLock sets it to the game's own
 * wobble pace (WOBBLE in games/index.ts) when a wobble starts and puts it back when the dialog
 * closes; every game reads it each frame (ticker games multiply their step by it) or when it
 * (re)starts a tween (the radar sweeps).
 */
let pace = 1;
export const gamePace = () => pace;
export const setGamePace = (p: number) => {
  pace = p;
};

/**
 * A wobbled game plays this many rarities harder (2026-12-16, the user: "the wobble needs to be
 * adjusted for each game ... it needs to make it significantly harder"; it used to only run 1.5x
 * faster). Past legendary the rules keep going the way epic to legendary went, one step at most,
 * so a wobbled legendary is harder than any normal game without becoming impossible.
 */
export const WOBBLE_STEPS = 2;
const ORDER: readonly RarityTier[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
const MAX_STEP = ORDER.length; // one past legendary

/** Each table's wobbled rules, made once per tier so a game's rules object never changes identity. */
const made = new WeakMap<object, Map<RarityTier, unknown>>();

/** One step past legendary: numbers (and lists of numbers) carry on from epic to legendary. */
function pastLegendary<T extends object>(legendary: T, epic: T): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(legendary)) {
    const before = (epic as Record<string, unknown>)[key];
    const step = (a: number, b: number) => {
      const v = a + (a - b);
      return Number.isInteger(a) && Number.isInteger(b) ? Math.round(v) : Math.round(v * 1000) / 1000;
    };
    if (typeof value === 'number' && typeof before === 'number') out[key] = step(value, before);
    else if (Array.isArray(value) && Array.isArray(before)) out[key] = value.map((v, i) => (typeof v === 'number' && typeof before[i] === 'number' ? step(v, before[i] as number) : v));
    else out[key] = value;
  }
  return out as T;
}

/**
 * A game's rules: the table's row for this rarity, or, wobbled, the row WOBBLE_STEPS rarities up
 * with the game's own twist on top. The same object every time for the same table and tier.
 */
export function wobbleRules<T extends object>(table: Record<RarityTier, T>, tier: RarityTier, wobbled: boolean | undefined, twist?: (rules: T) => Partial<T>): T {
  if (!wobbled) return table[tier];
  let byTier = made.get(table);
  if (!byTier) made.set(table, (byTier = new Map()));
  const ready = byTier.get(tier);
  if (ready) return ready as T;
  const i = Math.min(MAX_STEP, ORDER.indexOf(tier) + WOBBLE_STEPS);
  const base = i < ORDER.length ? table[ORDER[i]!] : pastLegendary(table.legendary, table.epic);
  let rules = base;
  if (twist) {
    rules = { ...base, ...twist(base) };
    // Tidy the twist's sums (0.6000000000000001 and the like).
    for (const [key, v] of Object.entries(rules)) if (typeof v === 'number' && !Number.isInteger(v)) (rules as Record<string, unknown>)[key] = Math.round(v * 1000) / 1000;
  }
  byTier.set(tier, rules);
  return rules;
}
