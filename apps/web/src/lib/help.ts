import {
  AREA_RADIUS_KM,
  BOOST_MINUTES,
  BOUNTY_XP,
  FEATURED_SET_XP,
  LURE_CHANCE_BONUS,
  MAX_BONUS_XP,
  MASTERY,
  RUSH_HOUR_XP,
  STREAK_BOOST_EVERY,
  TAILWIND_XP,
  CATCH_CHANCE,
  CLEAN_LOCK_CHANCE_BONUS,
  LOW_ALTITUDE_FT,
  MAX_LOCK_BONUS,
  MAX_CATCH_ATTEMPTS,
  MAX_ZONE_OVERLAP,
  REACH_BY_LEVEL_KM,
  TIER_XP,
  ZONE_RADIUS_KM,
  ZONE_SETTLE_MS,
  ZONES_BY_LEVEL,
} from '@tw/shared';

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** Short explanations for the info tips. Numbers come straight from the game rules. */
export const HELP = {
  zone: {
    title: 'Detection zones',
    text: `A zone is a ${ZONE_RADIUS_KM} km circle on the map. Any plane flying inside one of your active zones can be caught. Your level decides how many zones you have (${ZONES_BY_LEVEL[0]} at level 1, up to ${ZONES_BY_LEVEL[ZONES_BY_LEVEL.length - 1]}) and how far from home they can go (${REACH_BY_LEVEL_KM[0]} km at level 1, up to ${REACH_BY_LEVEL_KM[REACH_BY_LEVEL_KM.length - 1]} km).`,
  },
  settle: {
    title: 'Why new zones wait',
    text: `A zone you place or move starts catching after ${ZONE_SETTLE_MS / 60_000} minutes, so zones can't be dragged onto a plane as it flies past. Its state shows Pending until then.`,
  },
  overlap: {
    title: 'Overlapping zones',
    text: `Overlap doesn't add planes: each plane counts once. A zone pays less XP for the share it overlaps your other zones, and more than ${pct(MAX_ZONE_OVERLAP)} overlap isn't allowed.`,
  },
  fairness: {
    title: 'Fairness rating',
    text: 'Each zone gets an XP multiplier from where it is, so living next to an airport isn’t an unfair advantage. Zone centers can’t sit right on major runways (verified airport data). Approach and departure corridors (estimated) lower XP for planes below 10,000 ft. Busy areas pay less and quiet ones up to 25% more (traffic measured by Tailwind).',
  },
  catch: {
    title: 'Catching a plane',
    text: `A plane can be caught when it's airborne and inside one of your active zones. Lock on in the radar game, then the catch is rolled: ${pct(CATCH_CHANCE.common)} for common up to ${pct(CATCH_CHANCE.legendary)} for legendary, plus ${Math.round(CLEAN_LOCK_CHANCE_BONUS * 100)} points with no misses. After ${MAX_CATCH_ATTEMPTS} breakouts it gets away until it leaves your zones and returns.`,
  },
  xp: {
    title: 'XP and levels',
    text: `Each catch earns XP by rarity: ${TIER_XP.common} common, ${TIER_XP.uncommon} uncommon, ${TIER_XP.rare} rare, ${TIER_XP.epic} epic, ${TIER_XP.legendary} legendary. It's halved below ${LOW_ALTITUDE_FT.toLocaleString()} ft (takeoff and landing), reduced for repeats of the same airline and type that day and by your zone's fairness rating, and up to ${MAX_LOCK_BONUS}× for a lock with no misses. Your level comes from total XP, and levels unlock more zones and reach.`,
  },
  coverage: {
    title: 'Live coverage',
    text: `Tailwind tracks live airliners within ${AREA_RADIUS_KM} km of where you are (the dashed circle). Zones have to fit inside it. If you move somewhere new, zones left outside stop catching until you move them.`,
  },
  alerts: {
    title: 'Rare plane alerts',
    text: 'When a plane at or above the rarity you pick is about to fly into one of your zones, you get a notice here with a countdown. Alerts only appear while Tailwind is open.',
  },
  events: {
    title: 'Events',
    text: `Rush hour: one hour a day when every catch is worth ×${RUSH_HOUR_XP} XP. Set of the week: planes from that collection set are worth ×${FEATURED_SET_XP}. Bounties: legendary planes are worth ×${BOUNTY_XP} while they're in your area. Bonuses stack, up to ×${MAX_BONUS_XP}.`,
  },
  boosts: {
    title: 'Boosts',
    text: `Earn boosts by completing collection sets, reaching gold mastery on a type (${MASTERY.at(-1)!.at} caught), and every ${STREAK_BOOST_EVERY} days in a row with a catch. Lure: +${Math.round(LURE_CHANCE_BONUS * 100)} points catch chance. Tailwind: ×${TAILWIND_XP} XP. Both run ${BOOST_MINUTES} minutes. Quick settle: your new or moved zones start catching right away.`,
  },
  sets: {
    title: 'Collection sets',
    text: `Catch the planes in a set to complete it, for bonus XP and a boost. Mastery: catch the same type ${MASTERY.map((x) => x.at).join(', ')} times for bronze, silver and gold.`,
  },
} as const;

export type HelpTopic = keyof typeof HELP;
