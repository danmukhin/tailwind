import type { RarityTier } from '@tw/shared';

/**
 * Radar lock difficulty, by rarity. Tap while the sweep line is inside the lock zone.
 * Rarer planes need more locks, sweep faster, have a narrower zone, and (Epic and up)
 * the zone drifts back and forth. After each lock the sweep reverses and speeds up.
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
  common: {
    locks: 1,
    sweepSeconds: 3.0,
    zoneDeg: 60,
    driftDeg: 0,
    summary: 'One lock.',
  },
  uncommon: {
    locks: 2,
    sweepSeconds: 2.4,
    zoneDeg: 44,
    driftDeg: 0,
    summary: 'Two locks. The sweep reverses after the first.',
  },
  rare: {
    locks: 3,
    sweepSeconds: 2.0,
    zoneDeg: 34,
    driftDeg: 0,
    summary: 'Three locks. The sweep reverses and speeds up after each.',
  },
  epic: {
    locks: 3,
    sweepSeconds: 1.7,
    zoneDeg: 28,
    driftDeg: 25,
    summary: 'Three locks. The zone drifts, and the sweep reverses after each lock.',
  },
  legendary: {
    locks: 4,
    sweepSeconds: 1.4,
    zoneDeg: 22,
    driftDeg: 40,
    summary: 'Four locks. Narrow zone, wide drift, faster every lock.',
  },
};

export const MAX_MISSES = 3;
export const SPEEDUP = 0.85; // multiply revolution time after each lock
export const CLEAN_BONUS = 1.5; // XP multiplier for catching with zero misses
export const DRIFT_SECONDS = 1.1; // one side-to-side swing of a drifting zone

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
