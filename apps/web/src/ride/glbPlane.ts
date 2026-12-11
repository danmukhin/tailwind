import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Livery } from './liveries.ts';
import { paintLivery, paintTail, prepareFin, type BodyOpts, type FinShape } from './paint.ts';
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
}

const loader = new GLTFLoader();
const files = new Map<ModelKey, Promise<{ scene: THREE.Group; meta: Meta; fin: FinShape | undefined }>>();

/** Window rows per model (fractions of body length). */
const BODY: Partial<Record<ModelKey, BodyOpts>> = {
  a380: { upperDeck: [0.13, 0.8], windows: [0.12, 0.8] },
  b748: { upperDeck: [0.1, 0.27], windows: [0.12, 0.8] },
  b789: { windows: [0.13, 0.8] },
  a320: { windows: [0.15, 0.78] },
  b738: { windows: [0.15, 0.78] },
  e135: { windows: [0.15, 0.68] },
  at76: { windows: [0.2, 0.7], titleX: 0.63, titleMax: 0.22 },
};

function loadFile(key: ModelKey) {
  let p = files.get(key);
  if (!p) {
    p = loader.loadAsync(`/models/${key}.glb`).then((g) => {
      // Once per file: measure the fin and give each side its own half of the tail texture.
      let fin: FinShape | undefined;
      g.scene.traverse((o) => {
        if (o instanceof THREE.Mesh && !fin && partOf(o) === 'fin') {
          fin = prepareFin(o.geometry);
        }
      });
      return { scene: g.scene, meta: g.scene.userData as Meta, fin };
    });
    p.catch(() => files.delete(key)); // let a later ride try again
    files.set(key, p);
  }
  return p;
}

/** Loads the model and paints it in the airline's livery, at the size Ride Along expects. */
export async function loadPlane(key: ModelKey, size: PlaneSize, livery: Livery, brand: string): Promise<PlaneModel> {
  const { scene, meta, fin } = await loadFile(key);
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

  const { tex: bodyTex, windows } = paintLivery(livery, brand, meta.bodyLength, meta.radius, BODY[key]);
  track(bodyTex);
  track(windows);
  const fuselageMat = pbr({ map: bodyTex, emissiveMap: windows, emissive: new THREE.Color('#FFC77A'), emissiveIntensity: 0, roughness: 0.48, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.35 });
  const finTex = track(paintTail(livery, fin));
  const finMat = pbr({ map: finTex, emissiveMap: finTex, emissive: new THREE.Color('#FFFFFF'), emissiveIntensity: 0, roughness: 0.48, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.35, side: THREE.DoubleSide });
  const engineMat = pbr({ color: livery.engines, roughness: 0.45, metalness: 0.05, clearcoat: 0.25, clearcoatRoughness: 0.35, side: THREE.DoubleSide });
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

/** Which of the four parts a mesh belongs to (GLTFLoader may nest or rename meshes under their node). */
function partOf(o: THREE.Object3D): 'fuselage' | 'fin' | 'engines' | 'rest' {
  for (let n: THREE.Object3D | null = o; n; n = n.parent) {
    if (n.name === 'fuselage' || n.name === 'fin' || n.name === 'engines') return n.name;
    if (n.name === 'rest') return 'rest';
  }
  return 'rest';
}
