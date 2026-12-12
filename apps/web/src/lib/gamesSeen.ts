import type { GameKind } from '../games/index.ts';

/**
 * Which catch games this browser has played (decided 2026-12-12): the catch dialog explains a game
 * in full only the first time you meet it, then just gives a two-word cue.
 */
const KEY = 'tailwind.gamesSeen.v1';

function read(): GameKind[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? (v as GameKind[]) : [];
  } catch {
    return [];
  }
}

export const hasSeenGame = (kind: GameKind) => read().includes(kind);

export function markGameSeen(kind: GameKind) {
  const seen = read();
  if (seen.includes(kind)) return;
  try {
    localStorage.setItem(KEY, JSON.stringify([...seen, kind]));
  } catch {
    // Private mode or full storage: the directions just keep showing.
  }
}
