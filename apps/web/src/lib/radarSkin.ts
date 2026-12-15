import { RADAR_SKINS, radarSkinUnlocked, type RadarSkin } from '@tw/shared';
import { useSyncExternalStore } from 'react';
import { INK, JADE, SCOPE_BG, SCOPE_LINE, SCOPE_TEXT } from './format.ts';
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
}

export const SCOPE_PALETTES: Record<RadarSkin, ScopePalette> = {
  classic: { bg: SCOPE_BG, line: SCOPE_LINE, text: SCOPE_TEXT, accent: JADE, ink: INK },
  amber: { bg: '#1C1408', line: '#4A3714', text: '#E9B44C', accent: '#FFB21E', ink: '#FFD98A' },
  night: { bg: '#07160D', line: '#18432A', text: '#6FDC8C', accent: '#3DFF7A', ink: '#C4FFD3' },
  blueprint: { bg: '#103D73', line: '#3E6FA8', text: '#CFE2FF', accent: '#FFFFFF', ink: '#FFFFFF' },
};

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
