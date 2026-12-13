import type { CatchRequest, CatchResponse } from '@tw/shared';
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
