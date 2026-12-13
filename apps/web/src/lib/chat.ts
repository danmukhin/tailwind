import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CHAT_TTL_MS, type ChatResponse, type ShareableCatch } from '@tw/shared';
import { useSyncExternalStore } from 'react';
import { ensureRegistered, pilotId } from './pilot.ts';

/**
 * The global chat (2026-12-13): everyone's messages from the past 6 hours. It checks every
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
      const next = data.unchanged && prev ? prev : data;
      // Each message lasts 6 hours; drop the ones that ran out since the last check.
      const cutoff = Date.now() - CHAT_TTL_MS;
      return { ...next, messages: next.messages.filter((m) => Date.parse(m.at) > cutoff) };
    },
    refetchInterval: open ? 4000 : 30_000,
    refetchIntervalInBackground: false,
    staleTime: 2000,
  });
}

/** Your latest catches, to share one in the chat (loaded when the picker opens). */
export function useShareableCatches(enabled: boolean) {
  return useQuery({
    queryKey: ['chat-catches', pilotId()],
    queryFn: async () => {
      const res = await fetch(`/api/chat/catches?pilotId=${encodeURIComponent(pilotId())}`);
      if (!res.ok) throw new Error(`/api/chat/catches → ${res.status}`);
      return ((await res.json()) as { catches: ShareableCatch[] }).catches;
    },
    enabled,
    staleTime: 30_000,
  });
}

/** Send a message, or share a catch (with your text, or a fun line). Returns an error, or null. */
export async function sendChat(text: string, catchId?: number): Promise<string | null> {
  await ensureRegistered();
  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pilotId: pilotId(), text, catchId }),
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
