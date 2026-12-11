import type { RarityTier } from '@tw/shared';
import { LOCK_RULES } from '../lib/radarLock.ts';
import { crosswindSummary } from './CrosswindGame.tsx';
import { glideSummary } from './GlideGame.tsx';
import { flareSummary } from './FlareGame.tsx';
import { parkSummary } from './ParkGame.tsx';
import { taxiSummary } from './TaxiGame.tsx';
import { birdsSummary } from './BirdsGame.tsx';
import { deiceSummary } from './DeiceGame.tsx';
import { bagsSummary } from './BagsGame.tsx';
import { refuelSummary } from './RefuelGame.tsx';
import { bridgeSummary } from './BridgeGame.tsx';
import { dodgeSummary } from './DodgeGame.tsx';
import { tsaSummary } from './TsaGame.tsx';
import { claimSummary } from './ClaimGame.tsx';

/**
 * The catch minigames. Each plane gets one (picked from its hex, so it's the same game every
 * time you see that plane). All of them end the same way: win and the plane is caught, or three
 * misses and it gets away. There's no dice roll after the game, so the game is the whole
 * challenge: commons are quick, and each tier up asks noticeably more.
 */
export type GameKind =
  | 'radar'
  | 'tune'
  | 'waypoints'
  | 'glide'
  | 'crosswind'
  | 'flare'
  | 'park'
  | 'taxi'
  | 'birds'
  | 'deice'
  | 'bags'
  | 'refuel'
  | 'bridge'
  | 'dodge'
  | 'tsa'
  | 'claim';
export const GAME_KINDS: readonly GameKind[] = [
  'radar',
  'tune',
  'waypoints',
  'glide',
  'crosswind',
  'flare',
  'park',
  'taxi',
  'birds',
  'deice',
  'bags',
  'refuel',
  'bridge',
  'dodge',
  'tsa',
  'claim',
] as const;

/** The plane being caught, for games that use it (Practice makes one up). */
export interface GamePlane {
  callsign: string;
  typeCode: string | null;
}

export interface MiniGameProps {
  tier: RarityTier;
  /** The plane being caught. Optional: a game must work without it. */
  plane?: GamePlane;
  /** A mistake. The host counts them; three and the plane gets away. */
  onMiss: () => void;
  /** Locked on. */
  onWin: () => void;
}

/** Tune in: hold the needle inside a drifting band until the signal locks. */
export const TUNE: Record<RarityTier, { band: number; speed: number; hold: number }> = {
  common: { band: 0.17, speed: 0.85, hold: 1.8 },
  uncommon: { band: 0.155, speed: 0.95, hold: 1.9 },
  rare: { band: 0.14, speed: 1.05, hold: 2.1 },
  epic: { band: 0.125, speed: 1.15, hold: 2.3 },
  legendary: { band: 0.11, speed: 1.3, hold: 2.5 },
};
/** Seconds to lock before it counts as a miss and starts over. */
export const TUNE_LIMIT_S = 12;

/** Waypoints: tap the numbered points in order before time runs out. */
export const WAYPOINTS: Record<RarityTier, { count: number; seconds: number; drift: number }> = {
  common: { count: 4, seconds: 6, drift: 0 },
  uncommon: { count: 5, seconds: 6.5, drift: 0 },
  rare: { count: 5, seconds: 6, drift: 0.015 },
  epic: { count: 6, seconds: 6.5, drift: 0.025 },
  legendary: { count: 7, seconds: 7.5, drift: 0.035 },
};

export const GAME_INFO: Record<GameKind, { name: string; how: string }> = {
  radar: { name: 'Radar lock', how: 'Tap when the sweep is inside the green zone.' },
  tune: { name: 'Tune in', how: 'Drag the needle (or hold ← →) into the green band and keep it there until the signal locks.' },
  waypoints: { name: 'Waypoints', how: 'Tap the waypoints in order, starting at 1, before the time runs out.' },
  glide: { name: 'Glide slope', how: 'Drag the diamond (or use the arrow keys) to keep it where the two needles cross until the lock fills.' },
  crosswind: { name: 'Crosswind landing', how: 'Steer left and right (drag, arrow keys or tap the sides) to stay on the centre line until touchdown.' },
  flare: { name: 'Flare', how: 'Hold to raise the nose and touch down softly on the markers.' },
  park: { name: 'Park it', how: 'Hold to roll toward the gate, let go to brake, and stop on the line.' },
  taxi: { name: 'Taxi', how: 'Steer along the yellow line to the runway and stay off the grass.' },
  birds: { name: 'Bird strike', how: 'Tap the birds before they reach the engines.' },
  deice: { name: 'De-ice', how: 'Rub the ice off the wings before the clock runs out.' },
  bags: { name: 'Bag drop', how: 'Slide the cart (drag or ← →) to catch the falling bags.' },
  refuel: { name: 'Refuel', how: 'Hold to pump fuel and let go inside the green band.' },
  bridge: { name: 'Jet bridge', how: 'Tap when the bridge lines up with the door, then tap again to stop it in the green.' },
  dodge: { name: 'Dodge', how: 'Drag left and right (or hold ← →) to fly around the balloons and drones until you’re through.' },
  tsa: { name: 'TSA screening', how: 'Watch the X-ray and tap every bag with something red in it before it leaves the belt. Leave the clean ones.' },
  claim: { name: 'Baggage claim', how: 'Tap your bags (the gold ribbon) when they come round in front of you. Leave everyone else’s.' },
};

/** One line on how hard this game is for this rarity. */
export function gameSummary(kind: GameKind, tier: RarityTier): string {
  switch (kind) {
    case 'radar':
      return LOCK_RULES[tier].summary;
    case 'tune':
      return `Hold the signal for ${TUNE[tier].hold} s.`;
    case 'waypoints':
      return `${WAYPOINTS[tier].count} waypoints in ${WAYPOINTS[tier].seconds} s${WAYPOINTS[tier].drift ? ', and they drift' : ''}.`;
    case 'glide':
      return glideSummary(tier);
    case 'crosswind':
      return crosswindSummary(tier);
    case 'flare':
      return flareSummary(tier);
    case 'park':
      return parkSummary(tier);
    case 'taxi':
      return taxiSummary(tier);
    case 'birds':
      return birdsSummary(tier);
    case 'deice':
      return deiceSummary(tier);
    case 'bags':
      return bagsSummary(tier);
    case 'refuel':
      return refuelSummary(tier);
    case 'bridge':
      return bridgeSummary(tier);
    case 'dodge':
      return dodgeSummary(tier);
    case 'tsa':
      return tsaSummary(tier);
    case 'claim':
      return claimSummary(tier);
  }
}

/** The game a plane gets: fixed per airframe, spread evenly over all of them. */
export function gameFor(hex: string): GameKind {
  let h = 0;
  for (const ch of hex) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return GAME_KINDS[h % GAME_KINDS.length]!;
}
