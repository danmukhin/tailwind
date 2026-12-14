import gsap from 'gsap';
import type * as THREE from 'three';

/**
 * Live traffic for My Airport (2026-12-13, the user picked "Live traffic"). Every few seconds one of
 * your parked planes goes for a flight: it pushes back from its gate, taxis to the end of the runway,
 * takes off and climbs away off the board; a little later it lands from the same end, rolls out and
 * taxis back into its own gate. One plane flies at a time, so the runway is never shared. It only
 * runs with motion allowed, and gsap pauses with the tab.
 *
 * Planes keep their gate: the panel, tap targets and selection don't move while one is away.
 */

export interface TrafficPlane {
  holder: THREE.Group;
  /** Where it parks: the gate, its heading there, and the middle of its plot (for the apron lane). */
  gate: { x: number; z: number; rot: number };
  plotX: number;
}

interface TrafficOpts {
  /** The planes that could fly right now (parked and not already moving). */
  planes: () => TrafficPlane[];
  /** The runway's level (0 grass strip … 3 lit), for its length. */
  runwayLevel: () => number;
  /** Something moved: draw a frame (and redraw shadows). */
  invalidate: () => void;
  y: number;
}

/** Heading (rotation.y) that points a plane's nose along (dx, dz): at 0 the nose points to -z. */
const heading = (dx: number, dz: number) => Math.atan2(-dx, -dz);

/** The same angle as `to`, moved by whole turns to be closest to `from` (so turns go the short way). */
function near(from: number, to: number) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return from + d;
}

/** Taxi speed in world units a second (sped up, so something is always going on). */
const TAXI = 70;

export class Traffic {
  private next: gsap.core.Tween | null = null;
  private flight: { tl: gsap.core.Timeline; plane: TrafficPlane } | null = null;
  private stopped = false;

  constructor(private opts: TrafficOpts) {
    this.schedule(2.5);
  }

  /** Whether a plane is out flying (so the scene leaves it alone). */
  busy(holder: THREE.Group) {
    return this.flight?.plane.holder === holder;
  }

  /** Stop the plane that's flying, if it's this one, and put it back at its gate (it's being removed or moved). */
  release(holder: THREE.Group) {
    if (this.flight?.plane.holder !== holder) return;
    this.land();
  }

  private schedule(delay: number) {
    if (this.stopped) return;
    this.next = gsap.delayedCall(delay, () => this.launch());
  }

  private launch() {
    const options = this.opts.planes();
    const plane = options[Math.floor(Math.random() * options.length)];
    if (!plane) return this.schedule(4);
    this.flight = { tl: this.fly(plane), plane };
  }

  /** Back at the gate exactly, the flight over, and the next one booked. */
  private land() {
    const f = this.flight;
    if (!f) return;
    f.tl.kill();
    const h = f.plane.holder;
    h.position.set(f.plane.gate.x, this.opts.y, f.plane.gate.z);
    h.rotation.set(0, f.plane.gate.rot, 0);
    h.visible = true;
    this.flight = null;
    this.opts.invalidate();
    this.schedule(3 + Math.random() * 4);
  }

  private fly(plane: TrafficPlane): gsap.core.Timeline {
    const h = plane.holder;
    const { gate } = plane;
    const y0 = this.opts.y;
    const level = this.opts.runwayLevel();
    const L = level === 0 ? 560 : level >= 2 ? 720 : 600;
    const end = L / 2 - 50; // where taxiways meet the runway
    const side = Math.sign(gate.z) || 1; // -1 north of the runway, +1 south
    const laneZ = side * 118; // the apron lane in front of the gates
    const taxiZ = side * 60; // the taxiway along the runway
    const dir = Math.random() < 0.5 ? 1 : -1; // take off toward +x or -x
    const startX = -dir * end;

    h.rotation.order = 'YXZ'; // yaw, then pitch
    const tl = gsap.timeline({ onUpdate: this.opts.invalidate, onComplete: () => this.land() });
    let x = gate.x;
    let z = gate.z;
    let yaw = gate.rot;
    const turn = (dx: number, dz: number, d = 0.5) => {
      yaw = near(yaw, heading(dx, dz));
      tl.to(h.rotation, { y: yaw, duration: d, ease: 'sine.inOut' });
    };
    const roll = (tx: number, tz: number, ease = 'power1.inOut') => {
      const dist = Math.hypot(tx - x, tz - z);
      if (dist < 0.5) return;
      tl.to(h.position, { x: tx, z: tz, duration: Math.max(0.5, dist / TAXI), ease });
      x = tx;
      z = tz;
    };
    /** Turn to face a point, then taxi to it. */
    const taxi = (tx: number, tz: number) => {
      if (Math.hypot(tx - x, tz - z) < 0.5) return;
      turn(tx - x, tz - z);
      roll(tx, tz);
    };

    // Push back: tail first, out of the gate onto the apron lane.
    tl.to(h.position, { z: laneZ, duration: Math.max(0.8, Math.abs(laneZ - z) / (TAXI * 0.4)), ease: 'sine.inOut' }, '+=0.4');
    z = laneZ;
    // Along the lane to the plot's taxiway link, out to the taxiway, to the runway end, onto the runway.
    taxi(plane.plotX, laneZ);
    taxi(plane.plotX, taxiZ);
    taxi(startX, taxiZ);
    taxi(startX, 0);
    turn(dir, 0, 0.6);
    // Take-off roll, rotate, climb away and off the board.
    const liftX = startX + dir * L * 0.55;
    tl.to(h.position, { x: liftX, duration: 3.2, ease: 'power2.in' }, '+=0.6');
    tl.to(h.rotation, { x: 0.16, duration: 0.6, ease: 'sine.out' }, '-=0.5');
    tl.to(h.position, { x: liftX + dir * 620, y: y0 + 150, duration: 4, ease: 'power1.in' });
    tl.set(h, { visible: false });

    // A while later it comes back: in from the same end, down the glide path, flare and touch down.
    const touchX = startX + dir * 40;
    tl.set(h.position, { x: touchX - dir * 680, y: y0 + 130, z: 0 }, '+=4');
    tl.set(h.rotation, { y: heading(dir, 0), x: -0.04 });
    tl.set(h, { visible: true });
    tl.to(h.position, { x: touchX, y: y0, duration: 4.2, ease: 'power1.out' });
    tl.to(h.rotation, { x: 0.08, duration: 0.6, ease: 'sine.inOut' }, '-=0.9');
    tl.to(h.rotation, { x: 0, duration: 0.5, ease: 'sine.out' });
    // Roll out to the far end, off the runway, and taxi home.
    x = touchX;
    z = 0;
    yaw = heading(dir, 0);
    tl.to(h.position, { x: dir * end, duration: 3.4, ease: 'power2.out' }, '-=0.3');
    x = dir * end;
    taxi(x, taxiZ);
    taxi(plane.plotX, taxiZ);
    taxi(plane.plotX, laneZ);
    taxi(gate.x, laneZ);
    // Nose in to the gate.
    turn(0, gate.z - laneZ);
    roll(gate.x, gate.z, 'power2.out');
    turn(-Math.sin(gate.rot), -Math.cos(gate.rot), 0.3);
    return tl;
  }

  dispose() {
    this.stopped = true;
    this.next?.kill();
    if (this.flight) {
      this.flight.tl.kill();
      this.flight = null;
    }
  }
}
