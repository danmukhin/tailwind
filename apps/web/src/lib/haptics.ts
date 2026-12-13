import { useSyncExternalStore } from 'react';

/**
 * Vibration for the catch games and catching (decided 2026-12-13, the user: "add vibrations for
 * the games and catching that are satisfying"). Short, crisp pulses rather than long buzzes: a tick
 * for a tap, a firmer knock for a good move, a double knock for a miss, a little rising roll for a
 * win, and a heavy "Caught!" stamp that's longer for rarer planes.
 *
 * Android browsers have the Vibration API. iPhone browsers don't; on iOS 18+ a tap on a hidden
 * switch control gives a light system tick, so each pulse becomes one tick there. iOS only allows
 * that during a tap (see `pending` below), so the catch animation's later beats may be silent on
 * iPhone, and nothing happens if System Haptics is off in iOS Settings > Sounds & Haptics.
 * Its own switch (Settings > Vibration), apart from Sounds.
 */

const KEY = 'tailwind.haptics.v1';
const listeners = new Set<() => void>();

export function hapticsOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setHapticsOn(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // Storage blocked: the switch just won't stick.
  }
  listeners.forEach((l) => l());
  if (on) buzz([12, 60, 24]);
}

export function useHapticsOn() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    hapticsOn,
  );
}

const canVibrate = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
const isIOS = typeof navigator !== 'undefined' && /iP(hone|ad|od)/.test(navigator.userAgent);
/** Whether this device can do any of it (the Settings switch says so when it can't). */
export const hapticsSupported = canVibrate || isIOS;

/**
 * iOS 18+: toggling a `switch` checkbox through its label plays the system haptic. A fresh one each
 * time, in <head>, never shown (the way the ios-haptics package does it).
 */
function iosTick() {
  const label = document.createElement('label');
  label.setAttribute('aria-hidden', 'true');
  label.style.display = 'none';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  label.appendChild(input);
  document.head.appendChild(label);
  label.click();
  label.remove();
}

/** One tick per "on" step of a pattern, spaced like the pattern. */
function iosPlay(steps: number[]) {
  let t = 0;
  steps.forEach((ms, i) => {
    if (i % 2 === 0) (t === 0 ? iosTick() : window.setTimeout(iosTick, t));
    t += ms;
  });
}

/**
 * iPhone only allows it while the page is handling a tap, and for a touch that starts when the finger
 * lifts (pointerup / touchend / click), not when it lands. Most games react on touch-down, so a
 * tick asked for then waits here and plays as the finger comes up, a moment later (2026-12-13:
 * "the vibration doesnt work on my iphone"). Stale ones are dropped rather than played on a later tap.
 */
let pending: { at: number; steps: number[] } | null = null;
const PENDING_MS = 700;
if (isIOS && typeof window !== 'undefined') {
  const flush = () => {
    // Cleared first: the hidden switch's own click bubbles up here too.
    const p = pending;
    pending = null;
    if (p && performance.now() - p.at < PENDING_MS) iosPlay(p.steps);
  };
  for (const type of ['pointerup', 'touchend', 'click']) window.addEventListener(type, flush, { capture: true, passive: true });
}

function iosBuzz(steps: number[]) {
  // Without the UserActivation API (older Safari), just try now.
  const active = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation?.isActive ?? true;
  if (active) iosPlay(steps);
  else pending = { at: performance.now(), steps };
}

/** Don't let a burst of events (a fast run of taps) turn into one long rattle. */
let lastAt = 0;
const MIN_GAP_MS = 35;

/** Play a pattern: on-off-on… in ms, like `navigator.vibrate`. */
export function buzz(pattern: number | number[]) {
  if (!hapticsOn() || document.visibilityState !== 'visible') return;
  const now = performance.now();
  if (now - lastAt < MIN_GAP_MS) return;
  lastAt = now;
  try {
    if (canVibrate) {
      navigator.vibrate(pattern);
    } else if (isIOS) {
      iosBuzz(Array.isArray(pattern) ? pattern : [pattern]);
    }
  } catch {
    // Some browsers throw when vibration is blocked: just stay still.
  }
}

/** The feel of each kind of moment, shared by every game. */
export const haptic = {
  /** A light press. */
  tap: () => buzz(8),
  /** A good move: firmer as a run climbs. */
  hit: (step = 0) => buzz(14 + Math.min(10, step * 2)),
  /** Something bursting. */
  pop: () => buzz(10),
  /** A clunk or a landing, 0 (a bag) to 1 (main gear). */
  thud: (weight = 0.5) => buzz(Math.round(16 + weight * 34)),
  /** A mistake: two dull knocks. */
  miss: () => buzz([45, 60, 45]),
  /** Locked on: a quick rising roll. */
  win: () => buzz([12, 45, 16, 45, 28]),
};

/** The catch animation's beats. `size` 0 (regional jet) to 1 (A380); `rank` 0 (common) to 4 (legendary). */
export function catchHaptics(size: number, rank: number) {
  return {
    /** The brackets snap shut, then one softer pulse per sonar ring (they play together). */
    lock: (rings: number, gapS: number) => {
      const gap = Math.round(gapS * 1000);
      const snap = 22 + Math.round(size * 12);
      const ring = 9 + Math.round(size * 7);
      const pattern = [snap, 70];
      for (let i = 0; i < rings; i++) pattern.push(ring, gap - ring);
      buzz(pattern.slice(0, -1));
    },
    /** "Caught!" lands: a heavy thump, then a flutter that's longer for rarer planes. */
    stamp: () => buzz([40 + Math.round(size * 30), ...Array.from({ length: rank * 2 }, (_, i) => (i % 2 === 0 ? 50 : 14))]),
  };
}
