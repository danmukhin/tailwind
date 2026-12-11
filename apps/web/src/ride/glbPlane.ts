import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Livery } from './liveries.ts';
import { paintLivery, paintTail, prepareFin, type BodyOpts, type FinShape, type Profile } from './paint.ts';
import { addLights, type PlaneModel, type PlaneSize } from './planeModel.ts';

/**
 * Real airliner models (built by `npm run models` into /public/models). Each file has four parts:
 * "fuselage" (UV-wrapped so the livery painter's texture fits it), "fin", "engines", and "rest"
 * (wings, gear doors, etc., keeping the model's own texture). Same axes as the built-in plane:
 * +x right wing, +y up, -z nose, origin mid-fuselage on the cabin axis.
 */
export type ModelKey = 'a320' | 'b738' | 'b789' | 'b748' | 'a380' | 'e135' | 'at76';

export const MODEL_CREDITS: Record<ModelKey, { title: string; author: string; license: string; url: string }> = {
  a320: { title: 'Airbus A320', author: 'OUTPISTON', license: 'CC BY-NC-SA', url: 'https://sketchfab.com/3d-models/airbus-a320-f65582ef4c9d4055bf6117aeee35b5a4' },
  b738: { title: 'Boeing 737-800', author: 'OUTPISTON', license: 'CC BY-NC-SA', url: 'https://sketchfab.com/3d-models/boeing-737-800-fa2d273dba0e45348284a6d6cd711218' },
  b789: { title: 'Boeing 787-9', author: 'OUTPISTON', license: 'CC BY-NC-SA', url: 'https://sketchfab.com/3d-models/boeing-787-9-95967154ac554bd88b5620613a7c85b3' },
  b748: { title: 'Boeing 747-8i', author: 'OUTPISTON', license: 'CC BY-NC-SA', url: 'https://sketchfab.com/3d-models/boeing-747-8i-61b531546bb242f690f87028e333aa5c' },
  a380: { title: 'Airbus A380-800', author: 'OUTPISTON', license: 'CC BY-NC-SA', url: 'https://sketchfab.com/3d-models/airbus-a380-800-9cc4aa572fa745f19d19ec8ee9826c21' },
  e135: { title: 'Embraer ERJ-135', author: 'OUTPISTON', license: 'CC BY-NC-SA', url: 'https://sketchfab.com/3d-models/embraer-erj-135-25fdc7d3befd41f193a0d5293e644cf6' },
  at76: { title: 'ATR 72-600', author: 'Sofyan Kurniawan', license: 'CC BY', url: 'https://sketchfab.com/3d-models/atr-72-600-1e1a7186f7444d288675262fcee44744' },
};

/**
 * Closest of the seven models for an ICAO type code, by layout first (engines on the wing or the
 * tail, propellers, four engines, double deck), then size. The model is scaled to the type's length.
 */
export function modelKeyFor(typeCode: string | null, widebody: boolean): ModelKey {
  const t = (typeCode ?? '').toUpperCase();
  // Double deck.
  if (/^A38/.test(t)) return 'a380';
  // Four engines under the wing.
  if (/^(B74|A34|C5M|C17|IL76|A124|AN12|K35|E3)/.test(t)) return 'b748';
  // Propellers.
  if (/^(AT[4-7]|ATP|DH[1-8]|SF34|SB20|B19|JS[1-4]|D[23]28|F[257]0$|C130|C30J|A400|C208|PC12|BE[0-9]|SW4|L410|CN35|C295|S340)/.test(t)) return 'at76';
  // Engines on the tail: regional and business jets, MD-80/90, 717.
  if (/^(E13|E14|E35|CRJ|CL[3-6]|GL[A-Z0-9]|GLF|C25|C5[0-9]|C6[0-9]|C7[0-9]|LJ|FA[0-9]|F2TH|H25|E5[05]P|PRM|HDJT|MD8|MD9|DC9|B712|F100|F70|BA46|RJ[0-9])/.test(t)) return 'e135';
  // Twin-aisle twins and trijets.
  if (widebody || /^(B7[67]|B78|A3[035]|A310|MD1[01]|DC10|L101|IL96|A30)/.test(t)) return 'b789';
  // Boeing narrowbodies (737 family, 757).
  if (/^(B73|B3[789]M|B3XM|B75)/.test(t)) return 'b738';
  // Everything else with wing engines: A220, A320 family, E-Jets, Superjet, C919.
  return 'a320';
}

interface Meta {
  length: number;
  radius: number;
  bodyLength: number;
  tipLeft: number[];
  tipRight: number[];
  tail: number[];
  beaconTop: number[];
  beaconBottom: number[];
  exhausts: number[][];
  profile?: Profile;
}

const loader = new GLTFLoader();
const files = new Map<ModelKey, Promise<{ scene: THREE.Group; meta: Meta; fin: FinShape | undefined; glass: Glass | undefined }>>();

/** Window rows per model (fractions of body length). */
const BODY: Partial<Record<ModelKey, BodyOpts>> = {
  a380: { upperDeck: [0.1, 0.8], windows: [0.14, 0.8], cockpitDrop: 0.12, titleDeg: 22, titleX: 0.36 },
  b748: { upperDeck: [0.1, 0.27], windows: [0.12, 0.8], titleX: 0.47, cockpitShift: 0.45, cockpitDrop: 0.08 },
  b789: { windows: [0.13, 0.8] },
  a320: { windows: [0.15, 0.78] },
  b738: { windows: [0.15, 0.78] },
  e135: { windows: [0.15, 0.68], cockpitShift: 0.55, cockpitDrop: -0.08 },
  at76: { windows: [0.2, 0.7], titleX: 0.63, titleMax: 0.22 },
};

function loadFile(key: ModelKey) {
  let p = files.get(key);
  if (!p) {
    p = loader.loadAsync(`/models/${key}.glb`).then((g) => {
      // Once per file: measure the fin and give each side its own half of the tail texture.
      let fin: FinShape | undefined;
      let glass: Glass | undefined;
      g.scene.traverse((o) => {
        if (o instanceof THREE.Mesh && !fin && partOf(o) === 'fin') {
          fin = prepareFin(o.geometry);
        }
        if (o instanceof THREE.Mesh && partOf(o) === 'fuselage') {
          if (SCULPTED_GLASS.has(key)) glass = sculptedGlass(o.geometry, g.scene.userData as Meta);
          smoothNose(o.geometry);
        }
      });
      // The wings and other parts keep the model's texture, minus the original airline's colors.
      const done = new Map<THREE.Texture, THREE.Texture>();
      g.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh) || partOf(o) !== 'rest') return;
        for (const m of [o.material].flat() as THREE.MeshStandardMaterial[]) {
          if (m.map) {
            if (!done.has(m.map)) done.set(m.map, neutralTexture(m.map));
            m.map = done.get(m.map)!;
          } else {
            const hsl = { h: 0, s: 0, l: 0 };
            m.color.getHSL(hsl);
            if (hsl.s > 0.3 && hsl.l > 0.08) m.color.set(AIRFRAME);
          }
        }
      });
      return { scene: g.scene, meta: g.scene.userData as Meta, fin, glass };
    });
    p.catch(() => files.delete(key)); // let a later ride try again
    files.set(key, p);
  }
  return p;
}

/** Loads the model and paints it in the airline's livery, at the size Ride Along expects. */
export async function loadPlane(key: ModelKey, size: PlaneSize, livery: Livery, brand: string, typeCode?: string | null): Promise<PlaneModel> {
  const { scene, meta, fin, glass: sculpted } = await loadFile(key);
  if (!meta?.length) throw new Error(`model ${key} has no metadata`);
  const k = size.length / meta.length;
  const group = new THREE.Group();
  const inner = scene.clone(true); // geometry is shared with the cached file; materials are ours
  inner.scale.setScalar(k);
  group.add(inner);

  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);
  const reflective: THREE.MeshStandardMaterial[] = [];
  const pbr = (opts: THREE.MeshPhysicalMaterialParameters) => {
    const m = track(new THREE.MeshPhysicalMaterial(opts));
    reflective.push(m);
    return m;
  };

  const { tex: bodyTex, windows, glass } = paintLivery(livery, brand, meta.bodyLength, meta.radius, {
    ...BODY[key],
    profile: meta.profile,
    glass: sculpted,
    // The 787 has two big cockpit windows a side; the 777s, A330s and A350s this model stands in for have three.
    cockpitPanes: key === 'b789' && (typeCode == null || typeCode.startsWith('B78')) ? 2 : 3,
  });
  track(bodyTex);
  track(windows);
  track(glass);
  const fuselageMat = pbr({ map: bodyTex, clearcoatMap: glass, specularIntensityMap: glass, emissiveMap: windows, emissive: new THREE.Color('#FFC77A'), emissiveIntensity: 0, roughness: 0.48, metalness: 0, specularIntensity: 0.3, clearcoat: 0.1, clearcoatRoughness: 0.35 });
  const finTex = track(paintTail(livery, fin));
  const finMat = pbr({ map: finTex, emissiveMap: finTex, emissive: new THREE.Color('#FFFFFF'), emissiveIntensity: 0, roughness: 0.48, metalness: 0, specularIntensity: 0.3, clearcoat: 0.1, clearcoatRoughness: 0.35, side: THREE.DoubleSide });
  const engineMat = pbr({ color: livery.engines, roughness: 0.45, metalness: 0.05, specularIntensity: 0.3, clearcoat: 0.1, clearcoatRoughness: 0.35, side: THREE.DoubleSide });
  const restMats = new Map<THREE.Material, THREE.MeshStandardMaterial>();

  inner.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const part = partOf(o);
    if (part === 'fuselage') o.material = fuselageMat;
    else if (part === 'fin') o.material = finMat;
    else if (part === 'engines') o.material = engineMat;
    else {
      const src = o.material as THREE.MeshStandardMaterial;
      let m = restMats.get(src);
      if (!m) {
        // Some source materials carry a black base color under their texture; trust the texture.
        m = pbr({ map: src.map, color: src.map ? '#FFFFFF' : src.color, roughness: 0.55, metalness: 0.1, side: THREE.DoubleSide });
        restMats.set(src, m);
      }
      o.material = m;
    }
  });

  const v = (a: number[] | undefined) => new THREE.Vector3(a?.[0] ?? 0, a?.[1] ?? 0, a?.[2] ?? 0).multiplyScalar(k);
  const lights = addLights(group, track, {
    tipLeft: v(meta.tipLeft).add(new THREE.Vector3(-0.2, 0.1, 0)),
    tipRight: v(meta.tipRight).add(new THREE.Vector3(0.2, 0.1, 0)),
    strobeBack: meta.radius * k * 0.8,
    tail: v(meta.tail),
    beaconTop: v(meta.beaconTop),
    beaconBottom: v(meta.beaconBottom),
  });

  return {
    group,
    exhausts: meta.exhausts.map((e) => v(e)),
    update(t, dark) {
      fuselageMat.emissiveIntensity = dark ? 1.6 : 0;
      finMat.emissiveIntensity = dark ? 0.32 : 0;
      lights(t, dark);
    },
    setReflections(r) {
      for (const m of reflective) m.envMapIntensity = r * 0.45;
    },
    dispose() {
      group.removeFromParent();
      disposables.forEach((d) => d.dispose());
    },
  };
}

/** Unpainted airframe gray (wings, stabilizers, fairings). */
/** Models whose nose has the windscreen sculpted as flat glass facets (the rest are smooth). */
const SCULPTED_GLASS = new Set<ModelKey>(['b738', 'at76']);

type Glass = NonNullable<BodyOpts['glass']>;

/**
 * Finds the sculpted windscreen: flat-shaded faces on the upper nose that face up or out. Returns
 * their texture coordinates, so the painter can make exactly those faces glass.
 */
function sculptedGlass(geo: THREE.BufferGeometry, meta: Meta): Glass | undefined {
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  const prof = meta.profile;
  if (!pos || !nrm || !uv || !prof || geo.index) return undefined;
  geo.computeBoundingBox();
  const z0 = geo.boundingBox!.min.z;
  const L = geo.boundingBox!.max.z - z0;
  const out: number[] = [];
  const frames: number[] = [];
  const edges = new Map<string, { n: THREE.Vector3 }>();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const na = new THREE.Vector3(), nb = new THREE.Vector3(), nc = new THREE.Vector3();
  for (let f = 0; f < pos.count / 3; f++) {
    a.fromBufferAttribute(pos, 3 * f);
    b.fromBufferAttribute(pos, 3 * f + 1);
    c.fromBufferAttribute(pos, 3 * f + 2);
    const z = (a.z + b.z + c.z) / 3 - z0;
    if (z > 0.15 * L) continue;
    na.fromBufferAttribute(nrm, 3 * f);
    nb.fromBufferAttribute(nrm, 3 * f + 1);
    nc.fromBufferAttribute(nrm, 3 * f + 2);
    if (na.dot(nb) < 0.9999 || na.dot(nc) < 0.9999) continue; // smooth skin, not a facet
    const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    if (n.y < 0.1 || n.y > 0.97) continue;
    const i = Math.min(prof.axis.length - 1, Math.round(z / prof.step));
    const y = (a.y + b.y + c.y) / 3;
    if (y < prof.axis[i]! + 0.15 * prof.rad[i]!) continue; // the upper nose only
    for (let k = 0; k < 3; k++) out.push(uv.getX(3 * f + k), uv.getY(3 * f + k));
    for (let k = 0; k < 3; k++) {
      const p = [a, b, c][k]!, q = [a, b, c][(k + 1) % 3]!;
      const id = [p, q].map((v) => `${Math.round(v.x * 1e3)},${Math.round(v.y * 1e3)},${Math.round(v.z * 1e3)}`).sort().join('|');
      const uvs = [uv.getX(3 * f + k), uv.getY(3 * f + k), uv.getX(3 * f + ((k + 1) % 3)), uv.getY(3 * f + ((k + 1) % 3))];
      const seen = edges.get(id);
      // An edge between two panes that face different ways is a window frame.
      if (seen && seen.n.dot(n) < 0.995) frames.push(...uvs);
      else if (!seen) edges.set(id, { n: n.clone() });
    }
  }
  return out.length >= 36 ? { tris: out, frames } : undefined;
}

/**
 * The source models sculpt the windscreen as flat facets on the nose. With our own painted cockpit
 * those facets just catch the sky as pale panels, so we smooth the nose's shading (keeping real
 * creases sharper than 40°) and let the paint say where the glass is.
 */
function smoothNose(geo: THREE.BufferGeometry, frac = 0.18) {
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  if (!pos || !nrm || geo.index) return;
  geo.computeBoundingBox();
  const bb = geo.boundingBox!;
  const zMax = bb.min.z + (bb.max.z - bb.min.z) * frac;
  const n = pos.count / 3;
  const face: THREE.Vector3[] = [];
  const at = new Map<string, number[]>();
  const key = (i: number) => `${Math.round(pos.getX(i) * 1e3)},${Math.round(pos.getY(i) * 1e3)},${Math.round(pos.getZ(i) * 1e3)}`;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let f = 0; f < n; f++) {
    a.fromBufferAttribute(pos, 3 * f);
    b.fromBufferAttribute(pos, 3 * f + 1);
    c.fromBufferAttribute(pos, 3 * f + 2);
    face.push(b.clone().sub(a).cross(c.clone().sub(a))); // length = 2 × area, so bigger faces count more
    if (Math.min(a.z, b.z, c.z) > zMax + 1) continue;
    for (let k = 0; k < 3; k++) {
      const id = key(3 * f + k);
      const list = at.get(id);
      if (list) list.push(f);
      else at.set(id, [f]);
    }
  }
  const cos = Math.cos((40 * Math.PI) / 180);
  const own = new THREE.Vector3(), sum = new THREE.Vector3(), u = new THREE.Vector3();
  for (let f = 0; f < n; f++) {
    const z = (pos.getZ(3 * f) + pos.getZ(3 * f + 1) + pos.getZ(3 * f + 2)) / 3;
    if (z > zMax) continue;
    own.copy(face[f]!).normalize();
    for (let k = 0; k < 3; k++) {
      sum.set(0, 0, 0);
      for (const g of at.get(key(3 * f + k)) ?? []) {
        u.copy(face[g]!).normalize();
        if (u.dot(own) >= cos) sum.add(face[g]!);
      }
      if (sum.lengthSq() > 0) sum.normalize();
      else sum.copy(own);
      nrm.setXYZ(3 * f + k, sum.x, sum.y, sum.z);
    }
  }
  nrm.needsUpdate = true;
}

const AIRFRAME = '#CDD2D9';

/**
 * Copy of a texture with its strongly colored pixels (the source model's livery) blended to
 * airframe gray; neutral pixels (white, gray, black: panel lines, metal, engine fans) stay.
 */
function neutralTexture(src: THREE.Texture) {
  const img = src.image as CanvasImageSource & { width: number; height: number };
  if (!img?.width) return src;
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  const d = data.data;
  const [gr, gg, gb] = [0xcd, 0xd2, 0xd9];
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]!;
    const g = d[i + 1]!;
    const b = d[i + 2]!;
    const max = Math.max(r, g, b);
    const sat = max < 20 ? 0 : (max - Math.min(r, g, b)) / max;
    const f = Math.min(1, Math.max(0, (sat - 0.22) / 0.2));
    if (f === 0) continue;
    // Keep the pixel's relative shading so seams and panel lines survive.
    const shade = Math.min(1, 0.78 + (0.299 * r + 0.587 * g + 0.114 * b) / 1100);
    d[i] = r + (gr * shade - r) * f;
    d[i + 1] = g + (gg * shade - g) * f;
    d[i + 2] = b + (gb * shade - b) * f;
  }
  ctx.putImageData(data, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = src.colorSpace;
  t.flipY = src.flipY;
  t.wrapS = src.wrapS;
  t.wrapT = src.wrapT;
  t.anisotropy = 8;
  return t;
}

/** Which of the four parts a mesh belongs to (GLTFLoader may nest or rename meshes under their node). */
function partOf(o: THREE.Object3D): 'fuselage' | 'fin' | 'engines' | 'rest' {
  for (let n: THREE.Object3D | null = o; n; n = n.parent) {
    if (n.name === 'fuselage' || n.name === 'fin' || n.name === 'engines') return n.name;
    if (n.name === 'rest') return 'rest';
  }
  return 'rest';
}
