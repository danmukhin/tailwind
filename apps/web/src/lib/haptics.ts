import { useSyncExternalStore } from 'react';

/**
 * Vibration for the catch games and catching (decided 2026-12-13, the user: "add vibrations for
 * the games and catching that are satisfying"). Short, crisp pulses rather than long buzzes: a tick
 * for a tap, a firmer knock for a good move, a double knock for a miss, a little rising roll for a
 * win, and a heavy "Caught!" stamp that's longer for rarer planes.
 *
 * Android browsers have the Vibration API. iPhone browsers don't; on iOS 18+ a tap on a hidden
 * switch control gives a light system tick: one tick per tap in a game, and only for a real finger
 * tap there (see HapticArea below), so the catch animation's later beats are silent on iPhone, and
 * nothing happens if System Haptics is off in iOS Settings > Sounds & Haptics.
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
 * iOS 26.5 blocked that trick from code: only a real tap on a label wired to a switch still ticks
 * (2026-12-13, "Still nothing"). So the games' play areas sit inside such a label (HapticArea), and
 * a tick asked for during a tap there waits for that tap's click: the label lets the click flip the
 * switch (a tick) if one was asked for, and cancels it otherwise. One tick per tap; patterns can't
 * play on iPhone. Outside a play area, older iOS still gets the programmatic tick, played when the
 * finger lifts (iOS only allows it then, and most games react on touch-down).
 */
export const HAPTIC_SWITCH_ID = 'tw-haptic-switch';
let pending: { at: number; steps: number[] } | null = null;
/** When the current tap started inside a HapticArea, so its click will decide. */
let areaTapAt = 0;
const PENDING_MS = 700;
const inArea = (t: EventTarget | null) => t instanceof Element && t.closest('[data-haptic-area]') != null;

if (isIOS && typeof window !== 'undefined') {
  window.addEventListener('pointerdown', (e) => (areaTapAt = inArea(e.target) ? performance.now() : 0), { capture: true, passive: true });
  const flush = (e: Event) => {
    if (inArea(e.target)) return; // the play area's label handles it
    // Cleared first: the hidden switch's own click bubbles up here too.
    const p = pending;
    pending = null;
    if (p && performance.now() - p.at < PENDING_MS) iosPlay(p.steps);
  };
  for (const type of ['pointerup', 'touchend', 'click']) window.addEventListener(type, flush, { capture: true, passive: true });
}

/** The switch the play areas' labels flip. Invisible and untouchable, but full size: a clipped one could lose the tick. */
export function ensureHapticSwitch() {
  if (!isIOS || document.getElementById(HAPTIC_SWITCH_ID)) return;
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.id = HAPTIC_SWITCH_ID;
  input.setAttribute('switch', '');
  input.setAttribute('aria-hidden', 'true');
  input.tabIndex = -1;
  input.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none;z-index:-1';
  document.body.appendChild(input);
}

/** For a play area's label click: whether this tap asked for a tick (and it's used up). */
export function takeTapTick(): boolean {
  const p = pending;
  pending = null;
  areaTapAt = 0;
  return p != null && performance.now() - p.at < PENDING_MS && hapticsOn();
}

export const iosHaptics = isIOS;

function iosBuzz(steps: number[]) {
  // A tap in a play area: its click flips the switch.
  if (areaTapAt && performance.now() - areaTapAt < PENDING_MS) {
    pending = { at: performance.now(), steps };
    return;
  }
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
