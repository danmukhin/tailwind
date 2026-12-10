import { catchXp, rankFor, type NearbyAircraft, type RarityTier } from '@tw/shared';
import { useMemo, useSyncExternalStore } from 'react';
import { useProfile } from './profile.ts';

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
  airlineName?: string | null;
  registration?: string | null;
  photoUrl?: string | null;
  /** The photographer, for the credit Planespotters asks for (catches before 2026-12-09 lack it). */
  photoCredit?: string | null;
  yearBuilt?: number | null;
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

export const totalXp = (catches: LocalCatch[]) => catches.reduce((sum, c) => sum + c.xp, 0);

/**
 * You as a pilot: one XP number everywhere. It's the XP the server has verified (the same XP that
 * decides your zones and the leaderboard); this browser's own tally is only used when offline.
 */
export function usePilot() {
  const catches = useCatches();
  const verifiedXp = useProfile().data?.verifiedXp;
  const xp = verifiedXp ?? totalXp(catches);
  return { catches, xp, verified: verifiedXp != null, ...rankFor(xp) };
}

const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();

/** Every airframe you've caught today, for marking planes wherever they're shown. */
export function useCaughtToday(): Set<string> {
  const catches = useCatches();
  return useMemo(() => {
    const now = Date.now();
    return new Set(catches.filter((c) => sameDay(c.caughtAt, now)).map((c) => c.hex));
  }, [catches]);
}

export function caughtToday(catches: LocalCatch[], hex: string) {
  const now = Date.now();
  return catches.some((c) => c.hex === hex && sameDay(c.caughtAt, now));
}

/** How many planes of this airline + type you've already caught today. */
export function repeatsToday(catches: LocalCatch[], airlineIcao: string, typeCode: string | null) {
  const now = Date.now();
  return catches.filter((c) => c.airlineIcao === airlineIcao && c.typeCode === typeCode && sameDay(c.caughtAt, now)).length;
}

/** XP this plane is worth to you right now (fair-catch rules applied, before the lock bonus). */
export function xpFor(catches: LocalCatch[], plane: NearbyAircraft) {
  return catchXp(plane, repeatsToday(catches, plane.airlineIcao, plane.typeCode), plane.zoneFactor ?? 1);
}

/** Record a catch with the XP actually earned. */
export function catchPlane(plane: NearbyAircraft, isRemote: boolean, xp: number): LocalCatch | null {
  const current = read();
  if (!plane.catchable || caughtToday(current, plane.hex)) return null;
  const entry: LocalCatch = {
    hex: plane.hex,
    callsign: plane.callsign,
    typeCode: plane.typeCode,
    typeName: plane.typeName,
    airlineIcao: plane.airlineIcao,
    airlineName: plane.airlineName,
    registration: plane.registration,
    photoUrl: plane.photo?.url ?? null,
    photoCredit: plane.photo?.credit ?? null,
    yearBuilt: plane.yearBuilt,
    tier: plane.tier,
    xp,
    isRemote,
    caughtAt: Date.now(),
  };
  write([entry, ...current]);
  return entry;
}
