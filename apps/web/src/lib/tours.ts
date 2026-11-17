import { CATCH_CHANCE, OVERFLIGHT_RANGE_KM, OVERHEAD_KM, REACH_BY_LEVEL_KM, TIER_XP, ZONE_RADIUS_KM, ZONE_SETTLE_MS, ZONES_BY_LEVEL } from '@tw/shared';

/**
 * The walkthrough for each page. Each step points at a real element marked `data-tour="…"`;
 * steps whose element isn't on screen are skipped. Numbers come from the game rules.
 */
export type TourId = 'sky' | 'report' | 'radar' | 'map' | 'profile' | 'progression' | 'settings' | 'leaderboard';

export interface TourStep {
  /** Matches `data-tour` on the element to highlight. */
  target: string;
  title: string;
  body: string;
  /** Let clicks reach the highlighted element (for harmless toggles). */
  interactive?: boolean;
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
const maxZones = ZONES_BY_LEVEL[ZONES_BY_LEVEL.length - 1];
const maxReach = REACH_BY_LEVEL_KM[REACH_BY_LEVEL_KM.length - 1];

export const RADAR_TOUR: TourStep[] = [
  {
    target: 'home-status',
    title: 'Where you’re spotting from',
    body: 'Tailwind uses your location (rounded to about 1 km) as home. The scope, the map and your zones are all centered on it.',
  },
  {
    target: 'events',
    title: 'Right now',
    body: 'When something makes catches worth more (rush hour, or a legendary bounty heading into your zones), it shows up here. Boosts are in the Hangar.',
  },
  {
    target: 'scope',
    title: 'Your radar scope',
    body: 'Every airliner around you, live. Color shows rarity. The coral circles are your detection zones. Tap any plane to make it your target.',
  },
  {
    target: 'zone-status',
    title: 'Detection zones',
    body: `A zone is a ${ZONE_RADIUS_KM} km circle. Only planes flying inside one of your active zones can be caught. You start with ${ZONES_BY_LEVEL[0]}; levels give you up to ${maxZones}.`,
  },
  {
    target: 'target',
    title: 'Catch it',
    body: `When your target is inside one of your zones, a Catch button shows up here. Press it, lock on in the radar game, then the catch is rolled: ${pct(CATCH_CHANCE.common)} for common down to ${pct(CATCH_CHANCE.legendary)} for legendary.`,
  },
  {
    target: 'incoming',
    title: 'Incoming rare planes',
    body: 'Rare planes about to fly into your zones, with a countdown. Get ready before they arrive.',
  },
  {
    target: 'header-profile',
    title: 'Your level',
    body: 'The ring fills as you earn XP. Open it for your hangar: stats, badges, collection and settings.',
  },
  {
    target: 'header-alerts',
    title: 'Rare plane alerts',
    body: 'Get a heads-up when a rare plane is headed into your zones. Pick the rarity or turn alerts off here.',
  },
  {
    target: 'header-help',
    title: 'Need a refresher?',
    body: 'Every page has its own short tour. Replay it any time from here.',
  },
];

export const SKY_TOUR: TourStep[] = [
  {
    target: 'sky-now',
    title: 'What’s over your home',
    body: `The plane passing over your home right now, how high it is and which way to look. Tailwind counts every airliner within ${OVERFLIGHT_RANGE_KM} km of your home area (about 1 km across, never your exact address).`,
  },
  {
    target: 'sky-today',
    title: 'Today so far',
    body: `How many planes have passed today, how many came overhead (within ${OVERHEAD_KM} km) and the lowest one. Every pass is kept, so you build up a record of your sky.`,
  },
  {
    target: 'sky-report',
    title: 'Your sky report',
    body: 'Days, weeks and months: when it’s busiest, night flights, the lowest planes. Print it or save it as a PDF to share with your airport or local officials.',
  },
  {
    target: 'sky-display',
    title: 'Display mode',
    body: 'Turn a spare tablet, phone or TV into a screen that shows what’s overhead. It keeps the screen on and dims at night.',
  },
  {
    target: 'nav-play',
    title: 'Want a game?',
    body: 'Play has the plane-catching game: the radar, your hangar, the leaderboard and practice minigames. It’s optional.',
  },
  {
    target: 'nav-play-mobile',
    title: 'Want a game?',
    body: 'Play has the plane-catching game: the radar, your hangar, the leaderboard and practice minigames. It’s optional.',
  },
  {
    target: 'header-help',
    title: 'Need a refresher?',
    body: 'Every page has its own short tour. Replay it any time from here.',
  },
];

export const REPORT_TOUR: TourStep[] = [
  {
    target: 'report-period',
    title: 'Pick a period',
    body: 'A day, a week or the last 30 days. The arrows step back to earlier periods.',
  },
  {
    target: 'report-hours',
    title: 'When planes pass',
    body: `Passes by hour of day: dark is overhead (within ${OVERHEAD_KM} km), light is nearby. Night hours are shaded. Hover a bar for its numbers, or switch to a table.`,
  },
  {
    target: 'report-print',
    title: 'Keep a record',
    body: 'Print the report or save it as a PDF. The printout explains how everything is counted, so it stands on its own.',
  },
];

export const MAP_TOUR: TourStep[] = [
  {
    target: 'map-legend',
    title: 'The live sky',
    body: 'Every airliner in your coverage area, updated every few seconds. Color shows rarity, and a coral ring means you can catch it right now.',
  },
  {
    target: 'map-zones',
    title: 'Place and move your zones',
    body: `Open this to place, move or remove your detection zones. A new or moved zone starts catching after ${ZONE_SETTLE_MS / 60_000} minutes.`,
  },
  {
    target: 'map-catchable',
    title: 'Catchable now',
    body: 'Planes inside your active zones right now, rarest first. Tap to see the list and pick one.',
  },
  {
    target: 'map-next',
    title: 'Your next unlock',
    body: `How much XP until your next zone or a longer reach. Zones can go up to ${REACH_BY_LEVEL_KM[0]} km from home at first, ${maxReach} km at the top level.`,
  },
  {
    target: 'map-location',
    title: 'Back to you',
    body: 'Recenters the map on your home.',
  },
  {
    target: 'map-layers',
    title: 'Why zones are rated',
    body: 'Shows airports, approach corridors and measured traffic. Busy spots near runways give less XP, quiet ones more, so living by an airport isn’t an unfair edge. Try it.',
    interactive: true,
  },
];

export const PROFILE_TOUR: TourStep[] = [
  {
    target: 'profile-level',
    title: 'Level and XP',
    body: `Every catch earns XP: ${TIER_XP.common} for common up to ${TIER_XP.legendary} for legendary. Your total XP sets your level and rank.`,
  },
  {
    target: 'profile-next',
    title: 'What’s next',
    body: 'Exactly how much XP you need and what the next level gives you.',
  },
  {
    target: 'profile-tabs',
    title: 'Everything about you',
    body: 'Levels and unlocks, boosts (use them here), badges, your collection, stats and settings, each in its own tab.',
  },
  {
    target: 'profile-figures',
    title: 'Your numbers',
    body: 'Planes caught, lock success and your daily streak. Catch something every day to keep the streak going.',
  },
];

export const PROGRESSION_TOUR: TourStep[] = [
  {
    target: 'ladder-current',
    title: 'You are here',
    body: 'Your level, and what it already gives you: how many zones you have and how far from home they can go.',
  },
  {
    target: 'ladder-next',
    title: 'Next level',
    body: 'What you unlock next and the exact XP still needed. Rarer catches get you there faster.',
  },
  {
    target: 'manage-zones',
    title: 'Use your unlocks',
    body: 'New zones and longer reach show up on the map. Place them here.',
  },
];

export const SETTINGS_TOUR: TourStep[] = [
  {
    target: 'settings-name',
    title: 'Your pilot name',
    body: 'This is what other pilots see on the leaderboard.',
  },
  {
    target: 'settings-home',
    title: 'Home location',
    body: 'Where your scope and zones are centered. Use your device location, or pick a spot on the map.',
  },
  {
    target: 'settings-alerts',
    title: 'Notifications',
    body: 'Rare plane alerts appear while Tailwind is open. Choose the lowest rarity you want to hear about, or turn them off.',
  },
  {
    target: 'settings-tutorials',
    title: 'Tutorials',
    body: 'Want the walkthroughs again? Show them all from here.',
  },
];

export const LEADERBOARD_TOUR: TourStep[] = [
  {
    target: 'board-period',
    title: 'This week or all time',
    body: 'The weekly board resets as days roll off, so new pilots can climb it too.',
  },
  {
    target: 'board-list',
    title: 'Verified XP only',
    body: `Only catches the server checked count: the plane was live, airborne and inside one of your active zones. A plane that gets away doesn’t cost you XP.`,
  },
  {
    target: 'board-you',
    title: 'How you appear',
    body: 'Your name and photo on the board. Change them in Settings.',
  },
];
