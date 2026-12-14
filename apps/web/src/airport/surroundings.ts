import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { box, C, disposeGroup, mat } from './pieces.ts';

/**
 * The land around My Airport (2026-12-13): trees, a perimeter road with a few cars going round, a
 * fence round the airfield, a pond in a corner, a windsock by the runway and a few low clouds
 * drifting over with soft shadows. One cheap `tick` moves everything; with reduced motion nothing
 * moves at all.
 */

export interface SurroundingsOpts {
  phone: boolean;
  reduceMotion: boolean;
  /** Where the sun is (for the clouds' shadows on the grass). */
  sun: THREE.Vector3;
}

/** The board's half sizes (it is 980 × 660). */
const HALF_W = 490;
const HALF_D = 330;
/** The perimeter road's centre line: a rounded rectangle. */
const ROAD = { a: 468, b: 308, r: 32, w: 11 };
/** The airfield fence: a rectangle inside the road. */
const FENCE = { a: 448, b: 288, h: 4.2 };
/** The pond, in the south-west corner. */
const POND = { x: -402, z: 244, r: 30 };
/** The windsocks, between the runway and the taxiway. */
const SOCKS: [number, number][] = [[-206, 36], [214, -36]];

/** Signed distance from a rounded rectangle centred on the origin (negative inside). */
function sdRoundRect(x: number, z: number, a: number, b: number, r: number) {
  const qx = Math.abs(x) - (a - r);
  const qz = Math.abs(z) - (b - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
}

/** Whether a tree may stand here: off the plots, runway, road, fence, pond and windsocks. */
function treeSpot(x: number, z: number) {
  const outsidePlots = Math.abs(z) > 258 || Math.abs(x) > 345;
  if (!outsidePlots || Math.abs(z) < 40) return false;
  if (Math.abs(x) > HALF_W - 10 || Math.abs(z) > HALF_D - 10) return false;
  if (Math.abs(sdRoundRect(x, z, ROAD.a, ROAD.b, ROAD.r)) < ROAD.w / 2 + 7) return false;
  if (Math.abs(sdRoundRect(x, z, FENCE.a, FENCE.b, 0)) < 5) return false;
  if (Math.hypot(x - POND.x, (z - POND.z) * 1.25) < POND.r * 1.5 + 8) return false;
  return true;
}

/** A point on the road's centre line at distance s, pushed `off` outward, with its heading. */
class RoadPath {
  private segs: { len: number; at: (t: number) => [number, number, number, number] }[] = [];
  readonly length: number;
  constructor(a: number, b: number, r: number) {
    const line = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const tx = (x1 - x0) / len;
      const tz = (z1 - z0) / len;
      this.segs.push({ len, at: (t) => [x0 + tx * t, z0 + tz * t, tx, tz] });
    };
    // Corners turn clockwise seen from above (angles in x, z).
    const arc = (cx: number, cz: number, from: number) => {
      this.segs.push({
        len: (Math.PI / 2) * r,
        at: (t) => {
          const th = from - t / r;
          return [cx + r * Math.cos(th), cz + r * Math.sin(th), Math.sin(th), -Math.cos(th)];
        },
      });
    };
    line(-(a - r), b, a - r, b);
    arc(a - r, b - r, Math.PI / 2);
    line(a, b - r, a, -(b - r));
    arc(a - r, -(b - r), 0);
    line(a - r, -b, -(a - r), -b);
    arc(-(a - r), -(b - r), -Math.PI / 2);
    line(-a, -(b - r), -a, b - r);
    arc(-(a - r), b - r, -Math.PI);
    this.length = this.segs.reduce((s, x) => s + x.len, 0);
  }
  at(s: number, off = 0) {
    let d = ((s % this.length) + this.length) % this.length;
    for (const seg of this.segs) {
      if (d <= seg.len) {
        const [x, z, tx, tz] = seg.at(d);
        // Outward is the heading turned a quarter: (-tz, tx).
        return { x: x - tz * off, z: z + tx * off, heading: Math.atan2(tx, tz) };
      }
      d -= seg.len;
    }
    return { x: 0, z: 0, heading: 0 };
  }
}

interface Car {
  obj: THREE.Object3D;
  s: number;
  dir: 1 | -1;
}

interface Cloud {
  obj: THREE.Mesh;
  shadow: THREE.Mesh;
  x: number;
  z: number;
  y: number;
  speed: number;
  size: number;
  /** 0–1: how much the camera's view lets it show (faded when it's in the way). */
  seen: number;
}

const CAR_COLORS = [C.wall, C.ink, C.jade, C.roof, C.roofDark, C.red, C.steel, C.wallShade];

export class Surroundings {
  readonly group = new THREE.Group();
  /** Whether `tick` moves anything (not with reduced motion). */
  readonly animated: boolean;
  private road = new RoadPath(ROAD.a, ROAD.b, ROAD.r);
  private cars: Car[] = [];
  private clouds: Cloud[] = [];
  private socks: THREE.Object3D[] = [];
  private t = 0;
  private fill = 0.6;
  private own: { dispose(): void }[] = [];
  private shadowDir: THREE.Vector2;

  constructor(opts: SurroundingsOpts) {
    this.animated = !opts.reduceMotion;
    const s = opts.sun.clone().normalize();
    // A cloud at height y throws its shadow this far along x and z per unit of height.
    this.shadowDir = new THREE.Vector2(-s.x / s.y, -s.z / s.y);

    this.addTrees();
    this.addRoad(opts.phone ? 5 : 10);
    this.addFence();
    this.addPond();
    SOCKS.forEach(([x, z]) => this.addWindsock(x, z));
    this.addClouds(opts.phone ? 2 : 4);
    this.tick(0);
  }

  /** How full the car parks look, 0–1 (a hook for later; nothing changes yet). */
  setCarParkFill(f: number) {
    this.fill = THREE.MathUtils.clamp(f, 0, 1);
  }

  get carParkFill() {
    return this.fill;
  }

  /** Move everything on by dt seconds. */
  tick(dt: number) {
    this.t += dt;
    const lane = ROAD.w / 4;
    for (const c of this.cars) {
      c.s += dt * (c.dir > 0 ? 17 : 15) * c.dir;
      const p = this.road.at(c.s, c.dir > 0 ? lane : -lane);
      c.obj.position.set(p.x, 0.3, p.z);
      c.obj.rotation.y = p.heading + (c.dir > 0 ? 0 : Math.PI);
    }
    const wrap = 620;
    for (const k of this.clouds) {
      k.x += k.speed * dt;
      if (k.x > wrap) k.x -= 2 * wrap;
      k.obj.position.set(k.x, k.y, k.z);
      // Fade in and out over the board's ends, so a cloud never hangs in the empty sky past it.
      const edge = THREE.MathUtils.clamp((HALF_W + 40 - Math.abs(k.x)) / 170, 0, 1);
      (k.obj.material as THREE.MeshStandardMaterial).opacity = 0.82 * edge * k.seen;
      const sx = k.x + this.shadowDir.x * k.y;
      const sz = k.z + this.shadowDir.y * k.y;
      k.shadow.position.set(sx, 0.5, sz);
      // Only on the board: fade the shadow as it reaches the edge.
      const onBoard = Math.min(HALF_W - Math.abs(sx), HALF_D - Math.abs(sz)) / (k.size * 0.8);
      (k.shadow.material as THREE.MeshBasicMaterial).opacity = 0.13 * edge * THREE.MathUtils.clamp(onBoard, 0, 1);
    }
    this.socks.forEach((sock, i) => {
      sock.rotation.y = 0.35 + Math.sin(this.t * 0.6 + i * 2) * 0.18 + Math.sin(this.t * 1.7 + i) * 0.05;
      sock.rotation.z = -0.08 + Math.sin(this.t * 1.1 + i) * 0.05;
    });
  }

  /**
   * Fade any cloud that sits between the camera and what it's looking at, so it never hides the
   * airport. Cheap (a few clouds); call before each render. Returns whether anything changed.
   */
  view(camera: THREE.Vector3, target: THREE.Vector3) {
    let changed = false;
    const seg = new THREE.Line3(camera, target);
    const p = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (const k of this.clouds) {
      c.set(k.x, k.y, k.z);
      seg.closestPointToPoint(c, true, p);
      const off = p.distanceTo(c) / (k.size * 1.3);
      const near = c.distanceTo(camera) / 220;
      // Where the line of sight through the cloud meets the ground: off the board, the cloud would
      // hang in the empty sky past it, so it fades right out.
      const k0 = camera.y / Math.max(1, camera.y - k.y);
      const gx = camera.x + (k.x - camera.x) * k0;
      const gz = camera.z + (k.z - camera.z) * k0;
      const sky = k.y >= camera.y ? 0 : THREE.MathUtils.clamp(Math.min(HALF_W - Math.abs(gx), HALF_D - Math.abs(gz)) / 90, 0, 1);
      const seen = THREE.MathUtils.clamp(0.2 + Math.min(off, near) * 0.8, 0.2, 1) * sky;
      if (Math.abs(seen - k.seen) > 0.01) {
        k.seen = seen;
        changed = true;
      }
    }
    if (changed) this.tick(0);
    return changed;
  }

  dispose() {
    disposeGroup(this.group);
    this.own.forEach((x) => x.dispose());
    this.own = [];
  }

  // ── Pieces ──

  private addTrees() {
    let seed = 11;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    const spots: [number, number][] = [];
    for (let tries = 0; spots.length < 96 && tries < 5000; tries++) {
      const x = (rnd() - 0.5) * 2 * HALF_W;
      const z = (rnd() - 0.5) * 2 * HALF_D;
      if (treeSpot(x, z)) spots.push([x, z]);
    }
    // Pines and round trees, a few in each clump.
    const cone = new THREE.ConeGeometry(7, 18, 7);
    cone.translate(0, 12, 0);
    const ball = new THREE.IcosahedronGeometry(8, 0);
    ball.scale(1, 0.85, 1);
    ball.translate(0, 10, 0);
    const trunk = new THREE.CylinderGeometry(1.2, 1.2, 4, 6);
    trunk.translate(0, 2, 0);
    const pines = spots.filter((_, i) => i % 3 !== 1);
    const rounds = spots.filter((_, i) => i % 3 === 1);
    const pineMesh = new THREE.InstancedMesh(cone, mat(C.tree, { flatShading: true }), pines.length);
    const roundMesh = new THREE.InstancedMesh(ball, mat(C.treeLight, { flatShading: true }), rounds.length);
    const trunks = new THREE.InstancedMesh(trunk, mat(C.trunk), spots.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const place = (list: [number, number][], into: THREE.InstancedMesh, offset: number) =>
      list.forEach(([x, z], i) => {
        const s = 0.65 + rnd() * 0.6;
        q.setFromAxisAngle(v.set(0, 1, 0), rnd() * Math.PI);
        m.compose(v.set(x, 0, z), q, new THREE.Vector3(s, s * (0.9 + rnd() * 0.25), s));
        into.setMatrixAt(i, m);
        trunks.setMatrixAt(offset + i, m);
      });
    place(pines, pineMesh, 0);
    place(rounds, roundMesh, pines.length);
    for (const t of [pineMesh, roundMesh, trunks]) {
      t.castShadow = true;
      t.receiveShadow = true;
    }
    this.group.add(pineMesh, roundMesh, trunks);
  }

  private addRoad(carCount: number) {
    const { a, b, r, w } = ROAD;
    const road = mat(C.tarmac);
    const flat = (o: THREE.Mesh) => ((o.castShadow = false), (o.receiveShadow = true), o);
    // Straights, then a quarter ring at each corner.
    this.group.add(
      flat(box(2 * (a - r), 0.3, w, road, 0, 0, b)),
      flat(box(2 * (a - r), 0.3, w, road, 0, 0, -b)),
      flat(box(w, 0.3, 2 * (b - r), road, a, 0, 0)),
      flat(box(w, 0.3, 2 * (b - r), road, -a, 0, 0)),
    );
    for (const [cx, cz, from] of [[a - r, b - r, 0], [a - r, -(b - r), -Math.PI / 2], [-(a - r), -(b - r), -Math.PI], [-(a - r), b - r, Math.PI / 2]] as const) {
      // The ring's own angle θ lands at world (cos θ, -sin θ) once laid flat.
      const ring = new THREE.Mesh(new THREE.RingGeometry(r - w / 2, r + w / 2, 10, 1, -(from + Math.PI / 2), Math.PI / 2), road);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(cx, 0.3, cz);
      this.group.add(flat(ring));
    }
    // A dashed centre line and soft verges.
    const dash = new THREE.BoxGeometry(0.5, 0.06, 4);
    const n = Math.floor(this.road.length / 12);
    const dashes = new THREE.InstancedMesh(dash, mat(C.wall), n);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < n; i++) {
      const p = this.road.at(i * 12);
      m.compose(new THREE.Vector3(p.x, 0.33, p.z), q.setFromAxisAngle(up, p.heading), new THREE.Vector3(1, 1, 1));
      dashes.setMatrixAt(i, m);
    }
    dashes.receiveShadow = true;
    this.group.add(dashes);

    // Cars both ways round, spaced out.
    let seed = 5;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    for (let i = 0; i < carCount; i++) {
      const c = new THREE.Group();
      const color = CAR_COLORS[i % CAR_COLORS.length]!;
      const body = box(2.4, 1.1, 4.8, color, 0, 0.35, 0);
      const cabin = box(2.1, 0.85, 2.6, mat(C.glass, { roughness: 0.15, metalness: 0.35 }), 0, 1.45, -0.3);
      const roof = box(2.12, 0.14, 2.3, color, 0, 2.28, -0.3);
      for (const o of [body, cabin, roof]) o.castShadow = false;
      c.add(body, cabin, roof);
      const dir: 1 | -1 = i % 2 ? -1 : 1;
      this.cars.push({ obj: c, s: (i / carCount) * this.road.length + rnd() * 60, dir });
      this.group.add(c);
    }
  }

  private addFence() {
    const { a, b, h } = FENCE;
    const net = mat(C.roofDark, { transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false });
    const rail = mat(C.steel);
    for (const [len, x, z, rot] of [[2 * a, 0, b, 0], [2 * a, 0, -b, 0], [2 * b, a, 0, Math.PI / 2], [2 * b, -a, 0, Math.PI / 2]] as const) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(len, h), net);
      panel.position.set(x, h / 2 + 0.2, z);
      panel.rotation.y = rot;
      const top = box(len, 0.25, 0.25, rail, 0, h, 0);
      top.position.set(x, h + 0.1, z);
      top.rotation.y = rot;
      top.castShadow = false;
      this.group.add(panel, top);
    }
    // Posts every 14 or so.
    const posts: [number, number][] = [];
    const nx = Math.round((2 * a) / 14);
    const nz = Math.round((2 * b) / 14);
    for (let i = 0; i <= nx; i++) for (const z of [-b, b]) posts.push([-a + (i * 2 * a) / nx, z]);
    for (let i = 1; i < nz; i++) for (const x of [-a, a]) posts.push([x, -b + (i * 2 * b) / nz]);
    const post = new THREE.BoxGeometry(0.5, h + 0.6, 0.5);
    post.translate(0, (h + 0.6) / 2, 0);
    const im = new THREE.InstancedMesh(post, rail, posts.length);
    const m = new THREE.Matrix4();
    posts.forEach(([x, z], i) => im.setMatrixAt(i, m.makeTranslation(x, 0, z)));
    im.castShadow = true;
    this.group.add(im);
  }

  private addPond() {
    const { x, z, r } = POND;
    const blob = (k: number) => {
      const pts: THREE.Vector2[] = [];
      for (let i = 0; i < 48; i++) {
        const th = (i / 48) * Math.PI * 2;
        const rr = r * k * (1 + 0.16 * Math.sin(2 * th + 1) + 0.09 * Math.sin(3 * th + 2.4));
        pts.push(new THREE.Vector2(Math.cos(th) * rr * 1.35, Math.sin(th) * rr));
      }
      const geo = new THREE.ShapeGeometry(new THREE.Shape(pts));
      geo.rotateX(-Math.PI / 2);
      return geo;
    };
    const bank = new THREE.Mesh(blob(1.16), mat(C.grassDark));
    bank.position.set(x, 0.12, z);
    const water = new THREE.Mesh(blob(1), mat(C.water, { roughness: 0.12, metalness: 0.15 }));
    water.position.set(x, 0.22, z);
    bank.receiveShadow = water.receiveShadow = true;
    this.group.add(bank, water);
    // Reeds at one end, lily pads on the water.
    const reeds = new THREE.ConeGeometry(0.5, 5, 4);
    reeds.translate(0, 2.5, 0);
    const spots: [number, number][] = [];
    for (let i = 0; i < 22; i++) {
      const th = 2.3 + (i / 22) * 1.5;
      const rr = r * (1.02 + (i % 3) * 0.05);
      spots.push([x + Math.cos(th) * rr * 1.35, z + Math.sin(th) * rr]);
    }
    const im = new THREE.InstancedMesh(reeds, mat(C.tree), spots.length);
    const m = new THREE.Matrix4();
    spots.forEach(([px, pz], i) => {
      const s = 0.7 + ((i * 37) % 10) / 20;
      im.setMatrixAt(i, m.makeScale(s, s, s).setPosition(px, 0, pz));
    });
    this.group.add(im);
    for (const [dx, dz, s] of [[10, -6, 2.4], [16, 2, 1.8], [-6, 10, 2.1], [4, 12, 1.5]] as const) {
      const pad = new THREE.Mesh(new THREE.CircleGeometry(s, 9, 0.4, Math.PI * 1.8), mat(C.jade, { roughness: 0.6 }));
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(x + dx, 0.32, z + dz);
      this.group.add(pad);
    }
  }

  private addWindsock(x: number, z: number) {
    const pole = box(0.5, 13, 0.5, C.wall, x, 0, z);
    const ring = new THREE.Mesh(new THREE.RingGeometry(5.6, 6.4, 24), mat(C.wall));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.12, z);
    // The sock: five tapering bands, red and white, pointing along its local +x.
    const sock = new THREE.Group();
    sock.position.set(x, 13, z);
    const len = 1.5;
    for (let k = 0; k < 5; k++) {
      const r0 = 1.2 - k * 0.15;
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(r0 - 0.15, r0, len, 10, 1, true), mat(k % 2 ? C.wall : C.red, { side: THREE.DoubleSide }));
      seg.rotation.z = -Math.PI / 2;
      seg.position.x = 0.4 + len / 2 + k * len;
      // No shadow: shadows only redraw when the buildings change, and the sock keeps moving.
      sock.add(seg);
    }
    this.group.add(pole, ring, sock);
    this.socks.push(sock);
  }

  private addClouds(n: number) {
    // A soft round shadow, shared by every cloud.
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.6)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    this.own.push(tex);
    const plane = new THREE.PlaneGeometry(1, 1);
    plane.rotateX(-Math.PI / 2);
    this.own.push(plane);

    let seed = 3;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    const lanes = [-250, 90, 300, -60];
    for (let i = 0; i < n; i++) {
      const puffs: THREE.BufferGeometry[] = [];
      const count = 5 + Math.floor(rnd() * 3);
      const size = 34 + rnd() * 18;
      for (let k = 0; k < count; k++) {
        const r = 9 + rnd() * 8 * (1 - Math.abs(k - count / 2) / count);
        const puff = new THREE.IcosahedronGeometry(r, 1);
        puff.translate((k / (count - 1) - 0.5) * size * 1.3, rnd() * 4, (rnd() - 0.5) * 14);
        puffs.push(puff);
      }
      const geo = mergeGeometries(puffs, false)!;
      puffs.forEach((p) => p.dispose());
      geo.scale(1, 0.62, 1);
      const material = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 1, flatShading: true, transparent: true, opacity: 0.88, depthWrite: false });
      this.own.push(material);
      const obj = new THREE.Mesh(geo, material);
      obj.renderOrder = 2;
      const shadowMat = new THREE.MeshBasicMaterial({ color: C.ink, map: tex, transparent: true, opacity: 0.13, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      this.own.push(shadowMat);
      const shadow = new THREE.Mesh(plane, shadowMat);
      shadow.scale.set(size * 2.4, 1, size * 1.5);
      shadow.renderOrder = 1;
      this.group.add(obj, shadow);
      this.clouds.push({ obj, shadow, x: -560 + (i / n) * 1120 + rnd() * 100, z: lanes[i % lanes.length]!, y: 150 + rnd() * 40, speed: 5 + rnd() * 3, size, seen: 1 });
    }
  }
}
