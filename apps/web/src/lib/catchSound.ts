import { RARITY_TIERS, type RarityTier } from '@tw/shared';
import { useSyncExternalStore } from 'react';

/**
 * Catch sounds, synthesized with Web Audio (no audio files), each played on its beat of the catch
 * animation: a snap as the brackets close, sonar pings that go out with the rings, a whoosh that
 * follows the plane round its loop (panned left and right with it), ticks as the XP counts up, and
 * a thump with a rising chime when "Caught!" lands. Bigger planes sound deeper and heavier; rarer
 * planes get a longer chime, and legendary ones a sparkle on top.
 */

const KEY = 'tailwind.sound.v1';
const listeners = new Set<() => void>();

export function soundOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setSoundOn(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // Storage blocked: the switch just won't stick.
  }
  // Silence anything already playing (a game's engine loop, a chime) straight away.
  if (shared) shared.master.gain.setTargetAtTime(on ? MASTER : 0, shared.ctx.currentTime, 0.02);
  listeners.forEach((l) => l());
}

export function useSoundOn() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    soundOn,
  );
}

export type SoundOut = { ctx: AudioContext; out: AudioNode; master: GainNode; noise: AudioBuffer };
const MASTER = 0.6;
let shared: SoundOut | null = null;

/** The one audio context, created (or woken) on demand. Null when sound is off or unsupported. */
export function audio(): SoundOut | null {
  if (!soundOn()) return null;
  try {
    if (!shared) {
      mixWithOtherAudio();
      const ctx = new AudioContext();
      // A compressor in front of the speakers keeps the busy moments from clipping.
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      const master = ctx.createGain();
      master.gain.value = MASTER;
      master.connect(comp).connect(ctx.destination);
      const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      shared = { ctx, out: master, master, noise };
    }
    // 'suspended' until a tap allows it; 'interrupted' on iPhones after a call or switching apps.
    if (shared.ctx.state !== 'running') void shared.ctx.resume().catch(() => {});
    return shared;
  } catch {
    return null;
  }
}

/** Wake the audio while the player is tapping, so browsers allow it to play later. */
export function primeAudio() {
  audio();
}

/**
 * Let the phone's own music keep playing (2026-12-13, the user: "on the phone the sound stops my
 * music as soon as im on the website"). Tailwind asks Safari (17+) for the "ambient" audio session,
 * which mixes with other apps' audio. It had asked for "playback" so sounds would play with the
 * silent switch on, but that pauses other apps' music; with "ambient", the silent switch mutes
 * Tailwind like most games. Setting the type starts no audio, so it's done as soon as this loads.
 * The ride's engine (ride/engineAudio.ts) calls it too.
 */
export function mixWithOtherAudio() {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  try {
    if (session && session.type !== 'ambient') session.type = 'ambient';
  } catch {
    // Older Safari: no audio session control.
  }
}

/**
 * iPhones only start web audio from a finished tap (touchend or click, not the finger landing). Audio
 * is never started just for visiting: it's made when a sound first plays (a game or a catch, both
 * started by a tap). Once it exists, the next finished tap unlocks it with a silent sample, and later
 * taps wake it after a call or switching apps.
 */
let unlocked = false;
function unlockOnTap() {
  if (!shared || !soundOn()) return;
  if (shared.ctx.state !== 'running') void shared.ctx.resume().catch(() => {});
  if (unlocked) return;
  const blip = shared.ctx.createBufferSource();
  blip.buffer = shared.ctx.createBuffer(1, 1, 22050);
  blip.connect(shared.ctx.destination);
  blip.start(0);
  unlocked = true;
}
if (typeof window !== 'undefined') {
  mixWithOtherAudio();
  for (const type of ['touchend', 'click', 'keydown']) window.addEventListener(type, unlockOnTap, { capture: true, passive: true });
}

/** A gain envelope: up to `peak` in `attack` s, then an exponential fade over `decay` s. */
export function envelope(ctx: AudioContext, t: number, peak: number, attack: number, decay: number) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  return g;
}

export function tone(a: SoundOut, type: OscillatorType, freq: number, t: number, peak: number, decay: number, to: AudioNode, endFreq?: number) {
  const o = a.ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + decay);
  const g = envelope(a.ctx, t, peak, 0.005, decay);
  o.connect(g).connect(to);
  o.start(t);
  o.stop(t + decay + 0.05);
}

export function burst(a: SoundOut, t: number, filter: BiquadFilterType, freq: number, peak: number, decay: number) {
  const n = a.ctx.createBufferSource();
  n.buffer = a.noise;
  const f = a.ctx.createBiquadFilter();
  f.type = filter;
  f.frequency.value = freq;
  const g = envelope(a.ctx, t, peak, 0.003, decay);
  n.connect(f).connect(g).connect(a.out);
  n.start(t, Math.random() * 0.5);
  n.stop(t + decay + 0.05);
}

/** Major pentatonic from C6 up: the "Caught!" chime climbs these. */
const CHIME = [1046.5, 1318.5, 1568, 2093, 2637, 3136];

/**
 * The sounds for one catch. `size` is the plane's size, 0 (regional jet) to 1 (A380). Returns null
 * when sound is off, so callers can just use `sfx?.ping()`.
 */
export function catchSounds(size: number, tier: RarityTier) {
  const a = audio();
  if (!a) return null;
  const { ctx } = a;
  const rank = RARITY_TIERS.indexOf(tier);
  const now = () => ctx.currentTime + 0.01;

  return {
    /** The brackets snap shut on the plane. */
    snap() {
      const t = now();
      tone(a, 'square', 1800, t, 0.12, 0.05, a.out, 500);
      burst(a, t, 'highpass', 3000, 0.25, 0.04);
    },

    /** Sonar pings, one per ring, lower and longer for bigger planes, with an echo. */
    pings(count: number, gap: number) {
      const t0 = now();
      const freq = 1350 - size * 550;
      const ring = 1.1 + size * 0.6;
      const echo = ctx.createDelay(1);
      echo.delayTime.value = 0.23;
      const feedback = ctx.createGain();
      feedback.gain.value = 0.32;
      const damp = ctx.createBiquadFilter();
      damp.type = 'lowpass';
      damp.frequency.value = 2500;
      const wet = ctx.createGain();
      wet.gain.value = 0.35;
      echo.connect(damp).connect(feedback).connect(echo);
      damp.connect(wet).connect(a.out);
      for (let i = 0; i < count; i++) {
        const t = t0 + i * gap;
        const peak = 0.4 * (1 - i * 0.12);
        for (const to of [a.out, echo]) {
          tone(a, 'sine', freq, t, peak, ring, to, freq * 0.98);
          tone(a, 'sine', freq * 2.76, t, peak * 0.18, 0.4, to);
        }
      }
    },

    /**
     * A whoosh for the loop: filtered noise that brightens as the plane swings out and pans with
     * it. Big planes add a low jet rumble. Call `follow` with the plane's scope position.
     */
    whoosh(duration: number) {
      const t = now();
      const end = t + duration;
      const src = ctx.createBufferSource();
      src.buffer = a.noise;
      src.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.Q.value = 0.9;
      band.frequency.value = 600;
      const pan = ctx.createStereoPanner();
      const g = ctx.createGain();
      const level = 0.3 * (0.6 + size * 0.6);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(level, t + 0.15);
      g.gain.setValueAtTime(level, Math.max(t + 0.15, end - 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, end + 0.05);
      src.connect(band).connect(g).connect(pan).connect(a.out);
      src.start(t);
      src.stop(end + 0.1);

      if (size > 0.2) {
        const rumble = ctx.createBufferSource();
        rumble.buffer = a.noise;
        rumble.loop = true;
        const low = ctx.createBiquadFilter();
        low.type = 'lowpass';
        low.frequency.value = 160;
        const rg = envelope(ctx, t, 0.9 * size, 0.2, duration);
        rumble.connect(low).connect(rg).connect(pan);
        rumble.start(t);
        rumble.stop(end + 0.1);
      }

      return {
        follow(x: number, y: number) {
          const at = ctx.currentTime;
          pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, x / 70)), at, 0.03);
          band.frequency.setTargetAtTime(450 + Math.hypot(x, y) * 16, at, 0.05);
        },
      };
    },

    /** Ticks rising in pitch as the XP counts up (denser at first, like the count). */
    ticks(duration: number) {
      const t0 = now();
      const count = 10 + rank * 2;
      for (let i = 0; i < count; i++) {
        const p = 1 - Math.sqrt(1 - i / count);
        tone(a, 'triangle', 700 * 2 ** (i / count), t0 + p * duration, 0.1, 0.04, a.out);
      }
    },

    /** "Caught!" lands: a thump (heavier for bigger planes) and a chime that climbs with rarity. */
    stamp() {
      const t = now();
      tone(a, 'sine', 150, t, 0.7 * (0.55 + size * 0.45), 0.22, a.out, 42);
      burst(a, t, 'lowpass', 900, 0.22, 0.08);
      const notes = CHIME.slice(0, 2 + rank);
      notes.forEach((f, i) => {
        const at = t + 0.06 + i * 0.07;
        tone(a, 'sine', f, at, 0.16, 0.6, a.out);
        tone(a, 'triangle', f / 2, at, 0.05, 0.4, a.out);
      });
      if (tier === 'legendary') {
        for (let i = 0; i < 8; i++) tone(a, 'sine', 3000 + Math.random() * 2200, t + 0.45 + i * 0.06, 0.035, 0.25, a.out);
      }
    },
  };
}
