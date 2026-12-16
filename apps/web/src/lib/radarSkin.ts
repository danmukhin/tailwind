import { RADAR_SKINS, radarSkinUnlocked, type RadarSkin, type RarityTier } from '@tw/shared';
import { useSyncExternalStore } from 'react';
import { INK, JADE, SCOPE_BG, SCOPE_LINE, SCOPE_TEXT, TIER_HEX, TIER_INK } from './format.ts';
import { usePilot } from './catches.ts';

/**
 * Radar skins, unlocked by level (levels.ts `RADAR_SKINS`: amber 12, night vision 20, blueprint 26)
 * and picked in Settings. Only the radar on the Radar page changes; the catch games keep theirs.
 * The choice is kept on this device. A skin above your level (a shared device, say) falls back to
 * Classic.
 */
export interface ScopePalette {
  bg: string;
  line: string;
  text: string;
  /** The sweep, your zones and the "catchable" pulse. */
  accent: string;
  /** Common planes, zone labels, the centre and the lock-on rings. */
  ink: string;
  /** Rarer planes (and the countdown's dashed line), tuned so each stands out on this background. */
  tiers: Record<Exclude<RarityTier, 'common'>, string>;
  /** The countdown's dashed line, if it should differ from the plane colours (Classic: the darker tier inks). */
  lines?: Record<RarityTier, string>;
}

/**
 * Redone 2026-12-16 from the app's own colours (the user: "not pretty, they need to be more in line
 * with the theme"), replacing neon amber, green and blue. Each keeps its idea: Amber is cream paper
 * with an amber-gold sweep, the legendary gold's family; Night vision is the app's dark jade
 * (jade-night) with a softer jade sweep; Blueprint is the ink navy with pale periwinkle (cloud-300)
 * lines. Labels, the sweep and every rarity read at least as clearly as on Classic (checked by
 * contrast); on the dark skins the rarity colours are lightened so epic and rare planes don't vanish.
 */
export const SCOPE_PALETTES: Record<RadarSkin, ScopePalette> = {
  classic: { bg: SCOPE_BG, line: SCOPE_LINE, text: SCOPE_TEXT, accent: JADE, ink: INK, tiers: TIER_HEX, lines: TIER_INK },
  amber: {
    bg: '#FBF6E9',
    line: '#EBDDB8',
    text: '#7E6420',
    accent: '#A8761A',
    ink: INK,
    tiers: { uncommon: '#4E9A90', rare: '#2A8C95', epic: '#18506A', legendary: '#D99A06' },
  },
  night: {
    bg: '#0E2A26',
    line: '#22473F',
    text: '#86B8AD',
    accent: '#45C2A5',
    ink: '#EAF4F1',
    tiers: { uncommon: '#7CCBBE', rare: '#5BC0CB', epic: '#93B4E3', legendary: '#F0B82D' },
  },
  blueprint: {
    bg: INK,
    line: '#36466F',
    text: '#A9B7D9',
    accent: '#C7D1EC',
    ink: '#F3F6FC',
    tiers: { uncommon: '#7CCBBE', rare: '#5BC0CB', epic: '#9DB8E8', legendary: '#F0B82D' },
  },
};

/** A plane's colour on this scope: common planes in the scope's ink, rarer ones in its tier colours. */
export const scopeTier = (pal: ScopePalette, tier: RarityTier) => (tier === 'common' ? pal.ink : pal.tiers[tier]);
/** The countdown's dashed line for a plane of this rarity. */
export const scopeLine = (pal: ScopePalette, tier: RarityTier) => pal.lines?.[tier] ?? scopeTier(pal, tier);

export const RADAR_SKIN_NAME = Object.fromEntries(RADAR_SKINS.map(([, s, name]) => [s, name])) as Record<RadarSkin, string>;

const KEY = 'tailwind.radarSkin.v1';
const listeners = new Set<() => void>();

function storedSkin(): RadarSkin {
  try {
    const v = localStorage.getItem(KEY);
    return RADAR_SKINS.some(([, s]) => s === v) ? (v as RadarSkin) : 'classic';
  } catch {
    return 'classic';
  }
}

export function setRadarSkin(skin: RadarSkin) {
  try {
    localStorage.setItem(KEY, skin);
  } catch {
    // Storage blocked: the choice just won't stick.
  }
  listeners.forEach((l) => l());
}

/** The skin you picked, if your level has it. */
export function useRadarSkin(): RadarSkin {
  const { level } = usePilot();
  const skin = useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, storedSkin);
  return radarSkinUnlocked(skin, level) ? skin : 'classic';
}
