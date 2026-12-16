import { RADAR_SKINS, radarSkinUnlocked, type RadarSkin, type RarityTier } from '@tw/shared';
import { useSyncExternalStore } from 'react';
import { INK, JADE, SCOPE_BG, SCOPE_LINE, SCOPE_TEXT, TIER_HEX, TIER_INK } from './format.ts';
import { usePilot } from './catches.ts';
import { useDarkTheme } from './theme.ts';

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

/** Rarity colours that read on the dark scopes (and the dark theme's own tier inks). */
const DARK_TIERS = { uncommon: '#7CCBBE', rare: '#5BC0CB', epic: '#93B4E3', legendary: '#F0B82D' };

/**
 * Redone 2026-12-16 from the app's own colours (the user: "not pretty, they need to be more in line
 * with the theme"), replacing neon amber, green and blue. Night vision is the app's dark jade
 * (jade-night) with a softer jade sweep; Blueprint is the ink navy with pale periwinkle (cloud-300)
 * lines. Amber redone again the same day (the user: "the amber is still ugly, i think it should be
 * able to work with the theme"): no more cream paper. It's the app's own white card with gold rings
 * and a gold sweep (the legendary gold), and in the dark theme the dark card with gold lines, like an
 * old amber screen. Classic and Amber have a version for each theme; Night vision and Blueprint are
 * dark already and look the same in both. Labels, the sweep and every rarity read at least as clearly
 * as on Classic (checked by contrast).
 */
export const SCOPE_PALETTES: Record<RadarSkin, ScopePalette> = {
  classic: { bg: SCOPE_BG, line: SCOPE_LINE, text: SCOPE_TEXT, accent: JADE, ink: INK, tiers: TIER_HEX, lines: TIER_INK },
  amber: {
    bg: '#FFFFFF',
    line: '#F1DFAE',
    text: '#826819',
    accent: '#B5810A',
    ink: INK,
    tiers: { uncommon: TIER_HEX.uncommon, rare: TIER_HEX.rare, epic: TIER_HEX.epic, legendary: '#D99A06' },
    lines: TIER_INK,
  },
  night: { bg: '#0E2A26', line: '#22473F', text: '#86B8AD', accent: '#45C2A5', ink: '#EAF4F1', tiers: DARK_TIERS },
  blueprint: { bg: INK, line: '#36466F', text: '#A9B7D9', accent: '#C7D1EC', ink: '#F3F6FC', tiers: { ...DARK_TIERS, epic: '#9DB8E8' } },
};

/** The same skins in the dark theme. */
export const SCOPE_PALETTES_DARK: Record<RadarSkin, ScopePalette> = {
  // On the graphite page: Classic is a graphite disc with a faint jade tint. Amber is an old amber
  // screen: a warm near-black disc, honey-gold rings and sweep, warm white planes (redone again
  // 2026-12-16, the user: "amber looks terribly on dark mode"; olive lines on grey looked muddy).
  // Night vision and Blueprint are their own colours either way.
  classic: { bg: '#18201F', line: '#2C3A37', text: '#8FB3AA', accent: '#4FBFA5', ink: '#E6E7EA', tiers: DARK_TIERS },
  amber: { bg: '#17150F', line: '#3E3522', text: '#D8B560', accent: '#F2B630', ink: '#F4EBD6', tiers: { ...DARK_TIERS, legendary: '#FFD064' } },
  night: SCOPE_PALETTES.night,
  blueprint: SCOPE_PALETTES.blueprint,
};

/** A skin's palette for the theme the page is in. */
export const scopePalette = (skin: RadarSkin, dark: boolean) => (dark ? SCOPE_PALETTES_DARK : SCOPE_PALETTES)[skin];

/** The palette for the radar on the Radar page: your skin, in the page's theme. */
export function useScopePalette(): ScopePalette {
  return scopePalette(useRadarSkin(), useDarkTheme());
}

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
