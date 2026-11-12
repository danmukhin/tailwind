import * as THREE from 'three';
import type { Livery } from './liveries.ts';

/**
 * A procedural airliner (no model files to license), built in meters with:
 * +x right wing, +y up, -z nose; origin at the middle of the fuselage.
 *
 * Fuselage: cross-sections lofted along the length (drooped nose, upswept tail cone), UV-mapped
 * so a painted livery texture wraps it (airline name, windows, doors, cheatline).
 * Wings / tail: tapered, swept NACA-profile surfaces with winglets. Engines: lathed nacelles
 * with fan, spinner, exhaust cone and pylon.
 */
export interface PlaneSize {
  length: number;
  span: number;
  /** Four engines (747, A380, A340). */
  quad: boolean;
}

export function sizeForType(typeCode: string | null, widebody: boolean): PlaneSize {
  const t = typeCode ?? '';
  if (/^(A388|B74[48S]|B748|A34[0-6]|A343|A346)$/.test(t)) return { length: 70, span: 66, quad: true };
  if (widebody) return { length: 60, span: 58, quad: false };
  if (/^(CRJ|E1|E7|E13|E14|E17|E75|DH8|AT7|SB20|B190)/.test(t)) return { length: 31, span: 27, quad: false };
  if (/^(A321|A21N|B739|B39M|B753|B752)$/.test(t)) return { length: 44, span: 36, quad: false };
  return { length: 39, span: 35, quad: false };
}

export interface PlaneModel {
  group: THREE.Group;
  /** Engine exhaust points in model space (for contrails). */
  exhausts: THREE.Vector3[];
  /** Blink strobes/beacon and size the light glows for day or night. */
  update(timeS: number, dark: boolean): void;
  /** How strongly the paint reflects the environment (dimmer at night). */
  setReflections(k: number): void;
  dispose(): void;
}

const DEG = Math.PI / 180;

export function buildPlane(size: PlaneSize, livery: Livery, brand: string): PlaneModel {
  const { length: L, span: S, quad } = size;
  const r = L * 0.052; // fuselage radius
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);
  const reflective: THREE.MeshStandardMaterial[] = [];
  const pbr = (opts: THREE.MeshPhysicalMaterialParameters) => {
    const m = track(new THREE.MeshPhysicalMaterial(opts));
    reflective.push(m);
    return m;
  };

  // ── Fuselage with painted livery ──
  const { tex: liveryTex, windows: windowTex } = paintLivery(livery, brand, L, r);
  track(liveryTex);
  track(windowTex);
  // Cabin windows glow warm at night (emissive map = the windows only).
  const fuselageMat = pbr({
    map: liveryTex,
    // Satin airline paint: a soft sheen, not a mirror (a strong clearcoat hid the livery).
    roughness: 0.48,
    metalness: 0,
    clearcoat: 0.25,
    clearcoatRoughness: 0.35,
    emissiveMap: windowTex,
    emissive: new THREE.Color('#FFC77A'),
    emissiveIntensity: 0,
  });
  const fuselage = new THREE.Mesh(track(fuselageGeometry(L, r)), fuselageMat);
  group.add(fuselage);

  // Belly fairing (wing-to-body), in the belly color.
  const fairing = new THREE.Mesh(track(new THREE.SphereGeometry(1, 32, 16)), pbr({ color: livery.belly, roughness: 0.35, metalness: 0.05, clearcoat: 0.6 }));
  fairing.scale.set(r * 0.62, r * 0.42, L * 0.13);
  fairing.position.set(0, -r * 0.72, L * 0.04);
  group.add(fairing);

  // ── Wings ──
  const wingMat = pbr({ color: '#BFC4CB', roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide });
  // The main wing gets painted detail (it fills the window-seat view up close).
  const mainWingMat = pbr({ map: track(paintWing()), roughness: 0.52, metalness: 0.15, side: THREE.DoubleSide });
  const sweep = 27;
  const wingRootX = r * 0.55;
  const wingY = -r * 0.55;
  const wingLE = -L * 0.07;
  const wing = {
    rootX: wingRootX,
    semi: S / 2,
    rootChord: L * 0.19,
    tipChord: L * 0.055,
    sweepDeg: sweep,
    dihedralDeg: 5.5,
    thickRoot: 0.13,
    thickTip: 0.09,
  };
  const wingGeo = track(liftingSurface(wing, false, true));
  // Winglet: a small surface standing up at the tip.
  const tip = surfacePoint(wing, 1);
  const wingletGeo = track(
    liftingSurface({ rootX: 0, semi: Math.max(1.6, S * 0.07), rootChord: wing.tipChord * 0.95, tipChord: wing.tipChord * 0.35, sweepDeg: 38, dihedralDeg: 0, thickRoot: 0.08, thickTip: 0.06 }),
  );
  wingletGeo.rotateZ(80 * DEG);
  wingletGeo.translate(tip.x, tip.y, tip.z);
  // Flap track fairings: small canoes under the trailing edge.
  const canoeGeo = track(new THREE.SphereGeometry(1, 14, 8));

  for (const side of [1, -1]) {
    const w = new THREE.Group();
    w.scale.x = side;
    w.position.set(0, wingY, wingLE);
    w.add(new THREE.Mesh(wingGeo, mainWingMat), new THREE.Mesh(wingletGeo, wingMat));
    for (const f of [0.35, 0.55, 0.75]) {
      const p = surfacePoint(wing, f);
      const chord = THREE.MathUtils.lerp(wing.rootChord, wing.tipChord, f);
      const canoe = new THREE.Mesh(canoeGeo, wingMat);
      canoe.scale.set(0.22, 0.28, chord * 0.42);
      canoe.position.set(p.x, p.y - 0.25, p.z + chord * 0.85);
      w.add(canoe);
    }
    group.add(w);
  }

  // ── Tail: horizontal stabilizers and fin (fin carries the tail livery texture) ──
  const stab = { rootX: r * 0.3, semi: L * 0.17, rootChord: L * 0.1, tipChord: L * 0.04, sweepDeg: 32, dihedralDeg: 6, thickRoot: 0.1, thickTip: 0.08 };
  const stabGeo = track(liftingSurface(stab));
  for (const side of [1, -1]) {
    const m = new THREE.Mesh(stabGeo, wingMat);
    m.scale.x = side;
    m.position.set(0, r * 0.32, L * 0.355);
    group.add(m);
  }
  const finSpec = { rootX: 0, semi: L * 0.165, rootChord: L * 0.17, tipChord: L * 0.065, sweepDeg: 38, dihedralDeg: 0, thickRoot: 0.11, thickTip: 0.09 };
  const finGeo = track(liftingSurface(finSpec, true));
  finGeo.rotateZ(Math.PI / 2); // span along +y
  const finTex = track(paintTail(livery));
  // Tail logo lights: the fin glows softly with its own colors at night.
  const finMat = pbr({ map: finTex, emissiveMap: finTex, emissive: new THREE.Color('#FFFFFF'), emissiveIntensity: 0, roughness: 0.48, metalness: 0, clearcoat: 0.25, clearcoatRoughness: 0.35, side: THREE.DoubleSide });
  const fin = new THREE.Mesh(finGeo, finMat);
  fin.position.set(0, r * 0.55, L * 0.24);
  group.add(fin);

  // ── Engines on pylons ──
  const engR = r * (L > 55 ? 0.62 : 0.52);
  const engLen = L * (L > 55 ? 0.13 : 0.12);
  const nacelleGeo = track(nacelleGeometry(engR, engLen));
  const nacelleMat = pbr({ color: livery.engines, roughness: 0.45, metalness: 0.05, clearcoat: 0.25, clearcoatRoughness: 0.35, side: THREE.DoubleSide });
  const lipMat = pbr({ color: '#D3D7DD', roughness: 0.2, metalness: 0.9 });
  const fanMat = pbr({ color: '#14171D', roughness: 0.5, metalness: 0.6 });
  const metalMat = pbr({ color: '#5A5F68', roughness: 0.35, metalness: 0.85 });
  const lipGeo = track(new THREE.TorusGeometry(engR * 0.93, engR * 0.07, 10, 40));
  const fanGeo = track(new THREE.CircleGeometry(engR * 0.88, 40));
  const spinnerGeo = track(new THREE.ConeGeometry(engR * 0.26, engR * 0.6, 24));
  const plugGeo = track(new THREE.ConeGeometry(engR * 0.3, engLen * 0.35, 20));
  const pylonGeo = track(new THREE.BoxGeometry(engR * 0.22, engR * 0.9, engLen * 0.95));

  const exhausts: THREE.Vector3[] = [];
  const stations = quad ? [0.31, 0.6] : [0.34];
  for (const side of [1, -1]) {
    for (const f of stations) {
      const p = surfacePoint(wing, (f * (S / 2) - wing.rootX) / (wing.semi - wing.rootX));
      const x = side * p.x;
      const ex = new THREE.Group();
      ex.position.set(x, wingY + p.y - engR * 1.18, wingLE + p.z - engLen * 0.28);
      const nacelle = new THREE.Mesh(nacelleGeo, nacelleMat);
      const lip = new THREE.Mesh(lipGeo, lipMat);
      lip.position.z = -engLen / 2;
      const fan = new THREE.Mesh(fanGeo, fanMat);
      fan.position.z = -engLen / 2 + engLen * 0.07;
      fan.rotation.y = Math.PI;
      const spinner = new THREE.Mesh(spinnerGeo, metalMat);
      spinner.rotation.x = -Math.PI / 2;
      spinner.position.z = -engLen / 2 + engLen * 0.02;
      const plug = new THREE.Mesh(plugGeo, metalMat);
      plug.rotation.x = Math.PI / 2;
      plug.position.z = engLen / 2 + engLen * 0.14;
      const pylon = new THREE.Mesh(pylonGeo, wingMat);
      pylon.position.set(0, engR * 0.95, engLen * 0.1);
      ex.add(nacelle, lip, fan, spinner, plug, pylon);
      group.add(ex);
      exhausts.push(new THREE.Vector3(ex.position.x, ex.position.y, ex.position.z + engLen * 0.6));
    }
  }

  // ── Lights: nav (red left, green right), white strobes, red beacon — small points with a soft glow ──
  const glowTex = track(makeGlowTexture());
  const bulbGeo = track(new THREE.SphereGeometry(0.16, 10, 8));
  const lights: { sprite: THREE.Sprite; kind: 'nav' | 'strobe' | 'beacon' }[] = [];
  const light = (color: string, pos: THREE.Vector3, kind: 'nav' | 'strobe' | 'beacon') => {
    const bulb = new THREE.Mesh(bulbGeo, track(new THREE.MeshBasicMaterial({ color })));
    bulb.position.copy(pos);
    const sprite = new THREE.Sprite(
      track(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending })),
    );
    sprite.position.copy(pos);
    group.add(bulb, sprite);
    lights.push({ sprite, kind });
    return bulb;
  };
  const tipPos = (side: number) => {
    const t = surfacePoint(wing, 1);
    return new THREE.Vector3(side * (t.x + 0.3), wingY + t.y + 0.2, wingLE + t.z + wing.tipChord * 0.15);
  };
  light('#FF2A2A', tipPos(-1), 'nav');
  light('#2BFF6E', tipPos(1), 'nav');
  for (const side of [-1, 1]) light('#FFFFFF', tipPos(side).add(new THREE.Vector3(0, 0, wing.tipChord * 0.6)), 'strobe');
  light('#FFFFFF', new THREE.Vector3(0, r * 0.62 * 0.9, L * 0.5), 'strobe');
  light('#FF1E1E', new THREE.Vector3(0, r * 1.05, -L * 0.04), 'beacon');
  light('#FF1E1E', new THREE.Vector3(0, -r * 1.12, L * 0.08), 'beacon');

  return {
    group,
    exhausts,
    update(t, dark) {
      fuselageMat.emissiveIntensity = dark ? 1.6 : 0;
      finMat.emissiveIntensity = dark ? 0.32 : 0;
      const ph = t % 1.2;
      const strobeOn = ph < 0.05 || (ph > 0.13 && ph < 0.18); // double flash
      const beaconOn = t % 1 < 0.14;
      for (const l of lights) {
        const base = l.kind === 'nav' ? (dark ? 3.2 : 1.1) : l.kind === 'strobe' ? (dark ? 6 : 3) : dark ? 3 : 1.3;
        const on = l.kind === 'nav' || (l.kind === 'strobe' ? strobeOn : beaconOn);
        l.sprite.visible = on;
        l.sprite.scale.setScalar(base);
      }
    },
    setReflections(k) {
      // Sky reflections stay subtle so the livery colors read true.
      for (const m of reflective) m.envMapIntensity = k * 0.45;
    },
    dispose() {
      group.removeFromParent();
      disposables.forEach((d) => d.dispose());
    },
  };
}

// ─── Geometry builders ───────────────────────────────────────────────────────

/** Fuselage cross-section at t (0 = nose tip, 1 = tail): radius and center height. */
function section(t: number, r: number) {
  if (t < 0.15) {
    const k = t / 0.15;
    // Ogive-like taper (pointed, not a round cap), with the tip dropped below the axis.
    return { rad: r * Math.pow(1 - Math.pow(1 - k, 2.2), 0.62), cy: -r * 0.42 * Math.pow(1 - k, 1.7) };
  }
  if (t < 0.7) return { rad: r, cy: 0 };
  const k = (t - 0.7) / 0.3;
  return { rad: r * (1 - 0.86 * Math.pow(k, 1.35)), cy: r * 0.62 * Math.pow(k, 1.6) };
}

/** Lofted fuselage: rings of vertices along z, UV u = along length, v = around (top = 1). */
function fuselageGeometry(L: number, r: number) {
  const STATIONS = 96;
  const SEG = 56;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= STATIONS; i++) {
    // Cosine spacing: more rings at the rounded nose and tail.
    const t = 0.5 - 0.5 * Math.cos((Math.PI * i) / STATIONS);
    const { rad, cy } = i === STATIONS ? { rad: 0, cy: section(1, r).cy } : section(t, r);
    const z = -L / 2 + t * L;
    for (let j = 0; j <= SEG; j++) {
      const th = (j / SEG) * Math.PI * 2;
      pos.push(rad * Math.sin(th), cy + rad * Math.cos(th) * 1.04, z);
      uv.push(t, 1 - j / SEG);
    }
  }
  const row = SEG + 1;
  for (let i = 0; i < STATIONS; i++) {
    for (let j = 0; j < SEG; j++) {
      const a = i * row + j;
      const b = a + row;
      idx.push(a, b, a + 1, a + 1, b, b + 1); // outward-facing
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

interface SurfaceSpec {
  rootX: number;
  semi: number;
  rootChord: number;
  tipChord: number;
  sweepDeg: number;
  dihedralDeg: number;
  thickRoot: number;
  thickTip: number;
}

/** Leading-edge point of a lifting surface at span fraction f (0 root, 1 tip). */
function surfacePoint(s: SurfaceSpec, f: number) {
  const x = s.rootX + f * (s.semi - s.rootX);
  const d = x - s.rootX;
  return { x, y: d * Math.tan(s.dihedralDeg * DEG), z: d * Math.tan(s.sweepDeg * DEG) };
}

/** NACA 4-digit half-thickness at chord fraction x, for thickness ratio t. */
const naca = (x: number, t: number) =>
  5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);

/**
 * Tapered, swept wing-like surface spanning +x with an airfoil cross-section (chord along +z).
 * UVs: u = position over the whole surface's z extent (so tail paint lines up with the fuselage),
 * or with `chordUV` the chord fraction of each section (0 leading edge, 1 trailing edge); v = span fraction.
 */
function liftingSurface(s: SurfaceSpec, symmetric = false, chordUV = false) {
  const SPAN = 14;
  const P = 28; // points per airfoil side
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const zMax = surfacePoint(s, 1).z + s.tipChord;
  const zMin = 0;
  const ring = P * 2;
  for (let i = 0; i <= SPAN; i++) {
    const f = i / SPAN;
    const p = surfacePoint(s, f);
    const chord = THREE.MathUtils.lerp(s.rootChord, s.tipChord, f);
    const thick = THREE.MathUtils.lerp(s.thickRoot, s.thickTip, f);
    // Upper surface TE → LE, then lower LE → TE (cosine-spaced for a round nose).
    for (let k = 0; k < ring; k++) {
      const upper = k < P;
      const q = upper ? 1 - k / (P - 1) : (k - P) / (P - 1);
      const xc = 0.5 - 0.5 * Math.cos(Math.PI * q);
      // Wings get a flatter lower surface; the fin is symmetric.
      const yt = naca(xc, thick) * chord * (upper ? 1 : symmetric ? -1 : -0.72);
      const z = p.z + xc * chord;
      pos.push(p.x, p.y + yt, z);
      uv.push(chordUV ? xc : (z - zMin) / (zMax - zMin), f);
    }
  }
  for (let i = 0; i < SPAN; i++) {
    for (let k = 0; k < ring; k++) {
      const a = i * ring + k;
      const b = i * ring + ((k + 1) % ring);
      const c = a + ring;
      const d = b + ring;
      idx.push(a, c, b, b, c, d);
    }
  }
  // Close root and tip with fans.
  const cap = (i: number, flip: boolean) => {
    const center = pos.length / 3;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let k = 0; k < ring; k++) {
      cx += pos[(i * ring + k) * 3]!;
      cy += pos[(i * ring + k) * 3 + 1]!;
      cz += pos[(i * ring + k) * 3 + 2]!;
    }
    pos.push(cx / ring, cy / ring, cz / ring);
    uv.push(0.5, i === 0 ? 0 : 1);
    for (let k = 0; k < ring; k++) {
      const a = i * ring + k;
      const b = i * ring + ((k + 1) % ring);
      if (flip) idx.push(center, b, a);
      else idx.push(center, a, b);
    }
  };
  cap(0, true);
  cap(SPAN, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Engine nacelle shell: lathed profile, intake at -z, nozzle at +z. */
function nacelleGeometry(R: number, len: number) {
  const prof: [number, number][] = [
    [0.9, 0.5],
    [0.99, 0.45],
    [1.0, 0.3],
    [0.98, 0.05],
    [0.86, -0.25],
    [0.7, -0.42],
    [0.62, -0.5],
  ];
  const g = new THREE.LatheGeometry(prof.map(([rad, y]) => new THREE.Vector2(rad * R, y * len)), 40);
  g.rotateX(-Math.PI / 2); // +y (intake) → -z
  return g;
}

// ─── Livery painting ─────────────────────────────────────────────────────────

/**
 * Paint the fuselage texture. Canvas x = along the fuselage (nose left, tail right);
 * canvas y = around it (top edge = crown, H/4 = right side, H/2 = belly, 3H/4 = left side).
 * Text on the right side is mirrored horizontally and on the left side flipped vertically,
 * so it reads correctly from both sides.
 */
function paintLivery(livery: Livery, brand: string, L: number, r: number) {
  const W = 4096;
  const H = 1024;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  // Second canvas, half resolution: just the cabin windows (white on black) for the night glow.
  const wc = document.createElement('canvas');
  wc.width = W / 2;
  wc.height = H / 2;
  const wctx = wc.getContext('2d')!;
  wctx.fillStyle = '#000';
  wctx.fillRect(0, 0, wc.width, wc.height);
  wctx.scale(0.5, 0.5);
  const circumference = 2 * Math.PI * r;
  const mx = (m: number) => (m / L) * W; // meters along → px
  const my = (m: number) => (m / circumference) * H; // meters around → px
  const yAt = (deg: number) => (deg / 360) * H; // angle from crown → px

  const draw = () => {
    ctx.fillStyle = livery.body;
    ctx.fillRect(0, 0, W, H);

    // Belly (≈ 112°–248° from the crown).
    ctx.fillStyle = livery.belly;
    ctx.fillRect(0, yAt(112), W, yAt(248) - yAt(112));

    // Cheatline along both sides.
    ctx.fillStyle = livery.accent;
    for (const deg of [104, 256]) ctx.fillRect(mx(L * 0.1), yAt(deg) - my(0.09), W, my(0.18));

    // Cabin windows and doors.
    const win = '#1B2130';
    const winW = mx(0.26);
    const winH = my(0.36);
    const pitch = mx(0.53);
    const doors = [L * 0.145, L * 0.42, L * 0.735].map(mx);
    for (const deg of [74, 286]) {
      const cy = yAt(deg);
      for (let x = mx(L * 0.17); x < mx(L * 0.71); x += pitch) {
        if (doors.some((d) => Math.abs(d - x) < mx(0.75))) continue;
        roundRect(ctx, x - winW / 2, cy - winH / 2, winW, winH, winW * 0.45, win);
        roundRect(wctx, x - winW / 2, cy - winH / 2, winW, winH, winW * 0.45, '#FFFFFF');
      }
      // Door outlines.
      ctx.strokeStyle = shade(livery.body, -40);
      ctx.lineWidth = 3;
      for (const d of [doors[0]!, doors[2]!]) ctx.strokeRect(d - mx(0.43), cy - my(1.0), mx(0.86), my(1.9));
    }

    // Cockpit windows: three panes per side, plus the windshield across the crown.
    ctx.fillStyle = '#121722';
    for (const side of [1, -1]) {
      for (let i = 0; i < 3; i++) {
        const x0 = mx(L * (0.062 + i * 0.012));
        const top = side === 1 ? yAt(38 + i * 2) : yAt(322 - i * 2);
        const bot = side === 1 ? yAt(66) : yAt(294);
        ctx.beginPath();
        ctx.moveTo(x0, top);
        ctx.lineTo(x0 + mx(L * 0.011), top);
        ctx.lineTo(x0 + mx(L * 0.011), bot);
        ctx.lineTo(x0 - mx(L * 0.004), bot);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.fillRect(mx(L * 0.058), 0, mx(L * 0.018), yAt(30));
    ctx.fillRect(mx(L * 0.058), yAt(330), mx(L * 0.018), H - yAt(330));

    // Airline name, large, above the windows on both sides.
    const textColor = luminance(livery.body) < 0.45 ? '#FFFFFF' : livery.tail;
    const fontPx = my(1.7);
    ctx.font = `700 ${fontPx}px "Barlow Semi Condensed", "Arial Black", Arial, sans-serif`;
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tx = mx(L * 0.37);
    // Canvas x has more px per meter than canvas y; stretch x so letters keep their shape.
    const kx = W / L / (H / circumference);
    const maxW = mx(L * 0.42) / kx;
    // Right side: mirror horizontally.
    ctx.save();
    ctx.translate(tx, yAt(44));
    ctx.scale(-kx, 1);
    ctx.fillText(brand, 0, 0, maxW);
    ctx.restore();
    // Left side: flip vertically.
    ctx.save();
    ctx.translate(tx, yAt(316));
    ctx.scale(kx, -1);
    ctx.fillText(brand, 0, 0, maxW);
    ctx.restore();
  };

  draw();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const windows = new THREE.CanvasTexture(wc);
  windows.colorSpace = THREE.SRGBColorSpace;
  // Repaint once the brand font has loaded, if it wasn't ready yet.
  if (document.fonts && !document.fonts.check('700 40px "Barlow Semi Condensed"')) {
    void document.fonts.load('700 40px "Barlow Semi Condensed"').then(() => {
      draw();
      tex.needsUpdate = true;
    });
  }
  return { tex, windows };
}

/** Tail fin texture: tail color with an accent band and ring (symmetric, so it reads on both sides). */
/**
 * Wing skin (u = chord fraction, v = span from root): leading-edge slats, panel seams, the flap and
 * aileron hinge line with segment cuts, and the black walkway outline near the root.
 */
function paintWing() {
  const W = 1024;
  const H = 1024;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  // Canvas y = span from the root (textures are flipped on upload).
  ctx.translate(0, H);
  ctx.scale(1, -1);
  const line = (u0: number, v0: number, u1: number, v1: number, color: string, w: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(u0 * W, v0 * H);
    ctx.lineTo(u1 * W, v1 * H);
    ctx.stroke();
  };
  const SLAT = 0.09;
  const HINGE = 0.74;
  ctx.fillStyle = '#CDD2D9';
  ctx.fillRect(0, 0, W, H);
  // Bare-metal slats along the leading edge, slightly brighter.
  ctx.fillStyle = '#DADEE4';
  ctx.fillRect(0, 0, SLAT * W, H);
  // Flaps (inboard) and ailerons (outboard): a touch darker.
  ctx.fillStyle = '#C2C7CF';
  ctx.fillRect(HINGE * W, 0, (1 - HINGE) * W, H);
  // Faint mottling so big surfaces don't read as flat plastic.
  for (let i = 0; i < 260; i++) {
    ctx.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '90,98,110'},${0.025 + Math.random() * 0.03})`;
    ctx.fillRect(Math.random() * W, Math.random() * H, 20 + Math.random() * 120, 6 + Math.random() * 40);
  }
  // Spars and panel seams.
  line(SLAT, 0, SLAT, 1, '#A9B0B9', 2.5);
  for (const u of [0.22, 0.58]) line(u, 0, u, 1, '#BDC3CB', 1.5);
  for (let v = 0.07; v < 1; v += 0.072) line(SLAT, v, HINGE, v, '#BFC5CD', 1.2);
  // Hinge line and the cuts between flap / aileron / spoiler segments.
  line(HINGE, 0, HINGE, 1, '#8F96A0', 3.5);
  for (const v of [0.05, 0.3, 0.56, 0.74]) line(HINGE, v, 1, v, '#858C96', 3);
  for (let v = 0.08; v < 0.72; v += 0.11) line(0.62, v, HINGE, v, '#A3AAB4', 2);
  line(0.62, 0.08, 0.62, 0.71, '#A3AAB4', 2);
  for (const v of [0.14, 0.32, 0.5, 0.68, 0.86]) line(0, v, SLAT, v, '#A4ABB4', 2);
  // Walkway outline over the inboard wing.
  ctx.strokeStyle = '#30353D';
  ctx.lineWidth = 5;
  ctx.strokeRect(0.2 * W, 0.015 * H, 0.36 * W, 0.2 * H);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function paintTail(livery: Livery) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = livery.tail;
  ctx.fillRect(0, 0, 512, 512);
  // u = chordwise (LE left → TE right), v = height (texture flipY: canvas top = tip).
  ctx.fillStyle = livery.accent;
  ctx.beginPath();
  ctx.moveTo(0, 470);
  ctx.lineTo(512, 300);
  ctx.lineTo(512, 360);
  ctx.lineTo(0, 512);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = livery.accent;
  ctx.lineWidth = 26;
  ctx.beginPath();
  ctx.arc(330, 190, 70, 0, Math.PI * 2);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.12, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.25)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rad: number, fill: string) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, rad);
  ctx.fill();
}

function luminance(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (s: number) => Math.max(0, Math.min(255, ((n >> s) & 255) + amt));
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}
