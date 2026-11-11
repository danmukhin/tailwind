import type { NearbyAircraft, RarityTier } from '@tw/shared';
import { useSyncExternalStore } from 'react';

/**
 * DRAFT: catches are stored in this browser only (localStorage).
 * Week 3 replaces this with POST /api/catches so the server validates and stores them.
 */
export interface LocalCatch {
  hex: string;
  callsign: string;
  typeCode: string | null;
  typeName: string;
  airlineIcao: string;
  tier: RarityTier;
  xp: number;
  isRemote: boolean;
  caughtAt: number;
}

const KEY = 'tailwind.catches.v1';
const listeners = new Set<() => void>();
let cache: LocalCatch[] | null = null;

function read(): LocalCatch[] {
  if (cache) return cache;
  try {
    cache = JSON.parse(localStorage.getItem(KEY) ?? '[]') as LocalCatch[];
  } catch {
    cache = [];
  }
  return cache;
}

function write(next: LocalCatch[]) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked — keep the in-memory copy.
  }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useCatches() {
  return useSyncExternalStore(subscribe, read, read);
}

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

export function caughtToday(catches: LocalCatch[], hex: string) {
  const now = Date.now();
  return catches.some((c) => c.hex === hex && sameDay(c.caughtAt, now));
}

/** Record a catch. `xp` overrides the plane's base XP (e.g. the radar lock clean bonus). */
export function catchPlane(plane: NearbyAircraft, isRemote: boolean, xp = plane.xp): LocalCatch | null {
  const current = read();
  if (!plane.catchable || caughtToday(current, plane.hex)) return null;
  const entry: LocalCatch = {
    hex: plane.hex,
    callsign: plane.callsign,
    typeCode: plane.typeCode,
    typeName: plane.typeName,
    airlineIcao: plane.airlineIcao,
    tier: plane.tier,
    xp,
    isRemote,
    caughtAt: Date.now(),
  };
  write([entry, ...current]);
  return entry;
}
