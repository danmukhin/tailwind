import type { RarityTier } from '@tw/shared';
import { lockRules } from '../lib/radarLock.ts';
import { wobbleRules } from '../lib/gamePace.ts';
import { crosswindSummary } from './CrosswindGame.tsx';
import { glideSummary } from './GlideGame.tsx';
import { flareSummary } from './FlareGame.tsx';
import { taxiSummary } from './TaxiGame.tsx';
import { birdsSummary } from './BirdsGame.tsx';
import { deiceSummary } from './DeiceGame.tsx';
import { bagsSummary } from './BagsGame.tsx';
import { bridgeSummary } from './BridgeGame.tsx';
import { dodgeSummary } from './DodgeGame.tsx';
import { tsaSummary } from './TsaGame.tsx';
import { claimSummary } from './ClaimGame.tsx';
import { binsSummary } from './BinsGame.tsx';
import { dashSummary } from './GateDashGame.tsx';
import { stackSummary } from './StackGame.tsx';
import { stampSummary } from './StampGame.tsx';
import { loopSummary } from './LoopGame.tsx';
import { cateringSummary } from './CateringGame.tsx';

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
  | 'taxi'
  | 'birds'
  | 'deice'
  | 'bags'
  | 'bridge'
  | 'dodge'
  | 'tsa'
  | 'claim'
  | 'bins'
  | 'dash'
  | 'stack'
  | 'stamp'
  | 'loop'
  | 'catering';
export const GAME_KINDS: readonly GameKind[] = [
  'radar',
  'tune',
  'waypoints',
  'glide',
  'crosswind',
  'flare',
  'taxi',
  'birds',
  'deice',
  'bags',
  'bridge',
  'dodge',
  'tsa',
  'claim',
  'bins',
  'dash',
  'stack',
  'stamp',
  'loop',
  'catering',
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
  /** Record perk "Wobble": a friend made this game harder (its rules come from WOBBLE below). */
  wobbled?: boolean;
  /** A mistake. The host counts them; three and the plane gets away. */
  onMiss: () => void;
  /** Locked on. */
  onWin: () => void;
}

/** Tune in: hold the needle inside a drifting band until the signal locks. */
export const TUNE: Record<RarityTier, { band: number; speed: number; hold: number }> = {
  common: { band: 0.15, speed: 0.95, hold: 2 },
  uncommon: { band: 0.138, speed: 1.05, hold: 2.1 },
  rare: { band: 0.125, speed: 1.17, hold: 2.3 },
  epic: { band: 0.112, speed: 1.28, hold: 2.5 },
  legendary: { band: 0.1, speed: 1.42, hold: 2.7 },
};
/** Tune in, wobbled: the band is a fifth narrower again. */
export const tuneRules = (tier: RarityTier, wobbled?: boolean) => wobbleRules(TUNE, tier, wobbled, (r) => ({ band: r.band * 0.8 }));
/** Seconds to lock before it counts as a miss and starts over. */
export const TUNE_LIMIT_S = 12;

/**
 * Waypoints (reworked 2026-12-13, the user: "waypoints is too easy give it something else"): one
 * waypoint at a time, each with a ring closing in on it; tap it before the ring closes. count:
 * waypoints to fly, ring: seconds the ring takes to close, move: how fast the waypoints slide (chart
 * widths a second; 0 = still), storms: storm cells you mustn't tap.
 */
export const WAYPOINTS: Record<RarityTier, { count: number; ring: number; move: number; storms: number }> = {
  common: { count: 7, ring: 1.3, move: 0, storms: 0 },
  uncommon: { count: 8, ring: 1.15, move: 0, storms: 1 },
  rare: { count: 9, ring: 1.1, move: 0.1, storms: 2 },
  // Eased 2026-12-14 (the user: "legendary is impossible"; it was 11 at 0.85 s moving 0.2, epic 10
  // at 0.95 s moving 0.15).
  epic: { count: 9, ring: 1.05, move: 0.12, storms: 2 },
  legendary: { count: 10, ring: 1.0, move: 0.15, storms: 3 },
};
/** Waypoints, wobbled: one more storm on the chart. */
export const waypointsRules = (tier: RarityTier, wobbled?: boolean) => wobbleRules(WAYPOINTS, tier, wobbled, (r) => ({ storms: r.storms + 1 }));

/**
 * Record perk "Wobble", per game (2026-12-16, the user: "the wobble needs to be adjusted for each
 * game please. but it needs to make it significantly harder"). A wobbled game plays two rarities
 * harder (a wobbled legendary goes one step past legendary; wobbleRules in lib/gamePace.ts), then
 * adds its own twist, and runs `pace` times faster. The twist is said in the wobble banner, after
 * "two rarities harder, with". It used to be the same 1.5x speed-up everywhere, which did little to
 * some games and nothing like enough to others.
 */
export const WOBBLE: Record<GameKind, { pace: number; twist: string }> = {
  radar: { pace: 1, twist: 'one more lock' },
  tune: { pace: 1.1, twist: 'a narrower band' },
  waypoints: { pace: 1, twist: 'an extra storm' },
  glide: { pace: 1.1, twist: 'stronger gusts' },
  crosswind: { pace: 1.1, twist: 'the wind changing more often' },
  flare: { pace: 1.1, twist: 'a shorter touchdown zone' },
  taxi: { pace: 1.1, twist: 'an extra corner' },
  birds: { pace: 1.1, twist: 'more birds at once and the hawk always out' },
  deice: { pace: 1.05, twist: 'a second less on the clock' },
  bags: { pace: 1.1, twist: 'more fragile bags' },
  bridge: { pace: 1.1, twist: 'a smaller door' },
  dodge: { pace: 1.1, twist: 'more pairs to thread' },
  tsa: { pace: 1.1, twist: 'a narrower X-ray and one more bag to stop' },
  claim: { pace: 1.1, twist: 'two more lookalikes' },
  bins: { pace: 1.1, twist: 'one more bin open at once' },
  dash: { pace: 1.05, twist: 'a second less to make the gate' },
  stack: { pace: 1.1, twist: 'two more cans' },
  stamp: { pace: 1.1, twist: 'two more passports' },
  loop: { pace: 1, twist: 'a second less' },
  catering: { pace: 1.1, twist: 'one more lift' },
};

/**
 * What each game is called, how to play it in one plain sentence (shown the first time you meet the
 * game, and on Practice), and a two-to-four-word cue for every time after that.
 */
export const GAME_INFO: Record<GameKind, { name: string; how: string; cue: string }> = {
  radar: { name: 'Radar lock', how: 'Tap when the sweep is in the green zone.', cue: 'Tap in the green' },
  tune: { name: 'Tune in', how: 'Drag the needle into the green band and hold it there.', cue: 'Hold it in the green' },
  waypoints: { name: 'Waypoints', how: 'Tap each waypoint before its ring closes. Never tap a storm.', cue: 'Beat the rings' },
  glide: { name: 'Glide slope', how: 'Keep the diamond where the two lines cross.', cue: 'Stay on the cross' },
  crosswind: { name: 'Crosswind landing', how: 'Steer left and right to stay on the center line.', cue: 'Stay on the line' },
  flare: { name: 'Flare', how: 'Hold to lift the nose, then land softly on the markers.', cue: 'Hold, then land soft' },
  taxi: { name: 'Taxi', how: 'Steer along the yellow line. Stay off the grass.', cue: 'Follow the yellow line' },
  birds: { name: 'Bird strike', how: 'Tap the birds before they reach the engines. Leave the airport hawk alone.', cue: 'Tap the birds, not the hawk' },
  deice: { name: 'De-ice', how: 'Rub the ice off the wings.', cue: 'Rub off the ice' },
  bags: { name: 'Bag drop', how: 'Slide the cart to catch the falling bags.', cue: 'Catch the bags' },
  bridge: { name: 'Jet bridge', how: 'Tap when the bridge meets the door, then tap again in the green.', cue: 'Tap, then tap in the green' },
  dodge: { name: 'Dodge', how: 'Drag left and right to dodge the balloons and drones.', cue: 'Dodge the traffic' },
  tsa: { name: 'TSA screening', how: 'Tap every bag with a bottle, scissors or a knife inside. Leave the clean ones.', cue: 'Stop the banned bags' },
  claim: { name: 'Baggage claim', how: 'Tap your bags (gold ribbon) as they pass. Leave the rest.', cue: 'Tap the gold bags' },
  // The canvas games (2026-12-14, from the user's picks of the sketched ideas).
  bins: { name: 'Overhead bins', how: 'Tap open bins to slam them shut before the bag falls out. Leave the hands alone.', cue: 'Slam the bins' },
  dash: { name: 'Gate dash', how: 'Tap to jump over the bags and strollers. Make the gate before it closes.', cue: 'Tap to jump' },
  stack: { name: 'Stack the cans', how: 'Tap to drop each cargo can right on top of the stack.', cue: 'Drop it on the stack' },
  stamp: { name: 'Stamp it', how: 'Tap to stamp the empty box on each passport. Not the photo.', cue: 'Stamp the empty box' },
  loop: { name: 'Loop the loop', how: 'Put your finger on the plane and drag it along the green course.', cue: 'Fly the course' },
  catering: { name: 'Catering lift', how: "Hold to raise the box. Let go when it's level with the door (the door turns green).", cue: 'Level with the door' },
};

/** One line on how hard this game is for this rarity. */
export function gameSummary(kind: GameKind, tier: RarityTier, wobbled?: boolean): string {
  const w = wobbled;
  switch (kind) {
    case 'radar':
      return lockRules(tier, w).summary;
    case 'tune':
      return `Hold the signal for ${tuneRules(tier, w).hold} s.`;
    case 'waypoints': {
      const p = waypointsRules(tier, w);
      return `${p.count} waypoints, ${p.ring} s each${p.move ? ', and they move' : ''}.${p.storms ? ` ${p.storms === 1 ? 'A storm' : `${p.storms} storms`} to avoid.` : ''}`;
    }
    case 'glide':
      return glideSummary(tier, w);
    case 'crosswind':
      return crosswindSummary(tier, w);
    case 'flare':
      return flareSummary(tier, w);
    case 'taxi':
      return taxiSummary(tier, w);
    case 'birds':
      return birdsSummary(tier, w);
    case 'deice':
      return deiceSummary(tier, w);
    case 'bags':
      return bagsSummary(tier, w);
    case 'bridge':
      return bridgeSummary(tier, w);
    case 'dodge':
      return dodgeSummary(tier, w);
    case 'tsa':
      return tsaSummary(tier, w);
    case 'claim':
      return claimSummary(tier, w);
    case 'bins':
      return binsSummary(tier, w);
    case 'dash':
      return dashSummary(tier, w);
    case 'stack':
      return stackSummary(tier, w);
    case 'stamp':
      return stampSummary(tier, w);
    case 'loop':
      return loopSummary(tier, w);
    case 'catering':
      return cateringSummary(tier, w);
  }
}

/** The game a plane gets: fixed per airframe, spread evenly over all of them. */
export function gameFor(hex: string): GameKind {
  let h = 0;
  for (const ch of hex) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return GAME_KINDS[h % GAME_KINDS.length]!;
}
