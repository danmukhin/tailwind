/**
 * Keys held down during a game can't press anything once the game ends (2026-12-14, the user: win a
 * game while holding Space and the catch reopened, already caught).
 *
 * Every game blocks Space/Enter while it runs, but it stops listening the moment it's won or lost. A
 * key still held then auto-repeats onto whatever has focus (usually the Catch button on the page
 * behind the dialog), and letting go clicks it. So while a game is in play, the Space or Enter you
 * press is remembered, and its repeats and its release are swallowed until you let go, even after
 * the dialog has closed. A fresh press after that works as usual (Done, Catch, anything).
 */
const ACTIVATE = new Set([' ', 'Enter']);
const held = new Set<string>();
let armed = false;

/** On while a game is being played (the catch dialog's intro and play, or a Practice round). */
export function armGameKeys(on: boolean) {
  armed = on;
}

if (typeof window !== 'undefined') {
  window.addEventListener(
    'keydown',
    (e) => {
      if (!ACTIVATE.has(e.key)) return;
      if (held.has(e.key)) {
        e.preventDefault();
        return;
      }
      if (armed && !e.repeat) held.add(e.key);
    },
    true,
  );
  window.addEventListener(
    'keyup',
    (e) => {
      if (held.delete(e.key)) e.preventDefault();
    },
    true,
  );
  // A key let go in another window never sends its keyup here.
  window.addEventListener('blur', () => held.clear());
}
