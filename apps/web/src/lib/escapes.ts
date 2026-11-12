import type { NearbyAircraft } from '@tw/shared';
import { useEffect, useSyncExternalStore } from 'react';

/**
 * Planes that got away (3 misses in the radar lock). A plane that escaped can't be tried
 * again until it leaves your catch zone and comes back in. Stored per browser.
 */
const KEY = 'tailwind.escaped.v1';
/** Forget an escape after this long even if we never saw the plane leave. */
const MAX_AGE_MS = 3 * 3600 * 1000;
const listeners = new Set<() => void>();
let cache: Record<string, number> | null = null;

function read(): Record<string, number> {
  if (cache) return cache;
  try {
    cache = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, number>;
  } catch {
    cache = {};
  }
  return cache;
}

function write(next: Record<string, number>) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage blocked: keep in memory.
  }
  listeners.forEach((l) => l());
}

export function markEscaped(hex: string) {
  write({ ...read(), [hex]: Date.now() });
  try {
    localStorage.setItem(COUNT_KEY, String(escapeCount() + 1));
  } catch {
    // Storage blocked: the count just won't persist.
  }
}

/** How many planes have got away in total (for the success rate on your profile). */
const COUNT_KEY = 'tailwind.escapeCount.v1';
export function escapeCount() {
  try {
    return Number(localStorage.getItem(COUNT_KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
}

export function useEscapes() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    read,
    read,
  );
}

/** Clear escapes for planes that have left your zones (or are too old). */
export function useReleaseEscapes(planes: NearbyAircraft[]) {
  useEffect(() => {
    const current = read();
    const hexes = Object.keys(current);
    if (hexes.length === 0) return;
    const byHex = new Map(planes.map((p) => [p.hex, p]));
    const now = Date.now();
    let changed = false;
    const next = { ...current };
    for (const hex of hexes) {
      const p = byHex.get(hex);
      const left = p && !p.catchable;
      if (left || now - current[hex]! > MAX_AGE_MS) {
        delete next[hex];
        changed = true;
      }
    }
    if (changed) write(next);
  }, [planes]);
}
