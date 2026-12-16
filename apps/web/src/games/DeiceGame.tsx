import { planeShapeFor, type PlaneShape, type RarityTier } from '@tw/shared';
import gsap from 'gsap';
import { useEffect, useRef } from 'react';
import { DANGER, INK, JADE, PLANE_PATHS, SKY_100 } from '../lib/format.ts';
import { gameLoop, gameSfx } from '../lib/gameSound.ts';
import { useReducedMotion } from '../lib/motion.ts';
import type { MiniGameProps } from './index.ts';
import { gamePace, wobbleRules } from '../lib/gamePace.ts';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * De-ice, by rarity. patches: frost patches on the plane, size: their radius (units; the panel
 * is 100), seconds: the departure clock, regrow: how fast frost you've left half-sprayed grows
 * back (units per second; 0 = it doesn't), snow: from rare, seconds between snowfalls (0 = no
 * snow). Made much harder 2026-12-13 (the user: "de ice is basically impossible to lose"), then
 * fixed the same day (the user: legendary "is just impossible"): every cleared patch used to
 * refreeze on its own timer, faster than you could clear the rest. Now it's snowing: one flake at a
 * time lands on a spot you've cleared, with a shrinking ring showing where, and spraying the spot as
 * it lands keeps it clear. The work stays bounded, so a quick, tidy sweep always wins.
 */
export const DEICE: Record<RarityTier, { patches: number; size: number; seconds: number; regrow: number; snow: number }> = {
  common: { patches: 6, size: 4.5, seconds: 9, regrow: 0.8, snow: 0 },
  uncommon: { patches: 7, size: 5, seconds: 9.5, regrow: 1.2, snow: 0 },
  rare: { patches: 7, size: 5, seconds: 10.5, regrow: 1.4, snow: 4.5 },
  epic: { patches: 8, size: 5.5, seconds: 11.5, regrow: 1.7, snow: 3.6 },
  legendary: { patches: 9, size: 5.5, seconds: 12, regrow: 2, snow: 3 },
};
/** Wobbled (Record perk): two rarities harder (lib/gamePace.ts), plus a second less on the clock. */
export const deiceRules = (tier: RarityTier, wobbled?: boolean) => wobbleRules(DEICE, tier, wobbled, (r) => ({ seconds: r.seconds - 1 }));

export function deiceSummary(tier: RarityTier, wobbled?: boolean): string {
  const p = deiceRules(tier, wobbled);
  return `${p.patches} icy patches in ${p.seconds} s.${p.snow ? ' It’s snowing: watch for flakes landing on cleared wing.' : ' Ice you leave grows back.'}`;
}

/** A snowfall is shown this long (a ring closing on the spot) before it lands. */
const SNOW_WARN = 1;
/** Snow lands as a patch this much of the original size. */
const SNOW_SIZE = 0.6;
/** Background flakes drifting down from rare up. */
const FLAKES = 14;

/** The plane is drawn this many times its 24-unit box, centred: it fills the panel. */
const S = 4;
const at = (v: number) => 50 + (v - 12) * S;
/** The right wing's midline, root to tip, in the plane's 24x24 box (the left one mirrors it). */
const WINGS: Record<PlaneShape, { root: readonly [number, number]; tip: readonly [number, number] }> = {
  narrowbody: { root: [13.35, 10.6], tip: [22, 14.5] },
  widebody: { root: [13.7, 10.5], tip: [22.5, 14.75] },
  jumbo: { root: [13.85, 10.4], tip: [22.8, 15] },
  rearEngine: { root: [13.2, 10.9], tip: [20.8, 14.2] },
  turboprop: { root: [13.15, 10.65], tip: [22, 10.6] },
};

/** Spray radius around the nozzle (about 30 px across on a 320 px panel). */
const BRUSH = 5;
/** How fast spraying shrinks a patch (units of radius per second). */
const RUB = 9;
/** A patch smaller than this is gone. */
const GONE = 1;
/** Arrow keys move the nozzle this many units per second. */
const KEY_SPEED = 55;
const TICK = 'M-2 0L-0.6 1.4L2.2 -1.4';
const TICK_S = 0.55;

interface Patch {
  x: number;
  y: number;
  r0: number;
  r: number;
  tickT: number;
}

/** Frost along both wings (and a patch or two on the fuselage), roughly evenly spaced. */
function layout(shape: PlaneShape, n: number, size: number): Patch[] {
  const w = WINGS[shape];
  const out: Patch[] = [];
  const jit = (a: number) => (Math.random() * 2 - 1) * a;
  const add = (x: number, y: number) => {
    const r0 = size * (0.85 + Math.random() * 0.3);
    out.push({ x, y, r0, r: r0, tickT: 99 });
  };
  const body = Math.floor(n / 5);
  const wing = n - body;
  const first = Math.random() < 0.5 ? 1 : -1;
  for (const side of [first, -first]) {
    const k = side === first ? Math.ceil(wing / 2) : Math.floor(wing / 2);
    for (let j = 0; j < k; j++) {
      const t = 0.14 + ((j + 0.5) / k) * 0.78 + jit(0.04);
      const wx = w.root[0] + (w.tip[0] - w.root[0]) * t;
      const wy = w.root[1] + (w.tip[1] - w.root[1]) * t;
      add(at(12 + side * (wx - 12)), at(wy) + jit(1.5));
    }
  }
  for (let j = 0; j < body; j++) add(at(12) + jit(1), at(5 + 11 * ((j + 0.5) / body)));
  return out;
}

/** Three crossed strokes: a frost crystal, sized to the patch. */
function crystal(r: number): string {
  let d = '';
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI) / 3 + 0.3;
    const cx = Math.cos(a) * r * 0.5;
    const cy = Math.sin(a) * r * 0.5;
    d += `M${(-cx).toFixed(2)} ${(-cy).toFixed(2)}L${cx.toFixed(2)} ${cy.toFixed(2)}`;
  }
  return d;
}

/**
 * De-ice. Frost patches sit on the wings; press and rub over them (or move the nozzle with the
 * arrow keys and hold Space) to spray de-icer, and they shrink away. Clear them all before the
 * departure clock runs out. Running out is a miss: the clock starts again and the frost comes
 * partly back (every patch at least half its size). Patches you leave half-sprayed slowly grow
 * back, and from rare it snows on spots you've cleared (see DEICE).
 */
export function DeiceGame({ tier, wobbled, plane, onMiss, onWin }: MiniGameProps) {
  const p = deiceRules(tier, wobbled);
  const shape = planeShapeFor(plane?.typeCode);
  const reduced = useReducedMotion();
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;

  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const timeRef = useRef<HTMLDivElement>(null);
  const patchRefs = useRef<(SVGGElement | null)[]>([]);
  const iceRefs = useRef<(SVGCircleElement | null)[]>([]);
  const crystalRefs = useRef<(SVGPathElement | null)[]>([]);
  const tickRefs = useRef<(SVGPathElement | null)[]>([]);
  const nozzleRef = useRef<SVGGElement>(null);
  const ringRef = useRef<SVGCircleElement>(null);
  const sprayRef = useRef<SVGPathElement>(null);
  const warnRef = useRef<SVGCircleElement>(null);
  const flakesRef = useRef<SVGPathElement>(null);
  const flakesState = useRef(
    Array.from({ length: FLAKES }, () => ({ x: Math.random() * 100, y: Math.random() * 100, v: 6 + Math.random() * 6, ph: Math.random() * 6 })),
  );
  const patchesRef = useRef<Patch[] | null>(null);
  if (!patchesRef.current) patchesRef.current = layout(shape, p.patches, p.size);
  const patches = patchesRef.current;
  const stateRef = useRef({
    nx: 50,
    ny: 40,
    /** The nozzle shows once you've pointed or pressed a key. */
    shown: false,
    ptrDown: false,
    keys: { left: false, right: false, up: false, down: false, space: false },
    left: p.seconds,
    missT: 99,
    done: false,
    /** Seconds until the next snowfall picks a spot. */
    snowT: p.snow,
    /** The patch snow is about to land on (-1: none), and how long it's been coming. */
    target: -1,
    warnT: 0,
  });
  const cb = useRef({ onMiss, onWin });
  cb.current = { onMiss, onWin };

  useEffect(() => {
    const g = stateRef.current;
    const shake = () => {
      if (!reducedRef.current) gsap.fromTo(rootRef.current, { x: 0 }, { keyframes: { x: [-7, 6, -4, 2, 0] }, duration: 0.3, ease: 'none' });
    };
    // The de-icer spray: a hiss while you spray, brighter when it's on frost.
    const spray = gameLoop('hiss', 0.6);

    const tick = (_time: number, deltaMs: number) => {
      const dt = Math.min(0.05, deltaMs / 1000) * gamePace();
      const reduce = reducedRef.current;
      g.missT += dt;

      const kx = (g.keys.right ? 1 : 0) - (g.keys.left ? 1 : 0);
      const ky = (g.keys.down ? 1 : 0) - (g.keys.up ? 1 : 0);
      if (kx || ky) {
        g.nx = clamp(g.nx + kx * KEY_SPEED * dt, 3, 97);
        g.ny = clamp(g.ny + ky * KEY_SPEED * dt, 3, 97);
        g.shown = true;
      }
      const spraying = !g.done && (g.ptrDown || g.keys.space);

      let left = 0;
      let onFrost = false;
      let melted = false;
      let refroze = false;
      let saved = false;
      // From rare up it snows: every few seconds one cleared spot is picked, a ring closes on it,
      // and the flake lands as a small patch, unless you're spraying that spot right then.
      if (p.snow && !g.done) {
        if (g.target < 0) {
          g.snowT -= dt;
          if (g.snowT <= 0) {
            const clear = patches.map((q, i) => (q.r <= 0 ? i : -1)).filter((i) => i >= 0);
            if (clear.length) {
              g.target = clear[Math.floor(Math.random() * clear.length)]!;
              g.warnT = 0;
            } else g.snowT = 0.4;
          }
        } else {
          g.warnT += dt;
          if (g.warnT >= SNOW_WARN) {
            const q = patches[g.target]!;
            if (q.r <= 0) {
              if (spraying && Math.hypot(g.nx - q.x, g.ny - q.y) < BRUSH + q.r0 * 0.6) saved = true;
              else {
                q.r = q.r0 * SNOW_SIZE;
                refroze = true;
              }
            }
            g.target = -1;
            g.snowT = p.snow;
          }
        }
      }
      for (const q of patches) {
        q.tickT += dt;
        if (g.done || q.r <= 0) continue;
        if (spraying && Math.hypot(g.nx - q.x, g.ny - q.y) < BRUSH + q.r * 0.6) {
          onFrost = true;
          q.r -= RUB * dt;
          if (q.r < GONE) {
            q.r = 0;
            q.tickT = 0;
            melted = true;
            continue;
          }
        } else if (p.regrow) {
          q.r = Math.min(q.r0, q.r + p.regrow * dt);
        }
        left++;
      }
      spray.set(spraying ? (onFrost ? 1 : 0.45) : 0);
      // A rising note for each patch cleared; a low crackle when one freezes over again.
      if (melted) gameSfx.hit(patches.length - left - 1);
      if (refroze) gameSfx.beep(220, 0.08, 0.05);
      if (saved) gameSfx.beep(880, 0.05, 0.04);

      if (!g.done) {
        const before = g.left;
        g.left -= dt;
        // The last three seconds of the departure clock tick out loud.
        if (g.left > 0 && g.left <= 3 && Math.ceil(g.left) < Math.ceil(before)) gameSfx.beep(660, 0.05, 0.05);
        if (left === 0) {
          g.done = true;
          spray.stop();
          gsap.fromTo(statusRef.current, { opacity: 0.3 }, { opacity: 1, duration: 0.12, yoyo: true, repeat: 3 });
          cb.current.onWin();
        } else if (g.left <= 0) {
          // Out of time: the clock starts again and the frost creeps partly back.
          g.left = p.seconds;
          g.missT = 0;
          for (const q of patches) q.r = Math.max(q.r, q.r0 * 0.5);
          g.target = -1;
          g.snowT = p.snow;
          left = patches.length;
          shake();
          cb.current.onMiss();
        }
      }

      // Draw.
      patches.forEach((q, i) => {
        const el = patchRefs.current[i];
        if (el) el.style.display = q.r > 0 ? '' : 'none';
        if (q.r > 0) {
          iceRefs.current[i]?.setAttribute('r', q.r.toFixed(2));
          crystalRefs.current[i]?.setAttribute('d', crystal(q.r));
        }
        const tk = tickRefs.current[i];
        if (tk) {
          const on = q.tickT < TICK_S;
          tk.style.display = on ? '' : 'none';
          if (on) {
            tk.setAttribute('transform', `translate(${q.x.toFixed(2)} ${(q.y - (reduce ? 0 : q.tickT * 6)).toFixed(2)})`);
            tk.style.opacity = String(1 - q.tickT / TICK_S);
          }
        }
      });
      // The incoming snowfall: a dashed ring closing on the spot.
      const wr = warnRef.current;
      if (wr) {
        const on = g.target >= 0 && !g.done;
        wr.style.display = on ? '' : 'none';
        if (on) {
          const q = patches[g.target]!;
          const k = clamp(g.warnT / SNOW_WARN, 0, 1);
          wr.setAttribute('cx', q.x.toFixed(2));
          wr.setAttribute('cy', q.y.toFixed(2));
          wr.setAttribute('r', (q.r0 * (2.6 - (2.6 - SNOW_SIZE) * k)).toFixed(2));
        }
      }
      // Snow drifting down the panel (from rare; still with reduced motion).
      if (flakesRef.current) {
        let d = '';
        if (p.snow && !reduce) {
          for (const f of flakesState.current) {
            f.y += f.v * dt;
            f.ph += dt * 1.5;
            if (f.y > 102) {
              f.y = -2;
              f.x = Math.random() * 100;
            }
            const x = f.x + Math.sin(f.ph) * 1.5;
            d += `M${(x - 0.45).toFixed(2)} ${f.y.toFixed(2)}a0.45 0.45 0 1 0 0.9 0a0.45 0.45 0 1 0 -0.9 0Z`;
          }
        }
        flakesRef.current.setAttribute('d', d);
      }
      const nz = nozzleRef.current;
      if (nz) {
        nz.style.display = g.shown && !g.done ? '' : 'none';
        nz.setAttribute('transform', `translate(${g.nx.toFixed(2)} ${g.ny.toFixed(2)})`);
      }
      ringRef.current?.setAttribute('stroke', spraying ? JADE : INK);
      ringRef.current?.setAttribute('fill-opacity', spraying ? '0.15' : '0');
      if (sprayRef.current) {
        // A few droplets inside the spray, moving every frame (still with reduced motion).
        let d = '';
        if (spraying && !reduce) {
          for (let k = 0; k < 7; k++) {
            const a = Math.random() * Math.PI * 2;
            const r = Math.sqrt(Math.random()) * (BRUSH - 1);
            const x = Math.cos(a) * r;
            const y = Math.sin(a) * r;
            d += `M${(x - 0.5).toFixed(2)} ${y.toFixed(2)}a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0Z`;
          }
        }
        sprayRef.current.setAttribute('d', d);
      }
      if (timeRef.current) timeRef.current.style.transform = `scaleX(${clamp(g.left / p.seconds, 0, 1)})`;
      const st = statusRef.current;
      if (st) {
        const missed = !g.done && g.missT < 1.3;
        const text = g.done
          ? 'All clear'
          : missed
            ? 'Frost’s back'
            : g.target >= 0
              ? 'Snow incoming!'
              : `${left} ${left === 1 ? 'patch' : 'patches'} left`;
        if (st.textContent !== text) st.textContent = text;
        st.style.color = missed ? DANGER : '';
      }
    };
    gsap.ticker.add(tick);
    const root = rootRef.current;
    const status = statusRef.current;
    return () => {
      gsap.ticker.remove(tick);
      spray.stop();
      gsap.killTweensOf([root, status]);
    };
  }, [p, patches]);

  // Keyboard: arrows move the nozzle, hold Space to spray.
  useEffect(() => {
    const KEYS: Record<string, 'left' | 'right' | 'up' | 'down' | 'space'> = {
      ArrowLeft: 'left',
      ArrowRight: 'right',
      ArrowUp: 'up',
      ArrowDown: 'down',
      ' ': 'space',
    };
    const set = (e: KeyboardEvent, on: boolean) => {
      const k = KEYS[e.key];
      if (!k) return;
      e.preventDefault();
      stateRef.current.keys[k] = on;
      if (on) stateRef.current.shown = true;
    };
    const down = (e: KeyboardEvent) => set(e, true);
    const up = (e: KeyboardEvent) => set(e, false);
    const blur = () => {
      const g = stateRef.current;
      g.keys = { left: false, right: false, up: false, down: false, space: false };
      g.ptrDown = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  /** Pointer position in SVG units, kept on the panel. */
  const aim = (clientX: number, clientY: number) => {
    const m = svgRef.current?.getScreenCTM();
    if (!m) return;
    const pt = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    const g = stateRef.current;
    g.nx = clamp(pt.x, 0, 100);
    g.ny = clamp(pt.y, 0, 100);
    g.shown = true;
  };

  return (
    <div ref={rootRef} className="flex size-full flex-col p-4">
      <div
        role="group"
        tabIndex={0}
        aria-label="Icy wings. Press and rub over the frost, or move the nozzle with the arrow keys and hold Space to spray."
        className="relative min-h-0 flex-1 cursor-crosshair touch-none select-none rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          stateRef.current.ptrDown = true;
          aim(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (stateRef.current.ptrDown || e.pointerType === 'mouse') aim(e.clientX, e.clientY);
        }}
        onPointerUp={() => (stateRef.current.ptrDown = false)}
        onPointerCancel={() => (stateRef.current.ptrDown = false)}
      >
        <svg ref={svgRef} viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden>
          <rect x="0" y="0" width="100" height="100" rx="3" fill={SKY_100} />
          <g transform={`translate(${at(0)} ${at(0)}) scale(${S})`}>
            <path d={PLANE_PATHS[shape]} fill={INK} />
          </g>
          {patches.map((q, i) => (
            <g
              key={i}
              ref={(el) => {
                patchRefs.current[i] = el;
              }}
              transform={`translate(${q.x.toFixed(2)} ${q.y.toFixed(2)})`}
            >
              <circle
                ref={(el) => {
                  iceRefs.current[i] = el;
                }}
                r={q.r0.toFixed(2)}
                fill="#FFFFFF"
                stroke={INK}
                strokeOpacity="0.45"
                strokeWidth="0.4"
              />
              <path
                ref={(el) => {
                  crystalRefs.current[i] = el;
                }}
                d={crystal(q.r0)}
                fill="none"
                stroke={INK}
                strokeOpacity="0.3"
                strokeWidth="0.45"
                strokeLinecap="round"
              />
            </g>
          ))}
          <circle
            ref={warnRef}
            fill="none"
            stroke={INK}
            strokeOpacity="0.55"
            strokeWidth="0.5"
            strokeDasharray="1.2 1"
            style={{ display: 'none' }}
          />
          <path ref={flakesRef} fill="#FFFFFF" fillOpacity="0.9" stroke={INK} strokeOpacity="0.15" strokeWidth="0.15" pointerEvents="none" />
          {patches.map((_, i) => (
            <path
              key={`tick${i}`}
              ref={(el) => {
                tickRefs.current[i] = el;
              }}
              d={TICK}
              fill="none"
              stroke={JADE}
              strokeWidth="1.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ display: 'none' }}
            />
          ))}
          <g ref={nozzleRef} style={{ display: 'none' }} pointerEvents="none">
            <circle ref={ringRef} r={BRUSH} fill={JADE} fillOpacity="0" stroke={INK} strokeWidth="0.6" />
            <path d="M-1.5 0H1.5M0 -1.5V1.5" stroke={INK} strokeWidth="0.5" />
            <path ref={sprayRef} fill={JADE} />
          </g>
        </svg>
      </div>

      <div className="mt-3">
        <div className="flex items-baseline justify-between">
          <p className="text-xs font-medium text-ink-muted">Departure</p>
          {/* Written by the game loop. */}
          <p ref={statusRef} className="tabular font-mono text-xs text-ink-muted" aria-live="polite" />
        </div>
        <div className="mt-1 h-2.5 overflow-hidden rounded-sm bg-cloud-200" aria-hidden>
          <div ref={timeRef} className="h-full origin-left bg-ink/40" />
        </div>
      </div>
    </div>
  );
}
