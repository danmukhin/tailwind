import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ChatResponse } from '@tw/shared';
import { useSyncExternalStore } from 'react';
import { ensureRegistered, pilotId } from './pilot.ts';

/**
 * The global chat (2026-12-13): everyone's messages for the current 6-hour window. It checks every
 * 4 s while the panel is open and every 30 s otherwise (for the unread count); the server answers
 * "unchanged" when nothing is new, so a quiet chat costs almost nothing.
 */
export function useChat(open: boolean) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: ['chat'],
    queryFn: async (): Promise<ChatResponse> => {
      const prev = qc.getQueryData<ChatResponse>(['chat']);
      const since = prev ? `&since=${prev.latest}` : '';
      const res = await fetch(`/api/chat?pilotId=${encodeURIComponent(pilotId())}${since}`);
      if (!res.ok) throw new Error(`/api/chat → ${res.status}`);
      const data = (await res.json()) as ChatResponse;
      return data.unchanged && prev ? { ...prev, clearsAt: data.clearsAt } : data;
    },
    refetchInterval: open ? 4000 : 30_000,
    refetchIntervalInBackground: false,
    staleTime: 2000,
  });
}

/** Send a message. Returns an error to show, or null when it went through. */
export async function sendChat(text: string): Promise<string | null> {
  await ensureRegistered();
  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pilotId: pilotId(), text }),
    });
    if (res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    return data.error ?? 'Could not send that.';
  } catch {
    return 'No connection. Try again.';
  }
}

// The newest message you've seen, so the header can count what's new.
const SEEN_KEY = 'tailwind.chat.seen.v1';
const listeners = new Set<() => void>();
const readSeen = () => {
  try {
    return Number(localStorage.getItem(SEEN_KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
};

export function useChatSeen() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    readSeen,
    readSeen,
  );
}

export function markChatSeen(id: number) {
  if (id <= readSeen()) return;
  try {
    localStorage.setItem(SEEN_KEY, String(id));
  } catch {
    // Storage blocked: the count just won't remember.
  }
  listeners.forEach((l) => l());
}
