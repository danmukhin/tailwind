import { mixWithOtherAudio } from '../lib/catchSound.ts';
import type { CamMode } from './camera.ts';

/**
 * Synthesized jet engine (Web Audio, no audio files):
 * filtered brown noise for the roar, two detuned low oscillators for the hum,
 * a faint high whine for the turbine. Speed opens the filter; the camera mode sets the mix
 * (muffled in the cabin, distant from the ground).
 */
export class EngineAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private roarFilter!: BiquadFilterNode;
  private roarGain!: GainNode;
  private humFilter!: BiquadFilterNode;
  private humGain!: GainNode;
  private whineGain!: GainNode;
  private whine!: OscillatorNode;
  private nodes: AudioScheduledSourceNode[] = [];
  private muted = false;

  start() {
    if (this.ctx) return;
    mixWithOtherAudio(); // don't pause the phone's music
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);

    // Roar: looping brown noise through a lowpass.
    const noise = ctx.createBufferSource();
    noise.buffer = brownNoise(ctx, 4);
    noise.loop = true;
    this.roarFilter = ctx.createBiquadFilter();
    this.roarFilter.type = 'lowpass';
    this.roarFilter.Q.value = 0.7;
    this.roarGain = ctx.createGain();
    noise.connect(this.roarFilter).connect(this.roarGain).connect(this.master);

    // Hum: two slightly detuned saws beating slowly.
    this.humFilter = ctx.createBiquadFilter();
    this.humFilter.type = 'lowpass';
    this.humFilter.frequency.value = 180;
    this.humGain = ctx.createGain();
    this.humFilter.connect(this.humGain).connect(this.master);
    const hums = [68, 69.3].map((f) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.connect(this.humFilter);
      return o;
    });

    // Whine: quiet high sine.
    this.whine = ctx.createOscillator();
    this.whine.frequency.value = 3100;
    this.whineGain = ctx.createGain();
    this.whineGain.gain.value = 0;
    this.whine.connect(this.whineGain).connect(this.master);

    this.nodes = [noise, ...hums, this.whine];
    this.nodes.forEach((n) => n.start());
    this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9, ctx.currentTime, 1.2);
  }

  /** Update the mix (call a few times a second). */
  set(gsKt: number, mode: CamMode, distanceKm: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const speed = Math.min(1, gsKt / 480);
    const far = mode === 'ground' ? Math.max(0.03, 1 / (1 + distanceKm * 0.35)) : 1;
    const cabin = mode === 'window';
    this.roarFilter.frequency.setTargetAtTime((cabin ? 260 : 420) + speed * (cabin ? 260 : 700), t, 0.4);
    this.roarGain.gain.setTargetAtTime((cabin ? 0.55 : 0.4) * far, t, 0.4);
    this.humGain.gain.setTargetAtTime((cabin ? 0.07 : 0.035) * far, t, 0.4);
    this.whineGain.gain.setTargetAtTime(mode === 'chase' || mode === 'orbit' ? 0.004 * speed : 0, t, 0.4);
    this.whine.frequency.setTargetAtTime(2600 + speed * 900, t, 0.6);
  }

  /** Soft two-tone cabin chime (for narration). */
  chime() {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    [880, 659.25].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      const at = ctx.currentTime + i * 0.38;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.12, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 1.1);
      o.connect(g).connect(ctx.destination);
      o.start(at);
      o.stop(at + 1.2);
    });
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.25);
  }

  /** Browsers pause audio in background tabs; resume when we come back. */
  resume() {
    void this.ctx?.resume();
  }

  dispose() {
    this.nodes.forEach((n) => {
      try {
        n.stop();
      } catch {
        // already stopped
      }
    });
    void this.ctx?.close();
    this.ctx = null;
  }
}

function brownNoise(ctx: AudioContext, seconds: number) {
  const len = ctx.sampleRate * seconds;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    d[i] = last * 3.5;
  }
  return buf;
}
