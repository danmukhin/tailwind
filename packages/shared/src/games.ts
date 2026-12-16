/**
 * The catch minigames, by name, and which one a plane gets. Shared so the server can tell which game
 * a past catch was (the Hangar's Logbook counts catches from before games were tracked); the games
 * themselves are in apps/web/src/games. Each plane gets one, picked from its hex, so it's the same
 * game every time you see that plane. All of them end the same way: win and the plane is caught, or
 * three misses and it gets away. There's no dice roll after the game, so the game is the whole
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
/** In this order for good: gameFor() picks by position, so reordering would change every plane's game. */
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

/** The game a plane gets: fixed per airframe, spread evenly over all of them. */
export function gameFor(hex: string): GameKind {
  let h = 0;
  for (const ch of hex) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return GAME_KINDS[h % GAME_KINDS.length]!;
}
