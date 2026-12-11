import maplibregl, { type CustomLayerInterface, type CustomRenderMethodInput, type Map as MlMap } from 'maplibre-gl';
import * as THREE from 'three';
import type { FlightPose } from './flight.ts';
import type { Livery } from './liveries.ts';
import { buildPlane, type PlaneModel, type PlaneSize } from './planeModel.ts';
import type { Lighting } from './scene.ts';

const DEG = Math.PI / 180;
/** Contrails form at cruise; below this they'd look wrong. */
const CONTRAIL_MIN_FT = 26_000;
const TRAIL_POINTS = 360; // ~90 s at one sample per 0.25 s
const TRAIL_SAMPLE_MS = 250;
const TRAIL_LIFE_S = 90;

/**
 * MapLibre custom layer that renders a three.js airliner (and its contrails) at the plane's
 * real position and altitude, sharing the map's camera and depth buffer.
 * The paint reflects a small sky environment rebuilt from the current sky colors.
 */
export class PlaneLayer implements CustomLayerInterface {
  readonly id = 'ride-plane';
  readonly type = 'custom' as const;
  readonly renderingMode = '3d' as const;

  pose: FlightPose | null = null;
  /** Visual size multiplier (used from the ground so a distant plane stays visible). */
  scale = 1;
  visible = true;
  /** Camera altitude, meters (for the haze: higher up, more air between you and the ground). */
  cameraAltM = 10_000;
  /** Where the plane is on screen, in CSS pixels (for the spotter's reticle). */
  readonly screen = { x: 0, y: 0, onScreen: false };

  private map!: MlMap;
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private model: PlaneModel;
  private sun = new THREE.DirectionalLight('#ffffff', 2.5);
  private hemi = new THREE.HemisphereLight('#cfe6ff', '#3a3f2a', 0.9);
  private trails: Contrail[];
  private haze = new Haze();
  private hazeScene = new THREE.Scene();
  private dark = false;
  private lastLight: Lighting | null = null;
  private lastSample = 0;
  private envColors: { sky: string; horizon: string; ground: string } | null = null;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  // Reused every frame (no per-frame allocation).
  private m = new THREE.Matrix4();
  private l = new THREE.Matrix4();
  private rot = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  private scaleVec = new THREE.Vector3();
  private tmp = new THREE.Vector3();

  constructor(size: PlaneSize, livery: Livery, brand: string) {
    this.model = buildPlane(size, livery, brand);
    this.scene.add(this.model.group, this.sun, this.sun.target, this.hemi);
    this.trails = this.model.exhausts.map(() => new Contrail());
    for (const t of this.trails) this.scene.add(t.mesh);
    this.hazeScene.add(this.haze.mesh);
  }

  onAdd(map: MlMap, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map;
    this.renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl, antialias: true });
    this.renderer.autoClear = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
  }

  /** Swap in another model (the real 3D one once it loads); contrails restart if the engine count changes. */
  swapModel(next: PlaneModel) {
    this.model.dispose();
    this.model = next;
    this.scene.add(next.group);
    if (this.trails.length !== next.exhausts.length) {
      for (const t of this.trails) {
        this.scene.remove(t.mesh);
        t.dispose();
      }
      this.trails = next.exhausts.map(() => new Contrail());
      for (const t of this.trails) this.scene.add(t.mesh);
    }
    if (this.lastLight) this.setLighting(this.lastLight);
  }

  onRemove() {
    this.model.dispose();
    for (const t of this.trails) t.dispose();
    this.envTarget?.dispose();
    this.haze.dispose();
    Contrail.disposeShared();
    this.renderer?.dispose();
  }

  setLighting(light: Lighting) {
    this.lastLight = light;
    const e = Math.max(light.sunElevation, -4) * DEG;
    const b = light.sunBearing * DEG;
    // Local frame: x east, y up, z south.
    this.sun.position.set(Math.sin(b) * Math.cos(e), Math.sin(e), -Math.cos(b) * Math.cos(e)).multiplyScalar(100);
    this.sun.color.set(light.sunColor);
    this.sun.intensity = light.sunIntensity;
    this.hemi.color.set(light.sky['horizon-color'] as string);
    this.hemi.groundColor.set(light.cityLights > 0.5 ? '#1A1F2E' : '#4A4A3A');
    this.hemi.intensity = light.ambientIntensity;
    this.dark = light.lightsOn;
    this.haze.setLook(light.haze.color, light.haze.strength, light.haze.visibilityKm * 1000);
    this.model.setReflections(0.25 + light.reflections * 0.75);
    // Rebuild the reflection environment on the next frame (needs the GL context).
    this.envColors = {
      sky: light.sky['sky-color'] as string,
      horizon: light.sky['horizon-color'] as string,
      ground: light.cityLights > 0.5 ? '#0D1220' : '#6A6E68',
    };
  }

  render(_gl: WebGLRenderingContext | WebGL2RenderingContext, args: CustomRenderMethodInput) {
    const pose = this.pose;
    if (!pose || !this.renderer) return;
    if (this.envColors) this.rebuildEnvironment();

    const origin = maplibregl.MercatorCoordinate.fromLngLat([pose.lon, pose.lat], pose.altM);
    const s = origin.meterInMercatorCoordinateUnits();

    // Model space (meters: x east, y up, z south) → mercator, combined in float64 before upload.
    this.l.makeTranslation(origin.x, origin.y, origin.z).scale(this.scaleVec.set(s, -s, s)).multiply(this.rot);
    this.m.fromArray(args.defaultProjectionData.mainMatrix as unknown as number[]);
    this.camera.projectionMatrix.copy(this.m).multiply(this.l);

    // Plane's screen position: the model origin through the full transform (column 3).
    const e = this.camera.projectionMatrix.elements;
    const w = e[15]!;
    const nx = e[12]! / w;
    const ny = e[13]! / w;
    const canvas = this.map.getCanvas();
    this.screen.x = ((nx + 1) / 2) * canvas.clientWidth;
    this.screen.y = ((1 - ny) / 2) * canvas.clientHeight;
    this.screen.onScreen = w > 0 && Math.abs(nx) < 1.05 && Math.abs(ny) < 1.05;

    const g = this.model.group;
    g.visible = this.visible;
    g.rotation.set(pose.pitch * DEG, -pose.heading * DEG, -pose.bank * DEG, 'YXZ');
    g.scale.setScalar(this.scale);
    g.updateMatrixWorld();
    this.model.update(performance.now() / 1000, this.dark);

    // Contrails: sample each engine's exhaust in mercator space, redraw relative to the plane.
    const now = Date.now();
    const contrails = pose.altFt >= CONTRAIL_MIN_FT && this.scale === 1;
    if (contrails && now - this.lastSample > TRAIL_SAMPLE_MS) {
      this.lastSample = now;
      this.model.exhausts.forEach((p, i) => {
        this.tmp.copy(p);
        g.localToWorld(this.tmp);
        this.trails[i]!.push(origin.x + this.tmp.x * s, origin.y + this.tmp.z * s, origin.z + this.tmp.y * s, now);
      });
    }
    for (const t of this.trails) t.draw(origin, s, now, this.dark);

    this.renderer.resetState();
    // Haze first (over the ground and sky, under the plane), then the plane and its contrails.
    this.haze.update(this.m, this.cameraAltM);
    this.renderer.render(this.hazeScene, this.camera);
    this.renderer.render(this.scene, this.camera);
    this.map.triggerRepaint();
  }

  /** A gradient sky sphere (zenith → horizon → ground) baked into a reflection map. */
  private rebuildEnvironment() {
    const c = this.envColors!;
    this.envColors = null;
    const envScene = new THREE.Scene();
    const geo = new THREE.SphereGeometry(10, 48, 24);
    const sky = new THREE.Color(c.sky);
    const horizon = new THREE.Color(c.horizon);
    const ground = new THREE.Color(c.ground);
    const pos = geo.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    const col = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / 10;
      if (y >= 0) col.copy(horizon).lerp(sky, Math.pow(y, 0.6));
      else col.copy(horizon).lerp(ground, Math.min(1, -y * 3));
      col.toArray(colors, i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(geo, mat));

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.renderer.resetState();
    const target = pmrem.fromScene(envScene, 0.02);
    this.envTarget?.dispose();
    this.envTarget = target;
    this.scene.environment = target.texture;
    pmrem.dispose();
    geo.dispose();
    mat.dispose();
  }
}

/**
 * Atmospheric haze. MapLibre only fogs 3D terrain, so without terrain the ground meets the sky
 * at a hard line. This full-screen pass works out each pixel's view ray, how far it travels
 * before it reaches the ground, and fades that much air into the haze color. It follows the
 * camera's pitch and roll exactly, and fades into the sky just above the horizon.
 */
class Haze {
  readonly mesh: THREE.Mesh;
  private mat: THREE.ShaderMaterial;
  private inv = new THREE.Matrix4();
  private near = new THREE.Vector3();

  constructor() {
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        d0: { value: new THREE.Vector3() },
        dx: { value: new THREE.Vector3() },
        dy: { value: new THREE.Vector3() },
        hazeColor: { value: new THREE.Vector3(0.86, 0.92, 0.98) },
        strength: { value: 0.85 },
        camAlt: { value: 10_000 },
        visibility: { value: 90_000 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vNdc;
        void main() {
          vNdc = position.xy;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 d0, dx, dy, hazeColor;
        uniform float strength, camAlt, visibility;
        varying vec2 vNdc;
        void main() {
          // View ray for this pixel (mercator axes: x east, y south, z up).
          vec3 d = normalize(d0 + vNdc.x * dx + vNdc.y * dy);
          float a;
          if (d.z < 0.0) {
            // Below the horizon: slant distance to the ground, through hazy air.
            float slant = camAlt / max(-d.z, 1e-5);
            a = 1.0 - exp(-slant / visibility);
          } else {
            // Just above it: a thin glow so the horizon isn't a hard edge.
            a = exp(-degrees(asin(d.z)) / 1.8);
          }
          gl_FragColor = vec4(hazeColor, a * strength);
        }`,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.mesh.frustumCulled = false;
  }

  /** Color as hex (passed through untouched so it matches MapLibre's sky colors). */
  setLook(hex: string, strength: number, visibilityM: number) {
    const n = parseInt(hex.slice(1), 16);
    (this.mat.uniforms.hazeColor!.value as THREE.Vector3).set(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
    this.mat.uniforms.strength!.value = strength;
    this.mat.uniforms.visibility!.value = visibilityM;
  }

  /**
   * View rays from MapLibre's camera matrix (inverted in float64). A ray's direction is linear in
   * screen position, so three rays (center, right edge, top edge) describe every pixel.
   */
  update(main: THREE.Matrix4, camAltM: number) {
    this.inv.copy(main).invert();
    const u = this.mat.uniforms;
    const d0 = u.d0!.value as THREE.Vector3;
    const dx = u.dx!.value as THREE.Vector3;
    const dy = u.dy!.value as THREE.Vector3;
    const ray = (x: number, y: number, out: THREE.Vector3) => {
      this.near.set(x, y, -1).applyMatrix4(this.inv);
      out.set(x, y, 1).applyMatrix4(this.inv).sub(this.near);
    };
    ray(0, 0, d0);
    ray(1, 0, dx);
    ray(0, 1, dy);
    dx.sub(d0);
    dy.sub(d0);
    const k = 1 / d0.length();
    d0.multiplyScalar(k);
    dx.multiplyScalar(k);
    dy.multiplyScalar(k);
    u.camAlt!.value = Math.max(1, camAltM);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

/** One contrail ribbon: a ring buffer of points drawn as a widening, fading, soft-edged strip. */
class Contrail {
  private static softEdge: THREE.Texture | null = null;
  readonly mesh: THREE.Mesh;
  private pts = new Float64Array(TRAIL_POINTS * 4); // x, y, z (mercator) and time
  private head = 0;
  private count = 0;
  private positions = new Float32Array(TRAIL_POINTS * 2 * 3);
  private colors = new Float32Array(TRAIL_POINTS * 2 * 4);
  private geo = new THREE.BufferGeometry();
  private mat: THREE.MeshBasicMaterial;

  constructor() {
    this.mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      alphaMap: Contrail.edgeTexture(),
    });
    const pos = new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage);
    const col = new THREE.BufferAttribute(this.colors, 4).setUsage(THREE.DynamicDrawUsage);
    // u runs across the ribbon (0 → 1) so the alpha map feathers both edges.
    const uv = new Float32Array(TRAIL_POINTS * 2 * 2);
    for (let i = 0; i < TRAIL_POINTS; i++) uv.set([0, 0.5, 1, 0.5], i * 4);
    this.geo.setAttribute('position', pos);
    this.geo.setAttribute('color', col);
    this.geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const index: number[] = [];
    for (let i = 0; i < TRAIL_POINTS - 1; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.geo.setIndex(index);
    this.geo.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
  }

  /** Soft horizontal falloff: transparent edges, dense center (alpha maps read the green channel). */
  private static edgeTexture() {
    if (Contrail.softEdge) return Contrail.softEdge;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 2;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 64, 0);
    g.addColorStop(0, '#000');
    g.addColorStop(0.35, '#fff');
    g.addColorStop(0.65, '#fff');
    g.addColorStop(1, '#000');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 2);
    Contrail.softEdge = new THREE.CanvasTexture(c);
    return Contrail.softEdge;
  }

  static disposeShared() {
    Contrail.softEdge?.dispose();
    Contrail.softEdge = null;
  }

  push(x: number, y: number, z: number, t: number) {
    const i = this.head * 4;
    this.pts[i] = x;
    this.pts[i + 1] = y;
    this.pts[i + 2] = z;
    this.pts[i + 3] = t;
    this.head = (this.head + 1) % TRAIL_POINTS;
    this.count = Math.min(this.count + 1, TRAIL_POINTS);
  }

  /** Rebuild the strip in plane-relative meters (newest point first). */
  draw(origin: maplibregl.MercatorCoordinate, s: number, now: number, dark: boolean) {
    let n = 0;
    const P = this.positions;
    const C = this.colors;
    for (let k = 0; k < this.count; k++) {
      const idx = ((this.head - 1 - k + TRAIL_POINTS) % TRAIL_POINTS) * 4;
      const age = (now - this.pts[idx + 3]!) / 1000;
      if (age > TRAIL_LIFE_S) break;
      const x = (this.pts[idx]! - origin.x) / s;
      const z = (this.pts[idx + 1]! - origin.y) / s;
      const y = (this.pts[idx + 2]! - origin.z) / s;
      // Direction toward the next-older point, for the ribbon's sideways offset.
      const nIdx = ((this.head - 2 - k + TRAIL_POINTS) % TRAIL_POINTS) * 4;
      const dx = k + 1 < this.count ? this.pts[idx]! - this.pts[nIdx]! : 1;
      const dz = k + 1 < this.count ? this.pts[idx + 1]! - this.pts[nIdx + 1]! : 0;
      const len = Math.hypot(dx, dz) || 1;
      const half = (1.5 + age * 0.7) / 2;
      const px = (-dz / len) * half;
      const pz = (dx / len) * half;
      const p = n * 6;
      P[p] = x + px;
      P[p + 1] = y;
      P[p + 2] = z + pz;
      P[p + 3] = x - px;
      P[p + 4] = y;
      P[p + 5] = z - pz;
      // Forms ~1.5 s behind the engines, then spreads and dissipates.
      // At night they're only faintly moonlit, not glowing white.
      const alpha = Math.min(1, age / 1.5) * Math.pow(Math.max(0, 1 - age / TRAIL_LIFE_S), 1.4) * (dark ? 0.14 : 0.75);
      const c = n * 8;
      C[c] = C[c + 4] = dark ? 0.5 : 1;
      C[c + 1] = C[c + 5] = dark ? 0.56 : 1;
      C[c + 2] = C[c + 6] = dark ? 0.7 : 1;
      C[c + 3] = C[c + 7] = alpha;
      n++;
    }
    this.geo.setDrawRange(0, Math.max(0, n - 1) * 6);
    (this.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}
