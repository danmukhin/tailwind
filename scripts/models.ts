/**
 * Prepares the downloaded airliner models for Ride Along (run: npm run models -- <folder>).
 *
 * Reads the raw .glb files (see MODELS below for which file is which), and for each one:
 * - bakes every node's transform in, drops sim-only parts (light cones, blurred props, gear),
 * - turns it to face Ride Along's way (nose -z, right wing +x, up +y), centers the fuselage
 *   axis on the origin, and scales it to the real length in meters,
 * - splits it into connected shells and sorts them into fuselage, fin, engines and the rest,
 * - gives the fuselage cylindrical UVs (u nose→tail, v around from the crown, right side first)
 *   and the fin chord/height UVs, so the livery painter in planeModel.ts can paint them, and
 * - writes apps/web/public/models/<key>.glb: meshes "fuselage", "fin", "engines" (untextured,
 *   painted at runtime) and "rest" (keeps the model's own texture), plus light and exhaust
 *   positions in the scene's extras.
 */
import { Document, NodeIO, type Material, type Primitive, type Texture } from '@gltf-transform/core';
import fs from 'node:fs';
import path from 'node:path';

interface ModelSpec {
  file: string;
  /** Real overall length, meters. */
  length: number;
  /** Extra node names to leave out (landing gear and the like). */
  drop?: RegExp;
}

const MODELS: Record<string, ModelSpec> = {
  a320: { file: 'a320.glb', length: 37.57 },
  b738: { file: 'b738.glb', length: 39.47 },
  b789: { file: 'b789.glb', length: 62.81 },
  b748: { file: 'b748.glb', length: 76.3 },
  a380: { file: 'a380.glb', length: 72.72 },
  e135: { file: 'e135.glb', length: 26.33 },
  at76: { file: 'at76.glb', length: 27.17, drop: /Roda|Cylinder\.02[0-2]/ },
};
/**
 * Always left out: the sim's light cones and its spinning-prop stand-ins. (Not LIGHT_LOGO: in
 * these models that's the tail fin itself, which the logo light shines on.)
 */
const DROP = /LIGHT_(?!LOGO)|blurred|_slow|^attpt|^attachpt/i;

const OUT = path.resolve('apps/web/public/models');
type V3 = [number, number, number];

interface Tri {
  /** Corner positions and normals (world, final frame) and original UVs. */
  p: V3[];
  n: V3[];
  uv: [number, number][] | null;
  mat: Material | null;
  /** Welded corner ids (for shells). */
  w: number[];
  /** Which source primitive it came from (shells never join across parts). */
  src: number;
}

function mul(m: number[], v: V3, w = 1): V3 {
  return [m[0]! * v[0] + m[4]! * v[1] + m[8]! * v[2] + m[12]! * w, m[1]! * v[0] + m[5]! * v[1] + m[9]! * v[2] + m[13]! * w, m[2]! * v[0] + m[6]! * v[1] + m[10]! * v[2] + m[14]! * w];
}
const norm = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

async function processModel(key: string, spec: ModelSpec, dir: string, io: NodeIO) {
  const doc = await io.read(path.join(dir, spec.file));
  const tris: Tri[] = [];
  let src = 0;

  // 1. Every triangle, transformed into the file's world space.
  for (const scene of doc.getRoot().listScenes()) {
    scene.traverse((node) => {
      const mesh = node.getMesh();
      if (!mesh) return;
      if (DROP.test(node.getName()) || spec.drop?.test(node.getName())) return;
      const m = node.getWorldMatrix() as unknown as number[];
      for (const prim of mesh.listPrimitives()) {
        if (prim.getMode() !== 4) continue; // triangles only
        src++;
        const pos = prim.getAttribute('POSITION');
        if (!pos) continue;
        const nor = prim.getAttribute('NORMAL');
        const uv = prim.getAttribute('TEXCOORD_0');
        const idx = prim.getIndices();
        const count = idx ? idx.getCount() : pos.getCount();
        const at = (i: number) => (idx ? idx.getScalar(i) : i);
        for (let t = 0; t + 2 < count; t += 3) {
          const ids = [at(t), at(t + 1), at(t + 2)];
          const p = ids.map((i) => mul(m, pos.getElement(i, [0, 0, 0]) as V3));
          const n = ids.map((i) => norm(mul(m, (nor ? nor.getElement(i, [0, 0, 0]) : [0, 1, 0]) as V3, 0)));
          tris.push({ p, n, uv: uv ? ids.map((i) => uv.getElement(i, [0, 0]) as [number, number]) : null, mat: prim.getMaterial(), w: [], src });
        }
      }
    });
  }

  // 2. Face Ride Along's way. The tail is where the highest points are (the fin): turn so it's at +z.
  const all = tris.flatMap((t) => t.p);
  const bounds = (pts: V3[]) => {
    const lo: V3 = [Infinity, Infinity, Infinity];
    const hi: V3 = [-Infinity, -Infinity, -Infinity];
    for (const p of pts) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k]!, p[k]!)), (hi[k] = Math.max(hi[k]!, p[k]!));
    return { lo, hi };
  };
  let b = bounds(all);
  const yCut = b.hi[1] - (b.hi[1] - b.lo[1]) * 0.08;
  const top = all.filter((p) => p[1] >= yCut);
  const tx = top.reduce((s, p) => s + p[0], 0) / top.length - (b.lo[0] + b.hi[0]) / 2;
  const tz = top.reduce((s, p) => s + p[2], 0) / top.length - (b.lo[2] + b.hi[2]) / 2;
  const turn = Math.atan2(tx, tz); // rotate about y by -turn so the tail lands on +z
  const c = Math.cos(-turn);
  const s = Math.sin(-turn);
  const rot = (v: V3): V3 => [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
  for (const t of tris) {
    t.p = t.p.map(rot);
    t.n = t.n.map(rot);
  }
  b = bounds(tris.flatMap((t) => t.p));
  // Scale to the real length and put the middle of it on the origin (the axis height comes later).
  const k = spec.length / (b.hi[2] - b.lo[2]);
  const mid: V3 = [(b.lo[0] + b.hi[0]) / 2, 0, (b.lo[2] + b.hi[2]) / 2];
  for (const t of tris) t.p = t.p.map((p) => [(p[0] - mid[0]) * k, p[1] * k, (p[2] - mid[2]) * k]);

  // 3. Shells: weld corners to 1 mm, then join triangles that share a corner.
  const weld = new Map<string, number>();
  for (const t of tris) t.w = t.p.map((p) => {
    const key = `${t.src}:` + p.map((v) => Math.round(v * 1000)).join(',');
    if (!weld.has(key)) weld.set(key, weld.size);
    return weld.get(key)!;
  });
  const parent = Array.from({ length: weld.size }, (_, i) => i);
  const find = (a: number): number => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]!]!;
    return a;
  };
  for (const t of tris) {
    const r0 = find(t.w[0]!);
    parent[find(t.w[1]!)] = r0;
    parent[find(t.w[2]!)] = r0;
  }
  const shellsByRoot = new Map<number, Tri[]>();
  for (const t of tris) {
    const r = find(t.w[0]!);
    if (!shellsByRoot.has(r)) shellsByRoot.set(r, []);
    shellsByRoot.get(r)!.push(t);
  }
  const shells = [...shellsByRoot.values()].map((ts) => ({ ts, ...bounds(ts.flatMap((t) => t.p)) }));
  const ext = (sh: { lo: V3; hi: V3 }, a: number) => sh.hi[a]! - sh.lo[a]!;
  const L = spec.length;
  const span = (b.hi[0] - b.lo[0]) * k;
  const nose = -L / 2;

  // 4. The fuselage tube. Some models keep the fuselage in one piece, others weld it to the wings
  // or cut it into sections, so measure it instead: the cabin radius across the forward cabin
  // (no wings there), then the crown and keel along the length near the centerline.
  // Cross-section at z0: where the triangles' edges cross that plane (works however sparse the vertices are).
  const section = (z0: number) => {
    const pts: V3[] = [];
    for (const t of tris) {
      for (let e = 0; e < 3; e++) {
        const a = t.p[e]!;
        const c1 = t.p[(e + 1) % 3]!;
        if ((a[2] - z0) * (c1[2] - z0) > 0 || a[2] === c1[2]) continue;
        const f = (z0 - a[2]) / (c1[2] - a[2]);
        pts.push([a[0] + (c1[0] - a[0]) * f, a[1] + (c1[1] - a[1]) * f, z0]);
      }
    }
    return pts;
  };
  const cabinZ = nose + L * 0.25;
  const slice = section(cabinZ).filter((p) => Math.abs(p[0]) < span * 0.12);
  const R = Math.max(...slice.map((p) => Math.abs(p[0])));
  const near = slice.filter((p) => Math.abs(p[0]) < R * 0.3).map((p) => p[1]);
  const yc = (Math.max(...near) + Math.min(...near)) / 2;
  const BIN = 0.5;
  const nb = Math.ceil(L / BIN) + 1;
  const bin = (z: number) => Math.max(0, Math.min(nb - 1, Math.floor((z - nose) / BIN)));
  const crown = new Array<number>(nb).fill(-Infinity);
  const keel = new Array<number>(nb).fill(Infinity);
  for (let i = 0; i < nb; i++) {
    for (const p of section(nose + (i + 0.5) * BIN)) {
      if (Math.abs(p[0]) > R * 0.3 || Math.abs(p[1] - yc) > R * 1.6) continue;
      crown[i] = Math.max(crown[i]!, p[1]);
      keel[i] = Math.min(keel[i]!, p[1]);
    }
  }
  // Fill gaps, then walk out from the cabin: the crown may only rise gently (the tail's upsweep,
  // a 747's hump), so the fin's leading edge doesn't get taken for the top of the fuselage.
  const iCab = bin(cabinZ);
  for (let i = 0; i < nb; i++) if (!Number.isFinite(crown[i])) (crown[i] = crown[i - 1] ?? yc + R), (keel[i] = keel[i - 1] ?? yc - R);
  for (let i = iCab + 1; i < nb; i++) crown[i] = Math.min(crown[i]!, crown[i - 1]! + 0.2);
  for (let i = iCab - 1; i >= 0; i--) crown[i] = Math.min(crown[i]!, crown[i + 1]! + 0.2);
  // Keel at most one cabin diameter below the crown (the belly fairing hangs lower).
  let rad = crown.map((c0, i) => Math.max(0.15, (c0 - Math.max(keel[i]!, c0 - 2 * R)) / 2));
  let cy = crown.map((c0, i) => c0 - rad[i]!);
  const smooth = (a: number[]) => a.map((_, i) => (a[Math.max(0, i - 1)]! + a[i]! + a[Math.min(nb - 1, i + 1)]!) / 3);
  rad = smooth(rad);
  cy = smooth(cy);
  const at = (a: number[], z: number) => {
    const f = Math.max(0, Math.min(nb - 1, (z - nose) / BIN - 0.5));
    const i = Math.floor(f);
    return a[i]! + (a[Math.min(nb - 1, i + 1)]! - a[i]!) * (f - i);
  };
  // Put the cabin axis at y = 0.
  const y0 = at(cy, nose + L * 0.25);
  for (const t of tris) t.p = t.p.map((p) => [p[0], p[1] - y0, p[2]]);
  cy = cy.map((v) => v - y0);
  const axisAt = (z: number) => at(cy, z);
  const radAt = (z: number) => at(rad, z);
  for (const sh of shells) Object.assign(sh, bounds(sh.ts.flatMap((t) => t.p)));

  // 5. Sort the triangles. Engines go by shell (a nacelle is a fat, round, separate piece);
  // everything else by where it is: inside the tube is fuselage, thin and above it at the back is the fin.
  type Kind = 'fuselage' | 'fin' | 'engines' | 'rest';
  const cls = new Map<Tri, Kind>();
  const engineShells = shells.filter((sh) => {
    const cx = (sh.lo[0] + sh.hi[0]) / 2;
    const [ex, ey, ez] = [ext(sh, 0), ext(sh, 1), ext(sh, 2)];
    return Math.abs(cx) > R * 0.9 && ex > R * 0.45 && ex < R * 2.6 && ey > R * 0.45 && ey < R * 2.6 && Math.abs(ex - ey) < Math.max(ex, ey) * 0.4 && ez > Math.max(ex, ey) * 0.9 && sh.ts.length >= 40;
  });
  // A nacelle is the big shell; fans and spinners inside it keep their own paint.
  const nacelles = engineShells.filter((sh) => !engineShells.some((o) => o !== sh && o.ts.length > sh.ts.length && o.lo.every((v, a) => v <= sh.lo[a]! + 0.05) && o.hi.every((v, a) => v >= sh.hi[a]! - 0.05)));
  for (const sh of nacelles) for (const t of sh.ts) cls.set(t, 'engines');
  // A fin that's its own piece: thin, tall, standing on the back of the fuselage.
  for (const sh of shells) {
    const mz = (sh.lo[2] + sh.hi[2]) / 2;
    if (mz > 0 && ext(sh, 0) <= R * 0.6 && sh.hi[1] >= axisAt(mz) + R * 1.8 && sh.lo[1] >= axisAt(mz) - R * 0.2) for (const t of sh.ts) cls.set(t, 'fin');
  }
  const inTube = (p: V3) => {
    const r = radAt(p[2]);
    return Math.abs(p[0]) <= r * 1.1 + 0.05 && Math.abs(p[1] - axisAt(p[2])) <= r * 1.15 + 0.05;
  };
  for (const t of tris) {
    if (cls.has(t)) continue;
    const c0: V3 = [0, 1, 2].map((a) => (t.p[0]![a]! + t.p[1]![a]! + t.p[2]![a]!) / 3) as V3;
    if (t.p.every(inTube)) cls.set(t, 'fuselage');
    else if (Math.abs(c0[0]) < R * 0.3 && c0[2] > 0 && c0[1] > axisAt(c0[2]) + radAt(c0[2]) * 0.6 && t.p.every((p) => Math.abs(p[0]) < R * 0.45)) cls.set(t, 'fin');
    else cls.set(t, 'rest');
  }
  const partTris = (kd: Kind) => tris.filter((t) => cls.get(t) === kd);
  const bodyTris = partTris('fuselage');
  const zLo = nose;
  const zHi = Math.max(...bodyTris.flatMap((t) => t.p.map((p) => p[2])));

  if (process.env.DEBUG) {
    console.log(`-- ${key}: span ${span.toFixed(1)}, R ${R.toFixed(2)}, body z ${zLo.toFixed(1)}..${zHi.toFixed(1)}`);
    for (let z = nose; z < L / 2; z += L / 10) console.log(`   z ${z.toFixed(1)}: axis ${axisAt(z).toFixed(2)} rad ${radAt(z).toFixed(2)}`);
  }

  // 6. Geometry per part, with new UVs for the painted parts.
  const finTris = partTris('fin');
  const fb = bounds(finTris.flatMap((t) => t.p));
  const bodyLen = zHi - zLo;
  const fuselageUv = (p: V3): [number, number] => {
    const th = ((Math.atan2(p[0], p[1] - axisAt(p[2])) * 180) / Math.PI + 360) % 360;
    return [(p[2] - zLo) / bodyLen, 1 - th / 360];
  };
  const finUv = (p: V3): [number, number] => [(p[2] - fb.lo[2]) / (fb.hi[2] - fb.lo[2] || 1), (p[1] - fb.lo[1]) / (fb.hi[1] - fb.lo[1] || 1)];

  const out = new Document();
  const buf = out.createBuffer();
  const scene = out.createScene();
  const texCache = new Map<Texture, Texture>();
  const matCache = new Map<Material | null, Material>();
  const restMat = (m: Material | null) => {
    if (!matCache.has(m)) {
      const nm = out.createMaterial(m?.getName() || 'rest').setRoughnessFactor(0.6).setMetallicFactor(0);
      if (m) {
        nm.setBaseColorFactor(m.getBaseColorFactor());
        const t = m.getBaseColorTexture();
        if (t) {
          if (!texCache.has(t)) texCache.set(t, out.createTexture(t.getName()).setImage(t.getImage()!).setMimeType(t.getMimeType()));
          nm.setBaseColorTexture(texCache.get(t)!);
        }
      }
      matCache.set(m, nm);
    }
    return matCache.get(m)!;
  };
  const prim = (ts: Tri[], uvOf: ((p: V3) => [number, number]) | 'keep', material: Material, wrapV: boolean): Primitive => {
    const P: number[] = [];
    const N: number[] = [];
    const U: number[] = [];
    for (const t of ts) {
      let uvs = uvOf === 'keep' ? t.uv : t.p.map(uvOf);
      // Around the crown the angle wraps from 360° to 0°: keep each triangle on one side.
      if (uvs && wrapV) {
        const vs = uvs.map((u) => u[1]);
        if (Math.max(...vs) - Math.min(...vs) > 0.5) uvs = uvs.map(([u, v]) => [u, v > 0.5 ? v - 1 : v]);
      }
      for (let i = 0; i < 3; i++) {
        P.push(...t.p[i]!);
        N.push(...t.n[i]!);
        if (uvs) U.push(...uvs[i]!);
      }
    }
    const p = out
      .createPrimitive()
      .setAttribute('POSITION', out.createAccessor().setType('VEC3').setArray(new Float32Array(P)).setBuffer(buf))
      .setAttribute('NORMAL', out.createAccessor().setType('VEC3').setArray(new Float32Array(N)).setBuffer(buf))
      .setMaterial(material);
    if (U.length) p.setAttribute('TEXCOORD_0', out.createAccessor().setType('VEC2').setArray(new Float32Array(U)).setBuffer(buf));
    return p;
  };
  const addMesh = (name: string, prims: Primitive[]) => {
    if (!prims.length) return;
    const mesh = out.createMesh(name);
    prims.forEach((p) => mesh.addPrimitive(p));
    scene.addChild(out.createNode(name).setMesh(mesh));
  };
  addMesh('fuselage', [prim(bodyTris, fuselageUv, out.createMaterial('fuselage'), true)]);
  if (finTris.length) addMesh('fin', [prim(finTris, finUv, out.createMaterial('fin'), false)]);
  if (nacelles.length) addMesh('engines', [prim(partTris('engines'), 'keep', out.createMaterial('engines'), false)]);
  const restByMat = new Map<Material | null, Tri[]>();
  for (const t of partTris('rest')) {
    if (!restByMat.has(t.mat)) restByMat.set(t.mat, []);
    restByMat.get(t.mat)!.push(t);
  }
  addMesh('rest', [...restByMat].map(([m, ts]) => prim(ts, 'keep', restMat(m), false)));

  // 7. Where the lights and contrails go. One exhaust per engine: nacelle pieces side by side merge.
  const exhausts: V3[] = [];
  for (const sh of nacelles) {
    const c0: V3 = [(sh.lo[0] + sh.hi[0]) / 2, (sh.lo[1] + sh.hi[1]) / 2, sh.hi[2]];
    const same = exhausts.find((e) => Math.hypot(e[0] - c0[0], e[1] - c0[1]) < R * 0.8);
    if (!same) exhausts.push(c0);
    else same[2] = Math.max(same[2], c0[2]);
  }
  const restPts = partTris('rest').flatMap((t) => t.p);
  const tipR = restPts.reduce((a, p) => (p[0] > a[0] ? p : a), [-Infinity, 0, 0] as V3);
  const tipL = restPts.reduce((a, p) => (p[0] < a[0] ? p : a), [Infinity, 0, 0] as V3);
  const r2 = (v: V3) => v.map((x) => Math.round(x * 100) / 100);
  const meta = {
    length: L,
    radius: Math.round(R * 100) / 100,
    bodyLength: Math.round(bodyLen * 100) / 100,
    tipLeft: r2(tipL),
    tipRight: r2(tipR),
    tail: r2([0, axisAt(zHi - 0.3), zHi]),
    beaconTop: r2([0, axisAt(-L * 0.04) + radAt(-L * 0.04) + 0.15, -L * 0.04]),
    beaconBottom: r2([0, axisAt(L * 0.08) - radAt(L * 0.08) - 0.15, L * 0.08]),
    exhausts: exhausts.map(r2),
    // Fuselage cross-sections every 0.5 m from the nose: the UV axis height and radius there
    // (lets the painter place things by real height, like the cockpit windows on the nose).
    profile: {
      step: 0.5,
      axis: Array.from({ length: Math.ceil(bodyLen / 0.5) + 1 }, (_, i) => Math.round(axisAt(zLo + i * 0.5) * 100) / 100),
      rad: Array.from({ length: Math.ceil(bodyLen / 0.5) + 1 }, (_, i) => Math.round(radAt(zLo + i * 0.5) * 100) / 100),
    },
  };
  scene.setExtras(meta);
  fs.mkdirSync(OUT, { recursive: true });
  await io.write(path.join(OUT, `${key}.glb`), out);
  const counts = Object.fromEntries((['fuselage', 'fin', 'engines', 'rest'] as const).map((kd) => [kd, partTris(kd).length]));
  const size = fs.statSync(path.join(OUT, `${key}.glb`)).size;
  console.log(`${key}: ${(size / 1e6).toFixed(2)} MB`, counts, `R ${meta.radius} m, ${meta.exhausts.length} engines`);
}

const dir = path.resolve(process.argv[2] ?? 'data/models-raw');
const only = process.argv[3];
const io = new NodeIO();
for (const [key, spec] of Object.entries(MODELS)) {
  if (only && key !== only) continue;
  await processModel(key, spec, dir, io);
}
