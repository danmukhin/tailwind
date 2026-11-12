import { projectPosition } from '@tw/shared';

/** One reported position from the collector. */
export interface FlightSample {
  lat: number;
  lon: number;
  altFt: number;
  track: number;
  gsKt: number;
  vrFpm: number;
  onGround: boolean;
  seenAt: number;
}

/** Where the plane is drawn right now. */
export interface FlightPose {
  lat: number;
  lon: number;
  altM: number;
  altFt: number;
  heading: number;
  /** Degrees, right wing down positive. */
  bank: number;
  /** Degrees, nose up positive. */
  pitch: number;
  gsKt: number;
  vrFpm: number;
  onGround: boolean;
  /** Seconds since the last real position. */
  staleS: number;
}

const FT = 0.3048;
const KT = 0.514444;
const G = 9.81;
const M_PER_DEG = 111_320;
/** Corrections from new data blend in with this time constant (ms). */
const BLEND_MS = 1100;
/** Don't extrapolate forever if updates stop. */
const MAX_PREDICT_S = 45;

const wrap180 = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

/**
 * Turns sparse position reports into smooth 60 fps motion: dead-reckons along the current
 * track and turn rate, and when a new report disagrees with the prediction, eases the error
 * away instead of snapping.
 */
export class FlightTracker {
  private base: FlightSample | null = null;
  private turnRate = 0; // deg/s
  private corr = { n: 0, e: 0, alt: 0, hdg: 0, at: 0 };
  private bank = 0;

  get hasData() {
    return this.base != null;
  }

  update(s: FlightSample, now = Date.now()) {
    const prev = this.base;
    if (prev && s.seenAt <= prev.seenAt) return;
    if (prev) {
      const dt = (s.seenAt - prev.seenAt) / 1000;
      if (dt > 0.5 && dt < 120) {
        const measured = Math.max(-3, Math.min(3, wrap180(s.track - prev.track) / dt));
        this.turnRate = this.turnRate * 0.4 + measured * 0.6;
      }
      // Error between what we were showing and where the new data says we are.
      const before = this.raw(prev, now);
      const after = this.raw(s, now);
      const cosLat = Math.cos((after.lat * Math.PI) / 180);
      const blend = this.blendFactor(now);
      this.corr = {
        n: (before.lat - after.lat) * M_PER_DEG + this.corr.n * blend,
        e: (before.lon - after.lon) * M_PER_DEG * cosLat + this.corr.e * blend,
        alt: before.altM - after.altM + this.corr.alt * blend,
        hdg: wrap180(before.heading - after.heading) + this.corr.hdg * blend,
        at: now,
      };
      // Big jumps (data gap, wrong plane) shouldn't slowly slide across the map.
      if (Math.hypot(this.corr.n, this.corr.e) > 8000) this.corr = { n: 0, e: 0, alt: 0, hdg: 0, at: now };
    }
    this.base = s;
  }

  pose(now = Date.now()): FlightPose | null {
    const b = this.base;
    if (!b) return null;
    const p = this.raw(b, now);
    const k = this.blendFactor(now);
    const cosLat = Math.cos((p.lat * Math.PI) / 180);
    const lat = p.lat + (this.corr.n * k) / M_PER_DEG;
    const lon = p.lon + (this.corr.e * k) / (M_PER_DEG * cosLat);
    const altM = Math.max(0, p.altM + this.corr.alt * k);
    const heading = (p.heading + this.corr.hdg * k + 360) % 360;

    // Coordinated turn: bank = atan(v·ω / g). Eased so it rolls in and out.
    const v = Math.max(b.gsKt, 60) * KT;
    const targetBank = b.onGround ? 0 : Math.max(-30, Math.min(30, (Math.atan((v * this.turnRate * Math.PI) / 180 / G) * 180) / Math.PI));
    this.bank += (targetBank - this.bank) * 0.04;
    const pitch = b.onGround ? 0 : Math.max(-10, Math.min(14, (Math.atan(((b.vrFpm * FT) / 60) / v) * 180) / Math.PI + 2));

    return {
      lat,
      lon,
      altM,
      altFt: altM / FT,
      heading,
      bank: this.bank,
      pitch,
      gsKt: b.gsKt,
      vrFpm: b.vrFpm,
      onGround: b.onGround,
      // Feed clocks can run a few seconds ahead of ours; never report negative age.
      staleS: Math.max(0, (now - b.seenAt) / 1000),
    };
  }

  private blendFactor(now: number) {
    return Math.exp(-(now - this.corr.at) / BLEND_MS);
  }

  /** Dead-reckoned position from one report, following the current turn. */
  private raw(b: FlightSample, now: number) {
    const dt = Math.min(MAX_PREDICT_S, Math.max(0, (now - b.seenAt) / 1000));
    const turn = b.onGround ? 0 : Math.max(-90, Math.min(90, this.turnRate * dt));
    const heading = b.track + turn;
    // Fly the arc's average heading for the distance covered.
    const { lat, lon } = b.gsKt > 1 ? projectPosition(b.lat, b.lon, b.track + turn / 2, b.gsKt, dt) : b;
    const climbM = ((b.vrFpm * FT) / 60) * dt;
    return { lat, lon, altM: Math.max(0, b.altFt * FT + climbM), heading };
  }
}
