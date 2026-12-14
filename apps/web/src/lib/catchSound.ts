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

/** A note's frequency, e.g. note('G', 4). Sharps as 'F#'. */
const SEMI: Record<string, number> = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
const note = (n: string, octave: number) => 440 * 2 ** ((SEMI[n]! + (octave - 4) * 12 - 9) / 12);

/** One oscillator with an attack, an optional hold and a fade (used by the fanfare's instruments). */
function voice(a: SoundOut, type: OscillatorType, f: number, t: number, peak: number, attack: number, decay: number, opts: { hold?: number; to?: AudioNode; detune?: number; endF?: number } = {}) {
  const { hold = 0, to = a.out, detune = 0, endF } = opts;
  const o = a.ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  o.detune.value = detune;
  if (endF) o.frequency.exponentialRampToValueAtTime(endF, t + attack + hold + decay);
  const g = a.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.setValueAtTime(peak, t + attack + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + decay);
  o.connect(g).connect(to);
  o.start(t);
  o.stop(t + attack + hold + decay + 0.05);
}

/** Filtered noise with a slow or fast attack: cymbals and their swells. */
function hiss(a: SoundOut, t: number, dur: number, peak: number, attack: number) {
  const n = a.ctx.createBufferSource();
  n.buffer = a.noise;
  n.loop = true;
  const f = a.ctx.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = 5000;
  f.Q.value = 0.5;
  const g = a.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + 0.02, dur));
  n.connect(f).connect(g).connect(a.out);
  n.start(t);
  n.stop(t + dur + 0.05);
}

/** The fanfare's instruments (Web Audio, like everything else here). */
function instruments(a: SoundOut) {
  const { ctx } = a;
  const chime = (f: number, t: number, v = 0.25) => {
    voice(a, 'sine', f, t, v, 0.005, 1.1);
    voice(a, 'sine', f * 2, t, v * 0.25, 0.005, 0.5);
  };
  const pluck = (f: number, t: number, v = 0.22) => {
    voice(a, 'triangle', f, t, v, 0.004, 0.45);
    voice(a, 'sine', f * 2, t, v * 0.3, 0.004, 0.25);
  };
  const bell = (f: number, t: number, v = 0.16) => {
    for (const [m, g, d] of [[1, 1, 1.6], [2.76, 0.45, 0.9], [5.4, 0.25, 0.5], [8.9, 0.12, 0.3]] as const) voice(a, 'sine', f * m, t, v * g, 0.003, d);
  };
  const glock = (f: number, t: number, v: number) => {
    voice(a, 'sine', f, t, v, 0.002, 1.3);
    voice(a, 'sine', f * 3, t, v * 0.25, 0.002, 0.4);
  };
  /** Three detuned saws through an opening filter: a small brass section. */
  const brass = (f: number, t: number, dur: number, v = 0.12, pan = 0) => {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 2;
    lp.frequency.setValueAtTime(300, t);
    lp.frequency.exponentialRampToValueAtTime(2600, t + 0.08);
    lp.frequency.exponentialRampToValueAtTime(1300, t + dur);
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    lp.connect(p).connect(a.out);
    for (const dt of [-9, 0, 8]) voice(a, 'sawtooth', f, t, v, 0.05, 0.25, { hold: Math.max(0, dur - 0.3), to: lp, detune: dt });
  };
  /** A slow-swelling chord; `choir` puts it through an "ah" vowel. */
  const pad = (freqs: number[], t: number, dur: number, v: number, choir = false) => {
    const f = ctx.createBiquadFilter();
    f.type = choir ? 'bandpass' : 'lowpass';
    f.frequency.value = choir ? 900 : 1800;
    f.Q.value = choir ? 1.2 : 0.7;
    f.connect(a.out);
    for (const fr of freqs) for (const dt of [-12, 0, 11]) voice(a, 'sawtooth', fr, t, v, 0.5, 1.2, { hold: Math.max(0, dur - 1.7), to: f, detune: dt });
  };
  const timp = (t: number, f = 98, v = 0.5) => {
    voice(a, 'sine', f, t, v, 0.004, 0.9, { endF: f * 0.82 });
    burst(a, t, 'lowpass', 400, v * 0.4, 0.12);
  };
  const sparkle = (t: number, n: number, v: number) => {
    const top = [note('C', 7), note('E', 7), note('G', 7), note('B', 6), note('D', 7)];
    for (let i = 0; i < n; i++) glock(top[i % 5]!, t + i * 0.07 + Math.random() * 0.03, v);
  };
  return { chime, pluck, bell, brass, pad, timp, sparkle };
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

    /**
     * The card turns over: a fanfare that grows with rarity (2026-12-13, the user picked "Fanfare that
     * grows" from an options page). Common: a two-note chime. Uncommon: a rising pluck and a bell.
     * Rare: an arpeggio, bells and a soft pad. Epic: a drum roll into a brass chord, bells. Legendary:
     * a brass fanfare with timpani, a cymbal swell, a choir and bells.
     */
    fanfare() {
      const t = now();
      const { chime, pluck, bell, brass, pad, timp, sparkle } = instruments(a);
      const C = (n: string, o: number) => note(n, o);
      switch (tier) {
        case 'common':
          chime(C('G', 5), t);
          chime(C('C', 6), t + 0.13);
          break;
        case 'uncommon':
          ['C', 'E', 'G'].forEach((n, i) => pluck(C(n, 5), t + i * 0.1));
          bell(C('C', 6), t + 0.3);
          break;
        case 'rare':
          [C('C', 5), C('E', 5), C('G', 5), C('C', 6)].forEach((f, i) => pluck(f, t + i * 0.08));
          pad([C('C', 4), C('G', 4)], t + 0.3, 1.6, 0.03);
          bell(C('E', 6), t + 0.34);
          bell(C('G', 6), t + 0.5);
          sparkle(t + 0.6, 5, 0.05);
          break;
        case 'epic':
          for (let i = 0; i < 6; i++) timp(t + i * 0.07, 98, 0.18 + i * 0.05);
          brass(C('C', 4), t + 0.45, 1.3, 0.09, -0.3);
          brass(C('E', 4), t + 0.45, 1.3, 0.09, 0.3);
          brass(C('G', 4), t + 0.45, 1.3, 0.09);
          brass(C('C', 5), t + 0.75, 1, 0.1);
          hiss(a, t + 0.45, 1.4, 0.08, 0.004);
          bell(C('G', 6), t + 0.8);
          sparkle(t + 0.9, 6, 0.05);
          break;
        case 'legendary': {
          hiss(a, t, 0.6, 0.1, 0.5);
          const tune: [string, number, number, number][] = [['G', 4, 0, 0.14], ['G', 4, 0.17, 0.14], ['C', 5, 0.34, 0.4], ['E', 5, 0.78, 0.14], ['G', 5, 0.95, 0.14], ['E', 5, 1.12, 0.14], ['G', 5, 1.29, 1.2]];
          for (const [n, o, d, len] of tune) {
            brass(C(n, o), t + d, len, 0.11);
            brass(C(n, o - 1), t + d, len, 0.05);
          }
          timp(t + 0.34, 98, 0.5);
          timp(t + 1.29, 73, 0.6);
          timp(t + 1.29, 98, 0.4);
          pad([C('C', 4), C('E', 4), C('G', 4), C('C', 5)], t + 1.25, 2.4, 0.035, true);
          hiss(a, t + 1.29, 2, 0.14, 0.004);
          sparkle(t + 1.4, 12, 0.06);
          bell(C('C', 7), t + 1.35, 0.1);
          break;
        }
      }
    },
  };
}

/**
 * Reaching a new level (2026-12-13, the user: "add sound animations for reaching a new level"), timed
 * to LevelUpScreen's beats. `appear`: a two-note call as the panel drops in. `pin`, when you tap the
 * new stripe on: a thump and a metal clink, confetti crackle with the burst, ticks as the number rolls
 * over and a bell as the new one lands, a brass "ta-da" with the title, and a rising pluck for each
 * thing unlocked. Higher levels get more sparkle, then drums and a cymbal, and the top rank a choir.
 */
export function levelUpSounds(level: number, topLevel: number) {
  const a = audio();
  if (!a) return null;
  const now = () => a.ctx.currentTime + 0.01;
  const ins = instruments(a);
  const grand = level / topLevel;
  return {
    appear() {
      const t = now();
      ins.chime(note('G', 5), t + 0.08, 0.16);
      ins.chime(note('D', 6), t + 0.24, 0.16);
    },
    pin(unlocks: number) {
      const t = now();
      // The stripe punches on: a thump and a metal clink.
      tone(a, 'sine', 160, t, 0.7, 0.25, a.out, 45);
      burst(a, t, 'lowpass', 1200, 0.3, 0.08);
      for (const [m, g, d] of [[1, 1, 0.5], [2.4, 0.5, 0.35], [3.9, 0.35, 0.25], [5.6, 0.2, 0.18]] as const) voice(a, 'sine', 1250 * m, t + 0.01, 0.09 * g, 0.002, d);
      // Confetti flying out.
      for (let i = 0; i < 18; i++) tone(a, 'sine', 2400 + Math.random() * 2600, t + 0.04 + Math.random() * 0.7, 0.03, 0.08, a.out);
      // The level number rolls over, and the new one lands.
      for (let i = 0; i < 6; i++) tone(a, 'triangle', 600 * 2 ** (i / 6), t + 0.05 + i * 0.05, 0.08, 0.04, a.out);
      ins.bell(note('C', 6), t + 0.45, 0.14);
      // The title: ta-da.
      ins.brass(note('G', 4), t + 0.55, 0.14, 0.1);
      for (const [n, o] of [['C', 4], ['E', 4], ['G', 4], ['C', 5]] as const) ins.brass(note(n, o), t + 0.72, 0.9, 0.08);
      if (grand >= 0.5) {
        for (let i = 0; i < 4; i++) ins.timp(t + 0.55 + i * 0.05, 98, 0.15 + i * 0.06);
        hiss(a, t + 0.72, 1.4, 0.1, 0.004);
      }
      if (level >= topLevel) ins.pad([note('C', 4), note('E', 4), note('G', 4), note('C', 5)], t + 0.7, 2.2, 0.035, true);
      ins.sparkle(t + 0.85, 3 + Math.round(grand * 9), 0.05);
      // Each unlock drops in with a rising pluck.
      const steps = [note('E', 5), note('G', 5), note('A', 5), note('C', 6), note('D', 6), note('E', 6)];
      for (let i = 0; i < Math.min(unlocks, steps.length); i++) ins.pluck(steps[i]!, t + 0.78 + i * 0.12, 0.16);
    },
  };
}
