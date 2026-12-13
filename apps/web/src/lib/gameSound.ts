import { audio, burst, envelope, tone } from './catchSound.ts';
import { haptic } from './haptics.ts';

/**
 * Minigame sounds (decided 2026-12-12, the user: "can the games also have sounds with their
 * respective animations"). Synthesized with Web Audio like the catch sounds, through the same
 * output and the same Catch sounds switch, so muting the catch screen mutes these too.
 *
 * One-shots (`gameSfx.hit()` and so on) are fire-and-forget and do nothing when sound is off.
 * `gameLoop()` is a sound that runs while something is held or moving (an engine, a pump, a spray):
 * call `set(level)` as it changes (cheap, fine every frame) and `stop()` when it ends or unmounts.
 * Each one-shot also vibrates (lib/haptics.ts) except beeps and whooshes, which are too frequent or
 * too soft to feel. The host plays the miss and win sounds (`gameSfx.miss`, `gameSfx.win`), so games don't.
 */

const now = (ctx: AudioContext) => ctx.currentTime + 0.005;

/** C major pentatonic from C5: `hit(step)` climbs it, so a run of good moves rises. */
const STEPS = [523.3, 587.3, 659.3, 784, 880, 1046.5, 1174.7, 1318.5, 1568, 1760, 2093];

export const gameSfx = {
  /** A light press: a button, a grab, a tap that isn't right or wrong yet. */
  tap(pitch = 1) {
    haptic.tap(); // felt even with sound off
    const a = audio();
    if (!a) return;
    const t = now(a.ctx);
    tone(a, 'triangle', 1400 * pitch, t, 0.08, 0.03, a.out, 900 * pitch);
  },

  /** A good move (a bird scattered, a bag caught, a waypoint hit). Rises with `step`. */
  hit(step = 0) {
    haptic.hit(step); // felt even with sound off
    const a = audio();
    if (!a) return;
    const t = now(a.ctx);
    const f = STEPS[Math.max(0, Math.min(STEPS.length - 1, Math.round(step)))]!;
    tone(a, 'sine', f, t, 0.22, 0.18, a.out);
    tone(a, 'triangle', f * 2, t, 0.06, 0.08, a.out);
  },

  /** A bubbly pop: something bursting or scattering. */
  pop(pitch = 1) {
    haptic.pop(); // felt even with sound off
    const a = audio();
    if (!a) return;
    const t = now(a.ctx);
    tone(a, 'sine', 380 * pitch, t, 0.3, 0.09, a.out, 1300 * pitch);
    burst(a, t, 'bandpass', 2400 * pitch, 0.12, 0.05);
  },

  /** An instrument beep (a scanner, a cockpit chime). */
  beep(freq = 880, length = 0.08, level = 0.12) {
    const a = audio();
    if (!a) return;
    const t = now(a.ctx);
    tone(a, 'square', freq, t, level, length, a.out);
  },

  /** A clunk or a landing: `weight` 0 (a bag) to 1 (main gear on the runway). */
  thud(weight = 0.5) {
    haptic.thud(weight); // felt even with sound off
    const a = audio();
    if (!a) return;
    const t = now(a.ctx);
    tone(a, 'sine', 170 - weight * 70, t, 0.35 + weight * 0.35, 0.12 + weight * 0.15, a.out, 45);
    burst(a, t, 'lowpass', 700 + weight * 500, 0.12 + weight * 0.15, 0.05 + weight * 0.08);
  },

  /** A quick rush of air. */
  whoosh(length = 0.3, level = 0.18) {
    const a = audio();
    if (!a) return;
    const { ctx } = a;
    const t = now(ctx);
    const src = ctx.createBufferSource();
    src.buffer = a.noise;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 1.2;
    band.frequency.setValueAtTime(500, t);
    band.frequency.exponentialRampToValueAtTime(2600, t + length * 0.6);
    band.frequency.exponentialRampToValueAtTime(900, t + length);
    const g = envelope(ctx, t, level, length * 0.4, length * 0.6);
    src.connect(band).connect(g).connect(a.out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + length + 0.05);
  },

  /** A mistake: a short low "bwomp" with a buzz. */
  miss() {
    haptic.miss(); // felt even with sound off
    const a = audio();
    if (!a) return;
    const t = now(a.ctx);
    tone(a, 'square', 220, t, 0.12, 0.22, a.out, 110);
    tone(a, 'sine', 150, t, 0.25, 0.25, a.out, 70);
    burst(a, t, 'lowpass', 500, 0.08, 0.1);
  },

  /** Locked on: three quick rising notes, before the reel-in. */
  win() {
    haptic.win(); // felt even with sound off
    const a = audio();
    if (!a) return;
    const t = now(a.ctx);
    [784, 1046.5, 1568].forEach((f, i) => {
      tone(a, 'sine', f, t + i * 0.07, 0.2, 0.25, a.out);
      tone(a, 'triangle', f * 2, t + i * 0.07, 0.04, 0.1, a.out);
    });
  },
};

export type LoopKind =
  /** A jet engine: a soft rush of air that rises and opens up with level (no buzz). */
  | 'engine'
  /** Air or liquid: filtered noise that opens up with level (a pump, a de-icing spray, wind). */
  | 'hiss'
  /** A clean tone whose pitch follows level (a needle, a meter filling, a tuning signal). */
  | 'tone';

export interface GameLoop {
  /** 0 = quiet/idle, 1 = full. Smoothed, so calling it every frame is fine. */
  set(level: number): void;
  stop(): void;
}

const SILENT: GameLoop = { set() {}, stop() {} };

/** Every loop still running, so they can all be stopped at once. */
const running = new Set<GameLoop>();

/**
 * Stop every game loop. A safety net on top of each game's own cleanup: it runs when a game unmounts
 * (the wrapper in games/all.ts) and when the tab is hidden, so no hum can outlive its game.
 */
export function stopAllLoops() {
  [...running].forEach((l) => l.stop());
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopAllLoops();
  });
}

/** A sound that runs while something is held or moving. Starts quiet; set a level to hear it. */
export function gameLoop(kind: LoopKind, volume = 1): GameLoop {
  const a = audio();
  if (!a) return SILENT;
  const { ctx } = a;
  const t = now(ctx);
  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.connect(a.out);
  const sources: AudioScheduledSourceNode[] = [];
  let apply: (level: number, at: number) => void;

  if (kind === 'engine') {
    // A soft jet rush, not a buzz (the user, 2026-12-12: the sawtooth engine "isn't pleasant"):
    // air through a gentle band that opens and rises with level, over a quiet low sine.
    const air = ctx.createBufferSource();
    air.buffer = a.noise;
    air.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 0.5;
    const soften = ctx.createBiquadFilter();
    soften.type = 'lowpass';
    soften.frequency.value = 2200;
    const body = ctx.createOscillator();
    body.type = 'sine';
    const bodyGain = ctx.createGain();
    bodyGain.gain.value = 0.25;
    air.connect(band).connect(soften).connect(out);
    body.connect(bodyGain).connect(out);
    sources.push(air, body);
    apply = (l, at) => {
      band.frequency.setTargetAtTime(260 + l * 700, at, 0.12);
      body.frequency.setTargetAtTime(90 + l * 40, at, 0.12);
      // Level 0 is silence: an engine is only heard while something is actually happening.
      out.gain.setTargetAtTime(l <= 0.001 ? 0.0001 : (0.03 + l * 0.08) * volume, at, 0.1);
    };
  } else if (kind === 'hiss') {
    const src = ctx.createBufferSource();
    src.buffer = a.noise;
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 0.8;
    src.connect(band).connect(out);
    sources.push(src);
    apply = (l, at) => {
      band.frequency.setTargetAtTime(700 + l * 2600, at, 0.05);
      out.gain.setTargetAtTime(Math.max(0.0001, l * 0.16 * volume), at, 0.04);
    };
  } else {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const shimmer = ctx.createOscillator();
    shimmer.type = 'triangle';
    const shimmerGain = ctx.createGain();
    shimmerGain.gain.value = 0.15;
    osc.connect(out);
    shimmer.connect(shimmerGain).connect(out);
    sources.push(osc, shimmer);
    apply = (l, at) => {
      osc.frequency.setTargetAtTime(300 + l * 600, at, 0.04);
      shimmer.frequency.setTargetAtTime((300 + l * 600) * 2.01, at, 0.04);
      out.gain.setTargetAtTime(Math.max(0.0001, 0.08 * volume), at, 0.05);
    };
  }

  apply(0, t);
  out.gain.setValueAtTime(0.0001, t);
  sources.forEach((s) => s.start(t));
  let stopped = false;
  const loop: GameLoop = {
    set(level) {
      if (stopped) return;
      apply(Math.max(0, Math.min(1, level)), ctx.currentTime);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      running.delete(loop);
      const at = ctx.currentTime;
      out.gain.cancelScheduledValues(at);
      out.gain.setTargetAtTime(0.0001, at, 0.05);
      sources.forEach((s) => s.stop(at + 0.3));
      setTimeout(() => out.disconnect(), 400);
    },
  };
  running.add(loop);
  return loop;
}
