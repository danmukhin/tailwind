import { useEffect, useState } from 'react';

/**
 * Which way a plane faces in its photo, so a card cropped to fill can keep the cockpit in frame.
 * The photo is read through the API's pass-through (/api/photo, since Planespotters sends no CORS
 * header) and shrunk to a small canvas. Then:
 *  1. Anything unlike the rest of its row is "plane" (rows are mostly sky, runway or city).
 *  2. The plane is the biggest connected patch of those (not one that runs into the top edge,
 *     which is a busy skyline).
 *  3. Its long axis comes from the spread of its pixels, so climbing or banking planes work too.
 *  4. The tail end is taller across that axis (fin and tailplane) than the nose end (just the
 *     fuselage), so the cockpit is at the slimmer end.
 * When neither end is clearly taller, the answer is "don't know" and the card stays centred.
 * Answers are kept in localStorage, so each photo is looked at once per browser.
 */
export interface NoseFix {
  /** Which side of the photo the cockpit is on. */
  side: 'left' | 'right';
}

const KEY = 'tailwind.nose.v2';
const W = 150;
const H = 100;
let saved: Record<string, NoseFix | null> | null = null;
const pending = new Map<string, Promise<NoseFix | null>>();

function load(): Record<string, NoseFix | null> {
  if (saved) return saved;
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, NoseFix | null>;
  } catch {
    saved = {};
  }
  return saved;
}

function remember(url: string, fix: NoseFix | null) {
  const all = load();
  all[url] = fix;
  const keys = Object.keys(all);
  // Keep the newest few hundred.
  for (const k of keys.slice(0, Math.max(0, keys.length - 400))) delete all[k];
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage full: just don't remember */
  }
}

/**
 * Finds the cockpit in an RGBA image of size w × h (exported for testing). Tries again with a
 * stricter idea of "plane" when the first pass can't tell, which can pull a plane apart from a
 * busy skyline behind it.
 */
export function findNose(px: Uint8ClampedArray, w: number, h: number): NoseFix | null {
  return findNoseAt(px, w, h, 38) ?? findNoseAt(px, w, h, 70);
}

function findNoseAt(px: Uint8ClampedArray, w: number, h: number, threshold: number): NoseFix | null {
  const at = (x: number, y: number) => (y * w + x) * 4;
  // 1. Plane pixels: far from their row's median colour.
  const fg = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const ch = [0, 1, 2].map((c) => {
      const v: number[] = [];
      for (let x = 0; x < w; x++) v.push(px[at(x, y) + c] ?? 0);
      return v.sort((a, b) => a - b)[w >> 1] ?? 0;
    });
    const [r0 = 0, g0 = 0, b0 = 0] = ch;
    for (let x = 0; x < w; x++) {
      const i = at(x, y);
      const d = Math.hypot((px[i] ?? 0) - r0, (px[i + 1] ?? 0) - g0, (px[i + 2] ?? 0) - b0);
      fg[y * w + x] = d > threshold ? 1 : 0;
    }
  }
  // 2. The plane: the biggest connected patch of plane pixels that doesn't run into the photo's
  //    top edge (a busy skyline does, and is skipped).
  const seen = new Uint8Array(w * h);
  let plane: number[] = [];
  const stack: number[] = [];
  for (let start = 0; start < w * h; start++) {
    if (!fg[start] || seen[start]) continue;
    const patch: number[] = [];
    let touchesTop = false;
    seen[start] = 1;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      patch.push(i);
      const x = i % w;
      const y = (i - x) / w;
      if (y === 0) touchesTop = true;
      if (x > 0 && fg[i - 1] && !seen[i - 1]) (seen[i - 1] = 1), stack.push(i - 1);
      if (x < w - 1 && fg[i + 1] && !seen[i + 1]) (seen[i + 1] = 1), stack.push(i + 1);
      if (y > 0 && fg[i - w] && !seen[i - w]) (seen[i - w] = 1), stack.push(i - w);
      if (y < h - 1 && fg[i + w] && !seen[i + w]) (seen[i + w] = 1), stack.push(i + w);
    }
    // A patch running into the top edge is the skyline, not the plane.
    if (!touchesTop && patch.length > plane.length) plane = patch;
  }
  // Too small, or it's the background (it fills most of the photo).
  if (plane.length < w * h * 0.03 || plane.length > w * h * 0.6) return null;

  // 3. The plane's long axis (it may be climbing or banking), from the spread of its pixels.
  let mx = 0;
  let my = 0;
  for (const i of plane) {
    mx += i % w;
    my += Math.floor(i / w);
  }
  mx /= plane.length;
  my /= plane.length;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const i of plane) {
    const dx = (i % w) - mx;
    const dy = Math.floor(i / w) - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const ax = Math.cos(angle);
  const ay = Math.sin(angle);
  // Along (u) and across (v) the axis, with u growing to the right.
  const flip = ax < 0 ? -1 : 1;
  let uMin = Infinity;
  let uMax = -Infinity;
  const uv = plane.map((i) => {
    const dx = (i % w) - mx;
    const dy = Math.floor(i / w) - my;
    const u = flip * (dx * ax + dy * ay);
    const v = -dx * ay + dy * ax;
    uMin = Math.min(uMin, u);
    uMax = Math.max(uMax, u);
    return [u, v] as const;
  });
  const length = uMax - uMin;
  if (length < w * 0.35) return null;

  // 4. How tall the plane is across its axis near each end: the tail carries the fin and the
  //    tailplane, the nose only the fuselage. The cockpit is at the slimmer end.
  const end = (lo: number, hi: number) => {
    let vMin = Infinity;
    let vMax = -Infinity;
    for (const [u, v] of uv) {
      if (u < lo || u > hi) continue;
      vMin = Math.min(vMin, v);
      vMax = Math.max(vMax, v);
    }
    return { height: vMax - vMin };
  };
  const left = end(uMin, uMin + length * 0.16);
  const right = end(uMax - length * 0.16, uMax);
  const taller = Math.max(left.height, right.height);
  const slimmer = Math.min(left.height, right.height);
  if (!(taller > 0) || taller < slimmer * 1.35) return null;
  return { side: left.height < right.height ? 'left' : 'right' };
}

function analyse(url: string): Promise<NoseFix | null> {
  const known = load();
  if (url in known) return Promise.resolve(known[url] ?? null);
  const running = pending.get(url);
  if (running) return running;
  const job = new Promise<NoseFix | null>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = W;
        canvas.height = H;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, W, H);
        const fix = findNose(ctx.getImageData(0, 0, W, H).data, W, H);
        remember(url, fix);
        resolve(fix);
      } catch {
        resolve(null);
      }
    };
    // Not remembered: the pass-through may just be down for now.
    img.onerror = () => resolve(null);
    img.src = `/api/photo?url=${encodeURIComponent(url)}`;
  }).finally(() => pending.delete(url));
  pending.set(url, job);
  return job;
}

/** The cockpit's place in a photo: undefined while looking, null when it can't tell. */
export function useNoseFix(url: string | null | undefined): NoseFix | null | undefined {
  const [fix, setFix] = useState<NoseFix | null | undefined>(() => (url ? load()[url] : null));
  useEffect(() => {
    if (!url) return setFix(null);
    let live = true;
    const known = load();
    if (url in known) setFix(known[url]);
    else {
      setFix(undefined);
      void analyse(url).then((f) => live && setFix(f));
    }
    return () => {
      live = false;
    };
  }, [url]);
  return fix;
}

/**
 * The CSS object-position for a photo cropped to fill a card: slid all the way to the cockpit's
 * side (spotters frame the plane to fill the width, so the nose sits near that edge), and centred
 * when it can't tell.
 */
export function cockpitPosition(fix: NoseFix | null | undefined): string {
  return fix?.side === 'left' ? '0% 50%' : fix?.side === 'right' ? '100% 50%' : '50% 50%';
}
