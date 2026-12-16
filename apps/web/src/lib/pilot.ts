import type { AttemptBody, CatchRequest, CatchResponse } from '@tw/shared';
import { useSyncExternalStore } from 'react';

/**
 * DRAFT identity: a random pilot id kept in this browser, plus a display name.
 * Week 3 replaces it with real accounts; the server already validates every catch.
 */
const ID_KEY = 'tailwind.pilotId';
const NAME_KEY = 'tailwind.pilotName';
const listeners = new Set<() => void>();

function safeGet(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function safeSet(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage blocked: the id lives for this page load only.
  }
}

let memoryId: string | null = null;
export function pilotId(): string {
  const stored = safeGet(ID_KEY) ?? memoryId;
  if (stored) return stored;
  memoryId = crypto.randomUUID();
  safeSet(ID_KEY, memoryId);
  return memoryId;
}

const defaultName = () => `Pilot ${pilotId().slice(0, 4).toUpperCase()}`;
const readName = () => safeGet(NAME_KEY) ?? defaultName();

export function usePilotName() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    readName,
    readName,
  );
}

async function postJson<T>(path: string, body: unknown): Promise<{ status: number; data: T }> {
  const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, data: (await res.json().catch(() => ({}))) as T };
}

/** The Hangar's Logbook: one real catch game, won or lost. Fire and forget (it survives the dialog closing). */
export function recordAttempt(a: AttemptBody): void {
  void fetch('/api/attempts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pilotId: pilotId(), ...a }), keepalive: true }).catch(() => {});
}

/** Register (or rename) this pilot on the server. Returns an error message, or null on success. */
export async function savePilotName(name: string): Promise<string | null> {
  // The time zone lets the server end "today" at this player's own midnight.
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { status, data } = await postJson<{ error?: string }>('/api/pilots', { id: pilotId(), displayName: name, timeZone });
  if (status !== 200) return data.error ?? 'Could not save that name.';
  safeSet(NAME_KEY, name.trim());
  listeners.forEach((l) => l());
  return null;
}

/** Make sure the server knows this pilot before the first catch. */
let registered: Promise<string | null> | null = null;
export const ensureRegistered = () => (registered ??= savePilotName(readName()));

/**
 * What this browser remembers about whoever plays on it. Linking to another pilot clears these so
 * nothing of the old player shows up (their catches, home, alerts, last level) before the new
 * pilot's own come down from the server. Sound, tutorials and games seen belong to the device.
 */
const PILOT_KEYS = [
  'tailwind.catches.v1',
  'tailwind.lastLevel.v1',
  'tailwind.home.v1',
  'tailwind.escaped.v1',
  'tailwind.escapeCount.v1',
  'tailwind.alertsSeen.v1',
  'tailwind.avatarSource.v1',
];

/** Play as another pilot on this device (after a code from "Play on another device"). Reload afterwards. */
export function becomePilot(id: string, name: string | null) {
  for (const k of PILOT_KEYS) {
    try {
      localStorage.removeItem(k);
    } catch {
      /* storage blocked */
    }
  }
  memoryId = id;
  safeSet(ID_KEY, id);
  if (name) safeSet(NAME_KEY, name);
  else {
    try {
      localStorage.removeItem(NAME_KEY);
    } catch {
      /* storage blocked */
    }
  }
}

/** Send a catch to the server for the leaderboard. */
export async function submitCatch(req: Omit<CatchRequest, 'pilotId'>): Promise<CatchResponse & { unreachable?: boolean }> {
  try {
    await ensureRegistered();
    const { data } = await postJson<CatchResponse>('/api/catches', { ...req, pilotId: pilotId() });
    return data.ok ? data : { ...data, ok: false, error: data.error ?? 'Not counted on the leaderboard.' };
  } catch {
    return { ok: false, unreachable: true, error: 'Server unreachable; saved in your hangar only.' };
  }
}

/**
 * Record perks: a catch game is starting, so a wobble someone sent you is used on it now. Returns
 * who sent it (for the game's twist), or null. Never throws.
 */
export async function startWobble(): Promise<string | null> {
  try {
    const { data } = await postJson<{ by?: string | null }>('/api/perks/wobble/start', { pilotId: pilotId() });
    return data.by ?? null;
  } catch {
    return null;
  }
}

/**
 * Record perks: a catch game is starting, so a pressure someone sent you is used on it now (one miss
 * and the plane gets away). Returns who sent it, or null. Never throws.
 */
export async function startPressure(): Promise<string | null> {
  try {
    const { data } = await postJson<{ by?: string | null }>('/api/perks/pressure/start', { pilotId: pilotId() });
    return data.by ?? null;
  } catch {
    return null;
  }
}

/** Record perks: the wobbled game just ended without a catch, so the pilot pays the wobbler. Never throws. */
export async function loseWobble(): Promise<void> {
  try {
    await postJson('/api/perks/wobble/lost', { pilotId: pilotId() });
  } catch {
    // Offline: the server settles it as lost after a while anyway.
  }
}

/**
 * Record perks: wobble a friend's next catch game, or call them out. Returns an error message, or
 * null when it's sent.
 */
export async function sendPerk(perk: 'wobble' | 'callout' | 'snipe' | 'ground' | 'pressure', friendKey: string, airline?: string): Promise<string | null> {
  try {
    const { status, data } = await postJson<{ error?: string }>(`/api/perks/${perk}`, { pilotId: pilotId(), friendKey, ...(airline ? { airline } : {}) });
    return status === 200 ? null : (data.error ?? 'That didn’t work. Try again.');
  } catch {
    return 'Server unreachable. Try again.';
  }
}

/**
 * Swap one of today's challenges for another (level 18+, once a day). Returns an error message, or
 * null when it's done (with the XP if the new one was already finished by today's catches).
 */
export async function rerollChallenge(slot: number): Promise<{ error: string | null; paidXp: number | null }> {
  try {
    const { status, data } = await postJson<{ error?: string; justDone?: { reward: number } | null }>(`/api/pilots/${pilotId()}/challenge/reroll`, { slot });
    return status === 200 ? { error: null, paidXp: data.justDone?.reward ?? null } : { error: data.error ?? 'That didn’t work. Try again.', paidXp: null };
  } catch {
    return { error: 'Server unreachable. Try again.', paidXp: null };
  }
}
