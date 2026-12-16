import { useSyncExternalStore } from 'react';

/**
 * Light or dark theme (2026-12-16, the user: "add a dark mode for the website"). Settings picks
 * Light, Dark or Device (follow the phone or computer). The choice is kept on this device; with none
 * picked it's Light (the user, same day: "make default setting to light mode please"). The theme
 * is the `dark` class on <html>, which swaps the colour variables in index.css; index.html applies it
 * before the page draws, so a dark page never flashes white.
 */
export type ThemeChoice = 'system' | 'light' | 'dark';

const KEY = 'tailwind.theme.v1';
const listeners = new Set<() => void>();
const media = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null;

function storedChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'system' || v === 'dark' ? v : 'light';
  } catch {
    return 'light';
  }
}

const isDark = (choice: ThemeChoice) => choice === 'dark' || (choice === 'system' && !!media?.matches);

function apply() {
  const dark = isDark(storedChoice());
  document.documentElement.classList.toggle('dark', dark);
  // The browser's own bar (phones) matches the page.
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#121315' : '#F3F6FC');
  listeners.forEach((l) => l());
}

media?.addEventListener('change', apply);

export function setTheme(choice: ThemeChoice) {
  try {
    if (choice === 'light') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch {
    // Storage blocked: the choice lasts until the page reloads.
  }
  apply();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The theme you picked in Settings. */
export const useThemeChoice = () => useSyncExternalStore(subscribe, storedChoice);

/** Whether the page is dark right now (picked, or the device is dark and you left it on Device). */
export const useDarkTheme = () => useSyncExternalStore(subscribe, () => document.documentElement.classList.contains('dark'));
