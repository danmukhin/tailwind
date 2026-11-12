import type { RarityTier } from '@tw/shared';

/**
 * Radar lock difficulty, by rarity. Tap while the sweep line is inside the lock zone.
 * Kept gentle: rarer planes ask a little more (one more lock, a slightly narrower or drifting
 * zone), while the real rarity gate is the catch chance rolled afterwards (CATCH_CHANCE).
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
  common: { locks: 1, sweepSeconds: 1.8, zoneDeg: 46, driftDeg: 0, summary: 'One lock. Wide target.' },
  uncommon: { locks: 1, sweepSeconds: 1.6, zoneDeg: 40, driftDeg: 0, summary: 'One lock.' },
  rare: { locks: 2, sweepSeconds: 1.5, zoneDeg: 36, driftDeg: 0, summary: 'Two locks. The sweep reverses after the first.' },
  epic: { locks: 2, sweepSeconds: 1.4, zoneDeg: 32, driftDeg: 10, summary: 'Two locks. The target drifts a little.' },
  legendary: { locks: 3, sweepSeconds: 1.3, zoneDeg: 30, driftDeg: 16, summary: 'Three locks. The target drifts.' },
};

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

/**
 * Where the catch-roll marker comes to rest. The ring shows the real odds: the coral arc covers
 * `chance` of the circle from north, clockwise. A catch lands inside it, a breakout in the gap.
 * The server already decided the outcome; this only shows it.
 */
export function landingAngle(chance: number, caught: boolean, rand: number) {
  const span = Math.min(359, Math.max(1, chance * 360));
  return caught ? span * (0.12 + 0.76 * rand) : span + (360 - span) * (0.2 + 0.6 * rand);
}

/** How hard a hooked plane fights the line while the roll runs, in SVG units. */
export const STRUGGLE: Record<RarityTier, number> = { common: 0.5, uncommon: 0.8, rare: 1.1, epic: 1.5, legendary: 1.9 };
