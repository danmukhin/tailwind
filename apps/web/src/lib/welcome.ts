/**
 * The first-visit welcome (pages/WelcomePage.tsx): shown once per browser, before anything else.
 * People who were already playing before it existed (they have catches, a level or saw the old page
 * tours) count as welcomed, so it never interrupts them.
 */
const KEY = 'tailwind.welcomed.v1';
const EARLIER = ['tailwind.catches.v1', 'tailwind.lastLevel.v1', 'tailwind.tours.v2'];

export function hasWelcomed(): boolean {
  try {
    if (localStorage.getItem(KEY)) return true;
    return EARLIER.some((k) => {
      const v = localStorage.getItem(k);
      return v != null && v !== '[]' && v !== '{}';
    });
  } catch {
    // Storage blocked: don't trap anyone on the welcome page.
    return true;
  }
}

export function markWelcomed() {
  try {
    localStorage.setItem(KEY, new Date().toISOString());
  } catch {
    /* storage blocked: nothing to remember it in */
  }
}
