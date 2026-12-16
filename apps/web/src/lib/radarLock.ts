import type { RarityTier } from '@tw/shared';
import { wobbleRules } from './gamePace.ts';

/**
 * Radar lock difficulty, by rarity. Tap while the sweep line is inside the lock zone.
 * Winning is the catch (there's no dice roll afterwards), so the game itself is the rarity gate:
 * rarer planes need more locks on a faster sweep, a narrower zone, and a zone that swings about.
 * The window for a hit is zoneDeg / 360 × sweepSeconds: about 190 ms on a common plane and
 * 90 ms on a legendary one, before the sweep speeds up after each lock. (A harder set, 2 to 4
 * locks and 160 down to 70 ms, was tried 2026-12-10 and was too hard.)
 */
export interface LockRules {
  /** Successful locks needed to catch. */
  locks: number;
  /** Seconds for one full sweep revolution at the start. */
  sweepSeconds: number;
  /** Width of the lock zone, degrees. */
  zoneDeg: number;
  /** How far the zone drifts either side of the plane, degrees (0 = fixed). */
  driftDeg: number;
  /** Plain-language summary shown in the game. */
  summary: string;
}

export const LOCK_RULES: Record<RarityTier, LockRules> = {
  common: { locks: 1, sweepSeconds: 1.52, zoneDeg: 35, driftDeg: 0, summary: 'One lock.' },
  uncommon: { locks: 2, sweepSeconds: 1.45, zoneDeg: 33, driftDeg: 0, summary: 'Two locks. The sweep reverses after the first.' },
  rare: { locks: 2, sweepSeconds: 1.35, zoneDeg: 29, driftDeg: 6, summary: 'Two locks. The target sways.' },
  epic: { locks: 3, sweepSeconds: 1.25, zoneDeg: 25, driftDeg: 10, summary: 'Three locks. The target drifts.' },
  legendary: { locks: 3, sweepSeconds: 1.17, zoneDeg: 23, driftDeg: 14, summary: 'Three locks on a narrow, drifting target.' },
};

/**
 * The rules a game plays by. Wobbled (Record perk): two rarities harder plus one more lock, on the
 * reversing sweep (WOBBLE in games/index.ts).
 */
export const lockRules = (tier: RarityTier, wobbled?: boolean): LockRules =>
  wobbleRules(LOCK_RULES, tier, wobbled, (r) => {
    const locks = r.locks + 1;
    return { locks, summary: `${['', 'One', 'Two', 'Three', 'Four', 'Five'][locks] ?? locks} locks on a narrow${r.driftDeg ? ', drifting' : ''} target. The sweep reverses after each.` };
  });

export const MAX_MISSES = 3;
export const SPEEDUP = 0.94; // multiply revolution time after each lock
export const CLEAN_BONUS = 1.5; // XP multiplier for catching with zero misses
export const DRIFT_SECONDS = 1.4; // one side-to-side swing of a drifting zone

/** Signed smallest difference a − b in degrees, in (−180, 180]. */
export function angleDiff(a: number, b: number): number {
  const d = ((((a - b) % 360) + 540) % 360) - 180;
  return d === -180 ? 180 : d;
}

/**
 * Judge a tap. `direction` is +1 for clockwise, −1 for counter-clockwise.
 * "early" means the sweep hasn't reached the zone yet.
 */
export function judgeTap(sweepDeg: number, zoneCenterDeg: number, zoneDeg: number, direction: 1 | -1) {
  const d = angleDiff(sweepDeg, zoneCenterDeg);
  if (Math.abs(d) <= zoneDeg / 2) return 'hit' as const;
  return d * direction < 0 ? ('early' as const) : ('late' as const);
}

/** SVG point on a circle, angle in compass degrees (0 = north/up, clockwise). */
export function polar(r: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  return { x: r * Math.sin(a), y: -r * Math.cos(a) };
}

/** Pie-slice path from the center between two compass angles. */
export function wedgePath(r: number, fromDeg: number, toDeg: number) {
  const a = polar(r, fromDeg);
  const b = polar(r, toDeg);
  const large = Math.abs(toDeg - fromDeg) > 180 ? 1 : 0;
  return `M0 0 L${a.x.toFixed(2)} ${a.y.toFixed(2)} A${r} ${r} 0 ${large} 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)} Z`;
}

/** Arc path (no center) between two compass angles; a full turn is drawn as two halves. */
export function arcPath(r: number, fromDeg: number, toDeg: number): string {
  if (toDeg - fromDeg >= 359.9) return `${arcPath(r, fromDeg, fromDeg + 180)} ${arcPath(r, fromDeg + 180, fromDeg + 360)}`;
  const a = polar(r, fromDeg);
  const b = polar(r, toDeg);
  const large = toDeg - fromDeg > 180 ? 1 : 0;
  return `M${a.x.toFixed(2)} ${a.y.toFixed(2)} A${r} ${r} 0 ${large} 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}

/** How hard a hooked plane fights the line while it's reeled in, in SVG units. */
export const STRUGGLE: Record<RarityTier, number> = { common: 0.5, uncommon: 0.8, rare: 1.1, epic: 1.5, legendary: 1.9 };
