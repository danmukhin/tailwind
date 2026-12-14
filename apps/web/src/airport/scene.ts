import { airportSpots, planeShapeFor, runwayLevel, RUNWAY_PLOT, type AirportState, type GateKind, type ParkedPlane, type PieceId } from '@tw/shared';
import gsap from 'gsap';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { brandFor, liveryFor } from '../ride/liveries.ts';
import { buildPlane, sizeForType, type PlaneModel } from '../ride/planeModel.ts';
import { box, buildPiece, C, disposeGroup, disposeMaterials, emptyPlot, mat, mergeByMaterial, PLANE_SCALE, PLOT_D, PLOT_POS, PLOT_W, spotLocal } from './pieces.ts';
import { Surroundings } from './surroundings.ts';
import { Traffic } from './traffic.ts';

/**
 * My Airport's 3D diorama (2026-12-13): a board with grass, the runway across the middle, eight
 * plots around it, and your caught planes at the gates in their airline's paint. Spin, tilt and zoom
 * with OrbitControls; tap a plot, the runway or a gate. It only draws when something moves. Parked
 * planes take turns flying a round trip from their gate (traffic.ts).
 */

export type AirportPick = { kind: 'plot'; plot: string } | { kind: 'spot'; spot: string };

const BOARD_W = 980;
const BOARD_D = 660;
const APRON_Y = 0.5;

/** The footprint of a parked plane of each gate kind (for the empty-gate mark and the tap target). */
const FOOT: Record<GateKind, number> = { narrowbody: 26, regional: 21, widebody: 42, cargo: 42, any: 42 };

interface PlaneEntry {
  catchId: number;
  holder: THREE.Group;
  model: PlaneModel;
  /** Its gate in the world, and the middle of its plot (for traffic). */
  gate: { x: number; z: number; rot: number };
  plotX: number;
}

export class AirportScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 5, 6000);
  private controls: OrbitControls;
  private dirty = true;
  private raf = 0;
  private ro: ResizeObserver;
  private env: THREE.Texture;
  private sized = false;

  private plots = new Map<string, { key: string; group: THREE.Group }>();
  private runway: { key: string; group: THREE.Group } | null = null;
  private spots = new THREE.Group();
  private planes = new Map<string, PlaneEntry>();
  private planeLayer = new THREE.Group();
  private hits: THREE.Object3D[] = [];
  private selection: THREE.Group | null = null;
  private static: THREE.Object3D[] = [];
  private hitMat = new THREE.MeshBasicMaterial({ visible: false });
  private surroundings: Surroundings;
  private traffic: Traffic | null = null;
  private runwayLevelNow = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    private onPick: (p: AirportPick) => void,
    private opts: { phone: boolean; reduceMotion: boolean },
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, opts.phone ? 1.75 : 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Shadows are redrawn only when something casting one changes (see `dirty`), not for the
    // cars and clouds going by or the camera moving.
    this.renderer.shadowMap.autoUpdate = false;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.env = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    pmrem.dispose();
    this.scene.environment = this.env;
    this.scene.environmentIntensity = 0.3;

    this.scene.add(new THREE.HemisphereLight('#ffffff', C.grass, 0.55));
    const sun = new THREE.DirectionalLight('#ffffff', 1.5);
    sun.position.set(-320, 620, 260);
    sun.castShadow = true;
    const size = opts.phone ? 1024 : 2048;
    sun.shadow.mapSize.set(size, size);
    Object.assign(sun.shadow.camera, { left: -540, right: 540, top: 380, bottom: -380, near: 50, far: 1600 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.6;
    this.scene.add(sun);

    this.addBoard();
    this.surroundings = new Surroundings({ ...opts, sun: sun.position });
    this.scene.add(this.surroundings.group);
    this.scene.add(this.spots, this.planeLayer);

    // Tap targets for each plot and the runway (invisible).
    const hitMat = this.hitMat;
    for (const [plot, p] of Object.entries(PLOT_POS)) {
      const hit = new THREE.Mesh(new THREE.BoxGeometry(PLOT_W, 2, PLOT_D), hitMat);
      hit.position.set(p.x, 0.5, p.z);
      hit.userData.pick = { kind: 'plot', plot } satisfies AirportPick;
      this.scene.add(hit);
      this.hits.push(hit);
      this.static.push(hit);
    }
    const rwHit = new THREE.Mesh(new THREE.BoxGeometry(760, 2, 60), hitMat);
    rwHit.position.y = 0.5;
    rwHit.userData.pick = { kind: 'plot', plot: RUNWAY_PLOT } satisfies AirportPick;
    this.scene.add(rwHit);
    this.hits.push(rwHit);
    this.static.push(rwHit);

    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, {
      enableDamping: true,
      dampingFactor: 0.08,
      minPolarAngle: 0.2,
      maxPolarAngle: 1.22,
      screenSpacePanning: false,
      zoomSpeed: 0.9,
      zoomToCursor: true,
    });
    this.controls.addEventListener('change', () => {
      // Keep the airport in view.
      const t = this.controls.target;
      t.x = THREE.MathUtils.clamp(t.x, -420, 420);
      t.z = THREE.MathUtils.clamp(t.z, -280, 280);
      t.y = 0;
      this.dirty = true;
    });

    if (!opts.reduceMotion) {
      this.traffic = new Traffic({
        // The entries themselves, so a gate that moves mid-flight is where the plane comes home to.
        planes: () => [...this.planes.values()].filter((e) => !gsap.isTweening(e.holder.position)),
        runwayLevel: () => this.runwayLevelNow,
        invalidate: this.invalidate,
        y: APRON_Y,
      });
    }

    this.bindPointer();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas);
    this.resize();

    // The cars, clouds and windsocks move on one shared tick at ~30 fps, only while the tab is
    // visible (and not at all with reduced motion); anything else draws only when it changes.
    const step = 1 / 30;
    let last = performance.now();
    let acc = 0;
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      const moved = this.controls.update();
      let ambient = false;
      if (this.surroundings.animated && !document.hidden) {
        acc += dt;
        if (acc >= step) {
          this.surroundings.tick(acc);
          acc = 0;
          ambient = true;
        }
      }
      if (moved || this.dirty || ambient) {
        this.surroundings.view(this.camera.position, this.controls.target);
        if (this.dirty) this.renderer.shadowMap.needsUpdate = true;
        this.dirty = false;
        this.renderer.render(this.scene, this.camera);
      }
    };
    this.raf = requestAnimationFrame(loop);
  }

  private invalidate = () => {
    this.dirty = true;
  };

  /** The board: grass on top and ink sides (trees and the rest are in surroundings.ts). */
  private addBoard() {
    const geo = new THREE.BoxGeometry(BOARD_W, 14, BOARD_D);
    const side = mat(C.board);
    const board = new THREE.Mesh(geo, [side, side, mat(C.grass), side, side, side]);
    board.position.y = -7;
    board.receiveShadow = true;
    this.scene.add(board);
    this.static.push(board);
  }

  /** How full the car parks look, 0–1 (a hook for later). */
  setCarParkFill(f: number) {
    this.surroundings.setCarParkFill(f);
  }

  private resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (!this.sized) {
      this.sized = true;
      this.frame();
    }
    this.dirty = true;
  }

  /** Start with the whole airport in view: from the south on a wide screen, from the side on a phone. */
  private frame() {
    const portrait = this.camera.aspect < 1;
    // Frame the plots; the trees at the edge can run off.
    const halfW = portrait ? 250 : 330;
    const vfov = THREE.MathUtils.degToRad(this.camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * this.camera.aspect);
    const d = Math.max(halfW / Math.tan(hfov / 2), (portrait ? 330 : 200) / Math.tan(vfov / 2));
    const elev = THREE.MathUtils.degToRad(portrait ? 40 : 32);
    const az = portrait ? Math.PI / 2 : 0;
    this.camera.position.set(Math.sin(az) * Math.cos(elev) * d, Math.sin(elev) * d, Math.cos(az) * Math.cos(elev) * d);
    this.controls.target.set(0, 0, 0);
    this.controls.minDistance = 140;
    this.controls.maxDistance = d * 1.8;
    this.controls.update();
  }

  // ── Picking ──
  private bindPointer() {
    const ray = new THREE.Raycaster();
    const v = new THREE.Vector2();
    let down: { x: number; y: number; t: number } | null = null;
    const pickAt = (e: PointerEvent): AirportPick | null => {
      const r = this.canvas.getBoundingClientRect();
      v.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(v, this.camera);
      const hit = ray.intersectObjects(this.hits, false)[0];
      return (hit?.object.userData.pick as AirportPick | undefined) ?? null;
    };
    this.canvas.addEventListener('pointerdown', (e) => {
      down = { x: e.clientX, y: e.clientY, t: performance.now() };
    });
    this.canvas.addEventListener('pointerup', (e) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const quick = performance.now() - down.t < 600;
      down = null;
      if (moved > 7 || !quick) return;
      const p = pickAt(e);
      if (p) this.onPick(p);
    });
    let pending = false;
    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || pending || e.buttons) return;
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        this.canvas.style.cursor = pickAt(e) ? 'pointer' : '';
      });
    });
  }

  // ── State ──
  /**
   * Show an airport. `animate`: the plot just built (it rises out of the ground) and the spot just
   * filled (its plane taxis in from the runway).
   */
  update(state: Pick<AirportState, 'builds' | 'parked'>, animate: { plot?: string; spot?: string } = {}) {
    const motion = !this.opts.reduceMotion;

    // The runway.
    const rl = runwayLevel(state.builds);
    this.runwayLevelNow = rl;
    if (this.runway?.key !== String(rl)) {
      if (this.runway) {
        this.scene.remove(this.runway.group);
        disposeGroup(this.runway.group);
      }
      const group = buildRunway(rl);
      this.scene.add(group);
      this.runway = { key: String(rl), group };
      if (motion && animate.plot === RUNWAY_PLOT) rise(group, this.invalidate, 0.5);
    }

    // The plots.
    for (const [plot, pos] of Object.entries(PLOT_POS)) {
      const b = state.builds.find((x) => x.plot === plot);
      const key = b ? `${b.piece}:${b.level}` : 'empty';
      const have = this.plots.get(plot);
      if (have?.key === key) continue;
      if (have) {
        this.scene.remove(have.group);
        disposeGroup(have.group);
      }
      const group = b ? buildPiece(b.piece, b.level) : emptyPlot();
      group.position.set(pos.x, 0, pos.z);
      group.rotation.y = pos.rot;
      this.scene.add(group);
      this.plots.set(plot, { key, group });
      if (motion && animate.plot === plot && b) rise(group, this.invalidate, 0.75);
    }

    // Gates: an empty one shows a soft jade footprint; each has a tap target.
    this.spots.children.slice().forEach((o) => {
      this.spots.remove(o);
      disposeGroup(o);
    });
    this.hits = this.hits.filter((h) => this.static.includes(h));
    const parkedAt = new Map(state.parked.map((p) => [p.spot, p]));
    const foot = mat(C.jade, { transparent: true, opacity: 0.18 });
    const hitMat = this.hitMat;
    for (const s of airportSpots(state.builds)) {
      const b = state.builds.find((x) => x.plot === s.plot)!;
      const n = airportSpots(state.builds).filter((x) => x.plot === s.plot).length;
      const w = this.spotWorld(s.plot, b.piece, s.index, n);
      const f = FOOT[s.kind];
      if (!parkedAt.has(s.spot)) {
        const mark = box(f, 0.2, f, foot, w.x, APRON_Y, w.z);
        mark.castShadow = false;
        this.spots.add(mark);
      }
      const hit = new THREE.Mesh(new THREE.BoxGeometry(f + 4, 14, f + 4), hitMat);
      hit.position.set(w.x, 7, w.z);
      hit.userData.pick = { kind: 'spot', spot: s.spot } satisfies AirportPick;
      this.spots.add(hit);
      this.hits.push(hit);
    }

    // Planes.
    for (const [spot, entry] of this.planes) {
      if (parkedAt.get(spot)?.catchId === entry.catchId) continue;
      this.traffic?.release(entry.holder);
      gsap.killTweensOf([entry.holder.position, entry.holder.rotation]);
      this.planeLayer.remove(entry.holder);
      entry.model.dispose();
      this.planes.delete(spot);
    }
    for (const p of state.parked) {
      const [plot, idx] = p.spot.split(':');
      const b = state.builds.find((x) => x.plot === plot);
      if (!b || !plot) continue;
      const n = airportSpots(state.builds).filter((x) => x.plot === plot).length;
      const w = this.spotWorld(plot, b.piece, Number(idx), n);
      const have = this.planes.get(p.spot);
      if (have) {
        // An upgrade can move its gate: follow it (a plane out flying comes home to the new spot).
        if (have.gate.x !== w.x || have.gate.z !== w.z) {
          have.gate = w;
          if (!this.traffic?.busy(have.holder) && !gsap.isTweening(have.holder.position)) have.holder.position.set(w.x, APRON_Y, w.z);
        }
        continue;
      }
      const entry = makePlane(p, w, PLOT_POS[plot]!.x);
      entry.holder.position.set(w.x, APRON_Y, w.z);
      entry.holder.rotation.y = w.rot;
      this.planeLayer.add(entry.holder);
      this.planes.set(p.spot, entry);
      if (motion && animate.spot === p.spot) this.taxiIn(entry.holder, w);
    }

    if (this.selection) this.select(this.selectionPick);
    this.dirty = true;
  }

  private spotWorld(plot: string, piece: PieceId, index: number, n: number) {
    const pos = PLOT_POS[plot]!;
    const l = spotLocal(piece, index, n);
    const flip = pos.rot ? -1 : 1;
    // Planes park nose toward the building: -z on north plots, +z on south ones (heading -π there).
    return { x: pos.x + l.x * flip, z: pos.z + l.z * flip, rot: pos.rot ? -Math.PI : 0 };
  }

  /** The plane rolls down the runway, turns, and pulls into its gate. */
  private taxiIn(holder: THREE.Group, to: { x: number; z: number; rot: number }) {
    const start = -360;
    holder.position.set(start, APRON_Y, 0);
    holder.rotation.y = -Math.PI / 2;
    const tl = gsap.timeline({ onUpdate: this.invalidate });
    tl.to(holder.position, { x: to.x, duration: Math.min(2.4, 0.6 + Math.abs(to.x - start) / 330), ease: 'power2.inOut' })
      .to(holder.rotation, { y: to.rot, duration: 0.45, ease: 'sine.inOut' }, '-=0.15')
      .to(holder.position, { z: to.z, duration: 1.1, ease: 'power2.out' }, '-=0.25');
  }

  private selectionPick: AirportPick | null = null;

  /** Outline what's selected in jade (a plot, the runway or a gate), or nothing. */
  select(pick: AirportPick | null) {
    this.selectionPick = pick;
    if (this.selection) {
      this.scene.remove(this.selection);
      disposeGroup(this.selection);
      this.selection = null;
    }
    if (!pick) {
      this.dirty = true;
      return;
    }
    let cx = 0;
    let cz = 0;
    let w = 0;
    let d = 0;
    if (pick.kind === 'plot' && pick.plot === RUNWAY_PLOT) {
      w = 740;
      d = 50;
    } else if (pick.kind === 'plot') {
      const p = PLOT_POS[pick.plot]!;
      [cx, cz, w, d] = [p.x, p.z, PLOT_W, PLOT_D];
    } else {
      const hit = this.hits.find((h) => (h.userData.pick as AirportPick).kind === 'spot' && (h.userData.pick as { spot: string }).spot === pick.spot);
      if (!hit) return;
      const g = (hit as THREE.Mesh).geometry as THREE.BoxGeometry;
      [cx, cz, w, d] = [hit.position.x, hit.position.z, g.parameters.width + 2, g.parameters.depth + 2];
    }
    const t = 1.6;
    const m = mat(C.jade);
    const g = new THREE.Group();
    g.add(box(w, 0.6, t, m, cx, 0.6, cz - d / 2), box(w, 0.6, t, m, cx, 0.6, cz + d / 2), box(t, 0.6, d, m, cx - w / 2, 0.6, cz), box(t, 0.6, d, m, cx + w / 2, 0.6, cz));
    g.children.forEach((c) => ((c as THREE.Mesh).castShadow = false));
    this.selection = g;
    this.scene.add(g);
    this.dirty = true;
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.traffic?.dispose();
    this.ro.disconnect();
    this.controls.dispose();
    for (const e of this.planes.values()) {
      gsap.killTweensOf([e.holder.position, e.holder.rotation]);
      e.model.dispose();
    }
    for (const p of this.plots.values()) {
      gsap.killTweensOf(p.group.scale);
      disposeGroup(p.group);
    }
    if (this.runway) disposeGroup(this.runway.group);
    disposeGroup(this.spots);
    if (this.selection) disposeGroup(this.selection);
    this.static.forEach((o) => disposeGroup(o));
    this.surroundings.dispose();
    disposeMaterials();
    this.hitMat.dispose();
    this.env.dispose();
    this.renderer.dispose();
  }
}

/** A new building grows up out of its plot. */
function rise(group: THREE.Group, onUpdate: () => void, duration: number) {
  const y = group.scale.y;
  group.scale.y = 0.02;
  gsap.to(group.scale, { y, duration, ease: 'back.out(1.6)', onUpdate });
}

/** A caught plane in its airline's paint, shrunk to diorama size, wheels on the ground. */
function makePlane(p: ParkedPlane, gate: PlaneEntry['gate'], plotX: number): PlaneEntry {
  const shape = planeShapeFor(p.typeCode);
  const model = buildPlane(sizeForType(p.typeCode, shape === 'widebody' || shape === 'jumbo'), liveryFor(p.airlineIcao, p.tier), brandFor(p.airlineName, p.callsign));
  model.update(0, false);
  model.setReflections(0.5);
  model.group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = true;
  });
  const bounds = new THREE.Box3().setFromObject(model.group);
  model.group.position.y = -bounds.min.y;
  const holder = new THREE.Group();
  holder.add(model.group);
  holder.scale.setScalar(PLANE_SCALE);
  return { catchId: p.catchId, holder, model, gate, plotX };
}

/** The runway at its level: 0 a grass strip, 1 paved with taxiways, 2 longer, 3 lit. */
function buildRunway(level: number): THREE.Group {
  const g = new THREE.Group();
  const flat = (w: number, h: number, d: number, color: string | THREE.Material, x = 0, y = 0, z = 0) => {
    const m = box(w, h, d, color, x, y, z);
    m.castShadow = false;
    g.add(m);
    return m;
  };
  if (level === 0) {
    flat(560, 0.3, 34, C.grassDark);
    for (const x of [-270, 270]) flat(4, 0.35, 30, C.wall, x, 0);
    for (let x = -240; x <= 240; x += 40) flat(12, 0.35, 1.2, C.wall, x, 0);
    return mergeByMaterial(g);
  }
  const L = level >= 2 ? 720 : 600;
  flat(L, 0.4, 36, C.tarmac);
  for (let x = -L / 2 + 60; x <= L / 2 - 60; x += 26) flat(13, 0.45, 0.9, C.white, x, 0);
  for (const end of [-1, 1]) {
    for (let k = 0; k < 6; k++) flat(20, 0.45, 1.8, C.white, end * (L / 2 - 16), 0, -13 + k * 5.2);
    flat(16, 0.45, 2.4, C.white, end * (L / 2 - 62), 0, -8);
    flat(16, 0.45, 2.4, C.white, end * (L / 2 - 62), 0, 8);
  }
  // Taxiways each side, a link to every plot, and turn-offs at the ends.
  for (const side of [-1, 1]) {
    flat(L - 60, 0.3, 14, C.taxiway, 0, 0, side * 60);
    for (const x of [-255, -85, 85, 255]) flat(12, 0.3, 36, C.taxiway, x, 0, side * 84);
    // (each built apron brings its own lane from the plot edge)
    for (const x of [-(L / 2 - 50), L / 2 - 50]) flat(12, 0.3, 44, C.taxiway, x, 0, side * 38);
  }
  if (level >= 3) {
    const lit = mat('#FFFFFF', { emissive: '#FFF6D8', emissiveIntensity: 0.9 });
    const green = mat(C.jade, { emissive: C.jade, emissiveIntensity: 0.5 });
    for (let x = -L / 2 + 6; x <= L / 2 - 6; x += 24) for (const z of [-19.5, 19.5]) flat(1.4, 1, 1.4, lit, x, 0, z);
    for (const side of [-1, 1]) for (let x = -L / 2 + 40; x <= L / 2 - 40; x += 20) flat(1, 0.6, 1, green, x, 0, side * 60);
    for (const end of [-1, 1]) for (let k = 1; k <= 6; k++) flat(1.6, 1.4, 14, lit, end * (L / 2 + k * 9), 0, 0);
  }
  // Hundreds of markings and lights, baked into a few meshes.
  return mergeByMaterial(g);
}
