import type { MouseEvent, PointerEvent } from 'react';

/**
 * Phones: playing a game never selects text, pops the long-press menu or zooms (2026-12-14, the
 * user: "you like accidentally select text when doing different games"). The `.game-surface` class
 * (index.css) turns off selection, the callout and the tap flash inside a game. A press that starts
 * in a game also turns selection off for the whole page until the finger lifts, so dragging off the
 * edge can't select the text around it, and any selection already showing is cleared.
 */
let holding = false;

function release() {
  holding = false;
  document.documentElement.classList.remove('no-select');
  window.removeEventListener('pointerup', release, true);
  window.removeEventListener('pointercancel', release, true);
}

export function holdSelection(_e?: PointerEvent) {
  window.getSelection()?.removeAllRanges();
  if (holding) return;
  holding = true;
  document.documentElement.classList.add('no-select');
  window.addEventListener('pointerup', release, true);
  window.addEventListener('pointercancel', release, true);
}

/** No long-press menu (Android) or right-click menu over a game. */
export const noContextMenu = (e: MouseEvent) => e.preventDefault();
