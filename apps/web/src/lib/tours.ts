import { CATCH_CHANCE, REACH_BY_LEVEL_KM, TIER_XP, ZONE_RADIUS_KM, ZONE_SETTLE_MS, ZONES_BY_LEVEL } from '@tw/shared';

/**
 * The walkthrough for each page: three steps at most (decided 2026-12-07), so it's a few pointers,
 * not a lesson. Each step points at a real element marked `data-tour="…"`; steps whose element isn't
 * on screen are skipped. Numbers come from the game rules.
 */
export type TourId = 'radar' | 'map' | 'profile' | 'progression' | 'settings' | 'leaderboard';

/** The pages that have a tour (no page uses "progression" any more). */
export const TOUR_PAGES: TourId[] = ['radar', 'map', 'profile', 'settings', 'leaderboard'];

/** What each tour is called in Help ("pointers for the radar") and on its card. */
export const TOUR_LABEL: Record<TourId, string> = {
  radar: 'radar',
  map: 'map',
  profile: 'Hangar',
  progression: 'ranks',
  settings: 'settings',
  leaderboard: 'leaderboard',
};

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
    target: 'scope',
    title: 'Every plane around you',
    body: `Live, with colour for rarity. The jade circle is your detection zone (${ZONE_RADIUS_KM} km): only planes inside a zone can be caught. Tap a plane to pick it.`,
  },
  {
    target: 'target',
    title: 'Catch it',
    body: `When your pick is inside a zone, Catch shows up here. Lock on in the radar game and the catch is rolled: ${pct(CATCH_CHANCE.common)} for common down to ${pct(CATCH_CHANCE.legendary)} for legendary.`,
  },
  {
    target: 'header-help',
    title: 'Help is up here',
    body: 'This tour again, practice catches with nothing at stake, and how rarity works.',
  },
];

export const MAP_TOUR: TourStep[] = [
  {
    target: 'map-zones',
    title: 'Place your zones',
    body: `Put your detection zones where planes fly. You start with ${ZONES_BY_LEVEL[0]} and earn up to ${maxZones}; they reach ${REACH_BY_LEVEL_KM[0]} km from home at first, ${maxReach} km later. A new or moved zone starts catching after ${ZONE_SETTLE_MS / 60_000} minutes.`,
  },
  {
    target: 'map-catchable',
    title: 'Catchable now',
    body: 'Planes inside your zones right now, rarest first. On the map they wear a green ring.',
  },
  {
    target: 'map-layers',
    title: 'Why zones are rated',
    body: 'Shows airports, approach paths and measured traffic. Busy spots by runways give less XP and quiet ones more, so living next to an airport isn’t an unfair edge. Try it.',
    interactive: true,
  },
];

export const PROFILE_TOUR: TourStep[] = [
  {
    target: 'profile-level',
    title: 'Your rank',
    body: `Every catch earns XP, ${TIER_XP.common} for common up to ${TIER_XP.legendary} for legendary. XP sets your rank and its shoulder board; open the ladder to see what each rank unlocks.`,
  },
  {
    target: 'profile-figures',
    title: 'Your numbers',
    body: 'Types and airlines found, catches, finished sets and your daily streak. Catch something every day to keep the streak going.',
  },
  {
    target: 'hangar-ribbons',
    title: 'Ribbons',
    body: 'What your catches earned: badges, finished sets, records and more. Tap one to see which types have it.',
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
    body: 'Where your radar and zones are centred. Use your device location, or pick a spot on the map.',
  },
  {
    target: 'settings-alerts',
    title: 'Alerts',
    body: 'Rare plane alerts show while Tailwind is open. Pick the lowest rarity you want to hear about, or turn them off.',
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
