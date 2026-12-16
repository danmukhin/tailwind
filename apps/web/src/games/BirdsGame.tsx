import { planeShapeFor, type PlaneShape, type RarityTier } from '@tw/shared';
import gsap from 'gsap';
import { useEffect, useRef } from 'react';
import { DANGER, INK, JADE, PLANE_PATHS, SKY_100 } from '../lib/format.ts';
import { gameSfx } from '../lib/gameSound.ts';
import { useReducedMotion } from '../lib/motion.ts';
import type { MiniGameProps } from './index.ts';
import { gamePace, wobbleRules } from '../lib/gamePace.ts';

/**
 * Bird strike, by rarity. count: birds to scatter, speed: how fast they fly in (units per second;
 * the panel is 100), together: most birds in the air at once, gap: seconds between new birds,
 * geese: chance a bird is a goose (bigger, slower, needs two taps), zig: chance a bird is a swallow
 * that zigzags hard on its way in, hawk: the airport's hawk circles the plane, and tapping it is a
 * miss. (Swallows and the hawk added 2026-12-13, the user: "add something more to bird strike".)
 * pelican: legendary only, one big pelican flies in partway through: slow, but it takes PELICAN_HP
 * taps, each knocking it back a little (2026-12-14, the user: "add a bigger bird for legendary").
 */
export const BIRDS: Record<RarityTier, { count: number; speed: number; together: number; gap: number; geese: number; zig: number; hawk: boolean; pelican: boolean }> = {
  common: { count: 7, speed: 17.5, together: 2, gap: 1, geese: 0, zig: 0.25, hawk: false, pelican: false },
  uncommon: { count: 8, speed: 18.5, together: 3, gap: 0.95, geese: 0, zig: 0.3, hawk: true, pelican: false },
  rare: { count: 9, speed: 20, together: 3, gap: 0.9, geese: 0.15, zig: 0.35, hawk: true, pelican: false },
  epic: { count: 10, speed: 21.5, together: 4, gap: 0.85, geese: 0.25, zig: 0.4, hawk: true, pelican: false },
  legendary: { count: 11, speed: 23, together: 4, gap: 0.8, geese: 0.3, zig: 0.45, hawk: true, pelican: true },
};
/** Wobbled (Record perk): two rarities harder (lib/gamePace.ts), plus one more bird in the air at once, and the hawk always out. */
export const birdsRules = (tier: RarityTier, wobbled?: boolean) => wobbleRules(BIRDS, tier, wobbled, (r) => ({ together: r.together + 1, hawk: true }));

export function birdsSummary(tier: RarityTier, wobbled?: boolean): string {
  const p = birdsRules(tier, wobbled);
  return `Scatter ${p.count} birds${p.together > 2 ? `, up to ${p.together} at once` : ''}.${p.geese ? ' Geese take two taps.' : ''}${p.pelican ? ` A pelican takes ${PELICAN_HP}.` : ''}${p.hawk ? ' Leave the hawk alone.' : ''}`;
}

/** The plane is drawn this many times its 24-unit box, centred in the panel. */
const S = 3;
const at = (v: number) => 50 + (v - 12) * S;
/** Engine centres for each silhouette, in the plane's 24x24 box. */
const ENGINES: Record<PlaneShape, readonly (readonly [number, number])[]> = {
  narrowbody: [
    [7.65, 10.8],
    [16.35, 10.8],
  ],
  widebody: [
    [7.3, 10.35],
    [16.7, 10.35],
  ],
  jumbo: [
    [4.7, 11.75],
    [8.1, 9.75],
    [15.9, 9.75],
    [19.3, 11.75],
  ],
  rearEngine: [
    [9.75, 16.3],
    [14.25, 16.3],
  ],
  turboprop: [
    [7.95, 9.55],
    [16.05, 9.55],
  ],
};

/** A doodled bird, wings up and wings down; flapping swaps between them. */
const WING_UP = 'M-4.5 0.8Q-2.4 -2.6 0 0.4Q2.4 -2.6 4.5 0.8';
const WING_DOWN = 'M-4.5 -0.8Q-2.4 1.9 0 0.4Q2.4 1.9 4.5 -0.8';
const TICK = 'M-2 0L-0.6 1.4L2.2 -1.4';
/** Tap radius around a bird (about 46 px across on a 320 px panel). */
const HIT_R = 9;
/** A bird this close to an engine centre has hit it. */
const STRIKE_R = 2.5;
/** Birds start at least this far from the engine they're heading for. */
const MIN_RUN = 44;
const BIRD_SCALE = 1.15;
const GOOSE_SCALE = 1.7;
/** The legendary pelican: how big, how many taps, how fast next to the others, when it comes. */
const PELICAN_SCALE = 3;
const PELICAN_HP = 4;
const PELICAN_SPEED = 0.6;
const PELICAN_AFTER = 3;
const PELICAN_BEAK = '#E0A410';
const FLEE_SPEED = 80;
/** The airport's hawk: how far out it circles, how fast (radians a second), its tap radius. */
const HAWK_R = 33;
const HAWK_SPIN = 0.75;
const HAWK_HIT = 6.5;
/** A hawk-ish silhouette, wings spread and a fanned tail, pointing up. */
const HAWK = 'M-7 0.4Q-3.6-2.2 0-1.2Q3.6-2.2 7 0.4Q3.4-0.4 1.1 0.6L1.9 3.4L0 2.7L-1.9 3.4L-1.1 0.6Q-3.4-0.4-7 0.4Z';
const HAWK_COLOR = '#7A4B26';
/** Seconds a scatter, a tick or a puff stays on screen. */
const FX_S = 0.55;
/** Bird slots: enough for the most in the air plus a few still flying off. */
const SLOTS = 8;
/**
 * Startled birds (the user, 2026-12-14: "Scattered birds startle the ones nearby"). A bird you
 * scatter startles any bird it brushes past on its way out: that bird swerves away and hangs back
 * for a moment, then carries on for its engine. It isn't scattered, so it still needs a tap.
 * BRUSH_R: how close counts as brushing past. STARTLE_S: how long the swerve lasts. SWERVE: how
 * hard it's pushed at first (units a second, fading to nothing), about 7 units in all.
 */
const BRUSH_R = 13;
const STARTLE_S = 0.5;
const SWERVE = 28;

interface Bird {
  state: 'off' | 'fly' | 'flee' | 'struck';
  /** Position along the flight line, and where it's drawn (with a little wobble). */
  x: number;
  y: number;
  dx: number;
  dy: number;
  /** The engine it's heading for. */
  tx: number;
  ty: number;
  vx: number;
  vy: number;
  speed: number;
  t: number;
  phase: number;
  goose: boolean;
  /** The legendary pelican. */
  pelican: boolean;
  /** A swallow: zigzags hard on the way in. */
  zig: boolean;
  hp: number;
  /** Seconds since it was startled, and the push it got (away from the bird that startled it). */
  startleT: number;
  sx: number;
  sy: number;
  tickT: number;
  tickX: number;
  tickY: number;
}
const freshBird = (): Bird => ({ state: 'off', x: 0, y: 0, dx: 0, dy: 0, tx: 0, ty: 0, vx: 0, vy: 0, speed: 0, t: 0, phase: 0, goose: false, pelican: false, zig: false, hp: 1, startleT: 99, sx: 0, sy: 0, tickT: 99, tickX: 0, tickY: 0 });

const circle = (cx: number, cy: number, r: number) =>
  `M${(cx - r).toFixed(2)} ${cy.toFixed(2)}a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(2 * r).toFixed(2)} 0a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-2 * r).toFixed(2)} 0Z`;

/**
 * Bird strike. Your plane sits in the middle; birds fly in from the edges towards its engines.
 * Tap or click a bird to scatter it. A bird that reaches an engine is a miss (a red puff), and
 * another bird takes its place, so the count only goes down when you scatter one. Scatter the
 * whole flock to win. Rarer planes bring more birds, faster, more at once, and (from epic)
 * geese that need two taps.
 */
export function BirdsGame({ tier, wobbled, plane, onMiss, onWin }: MiniGameProps) {
  const p = birdsRules(tier, wobbled);
  const shape = planeShapeFor(plane?.typeCode);
  const reduced = useReducedMotion();
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;

  const rootRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const meterRef = useRef<HTMLDivElement>(null);
  const hawkRef = useRef<SVGGElement>(null);
  const hawkBodyRef = useRef<SVGPathElement>(null);
  const birdRefs = useRef<(SVGGElement | null)[]>([]);
  const wingRefs = useRef<(SVGPathElement | null)[]>([]);
  const tickRefs = useRef<(SVGPathElement | null)[]>([]);
  const puffRefs = useRef<(SVGPathElement | null)[]>([]);
  const hitRefs = useRef<(SVGCircleElement | null)[]>([]);
  const pelicanRefs = useRef<(SVGGElement | null)[]>([]);
  const pipRefs = useRef<(SVGCircleElement | null)[][]>([]);
  const stateRef = useRef({
    birds: Array.from({ length: SLOTS }, freshBird),
    scattered: 0,
    spawnIn: 0.6,
    /** Seconds since the last strike (for the status line). */
    missT: 99,
    /** Seconds since you tapped the hawk, and where it is on its circle. */
    hawkT: 99,
    hawkA: Math.random() * Math.PI * 2,
    /** The pelican still to come (legendary). */
    pelicanDue: p.pelican,
    done: false,
  });
  const cb = useRef({ onMiss, onWin });
  cb.current = { onMiss, onWin };

  const showStatus = () => {
    const g = stateRef.current;
    const el = statusRef.current;
    if (!el) return;
    const hawk = !g.done && g.hawkT < 1.2;
    const missed = hawk || (!g.done && g.missT < 1.2);
    const text = g.done ? 'Flock clear' : hawk ? 'Not the hawk!' : missed ? 'Missed one' : `${p.count - g.scattered} left`;
    if (el.textContent !== text) el.textContent = text;
    el.style.color = missed ? DANGER : '';
  };

  /** A tap on bird slot i: scatter it (or knock a goose back). */
  const hit = (i: number) => {
    const g = stateRef.current;
    const b = g.birds[i];
    if (g.done || !b || b.state !== 'fly') return;
    b.tickT = 0;
    b.tickX = b.dx;
    b.tickY = b.dy - (b.pelican ? 11 : b.goose ? 6 : 4.5);
    if (b.hp > 1 && b.pelican) {
      // The pelican soaks up taps: a short shove back each time, and it keeps coming.
      b.hp -= 1;
      const d = Math.hypot(b.x - b.tx, b.y - b.ty) || 1;
      b.x += ((b.x - b.tx) / d) * 6;
      b.y += ((b.y - b.ty) / d) * 6;
      gameSfx.thud(0.35 + (PELICAN_HP - b.hp) * 0.1);
      return;
    }
    if (b.hp > 1) {
      // A goose shrugs off the first tap: knocked back, a little slower.
      b.hp -= 1;
      const d = Math.hypot(b.x - b.tx, b.y - b.ty) || 1;
      b.x += ((b.x - b.tx) / d) * 10;
      b.y += ((b.y - b.ty) / d) * 10;
      b.speed *= 0.8;
      gameSfx.thud(0.2);
      return;
    }
    b.state = 'flee';
    b.t = 0;
    const ax = b.x - 50;
    const ay = b.y - 50;
    const l = Math.hypot(ax, ay) || 1;
    b.vx = (ax / l) * FLEE_SPEED;
    b.vy = (ay / l) * FLEE_SPEED;
    g.scattered += 1;
    // A bubbly pop as it scatters, a touch higher with each bird.
    gameSfx.pop(0.9 + (g.scattered / p.count) * 0.4);
    if (meterRef.current) meterRef.current.style.transform = `scaleX(${g.scattered / p.count})`;
    if (g.scattered >= p.count) {
      g.done = true;
      gsap.fromTo(meterRef.current, { opacity: 0.4 }, { opacity: 1, duration: 0.12, yoyo: true, repeat: 3 });
      cb.current.onWin();
    }
    showStatus();
  };

  /** A tap on the hawk: a miss (it's on your side). */
  const hitHawk = () => {
    const g = stateRef.current;
    if (g.done || g.hawkT < 0.6) return;
    g.hawkT = 0;
    gameSfx.thud(0.3);
    if (!reducedRef.current) gsap.fromTo(rootRef.current, { x: 0 }, { keyframes: { x: [-7, 6, -4, 2, 0] }, duration: 0.3, ease: 'none' });
    cb.current.onMiss();
    showStatus();
  };

  useEffect(() => {
    const g = stateRef.current;
    const engines = ENGINES[shape].map(([ex, ey]) => ({ x: at(ex), y: at(ey) }));
    const shake = () => {
      if (!reducedRef.current) gsap.fromTo(rootRef.current, { x: 0 }, { keyframes: { x: [-7, 6, -4, 2, 0] }, duration: 0.3, ease: 'none' });
    };

    const nearest = (x: number, y: number) => {
      let best = engines[0] ?? { x: 50, y: 50 };
      for (const e of engines) if (Math.hypot(e.x - x, e.y - y) < Math.hypot(best.x - x, best.y - y)) best = e;
      return best;
    };
    /**
     * A new bird at the edge of the panel, heading for the nearest engine: far enough out to give
     * you time, and away from the other birds.
     */
    const spawn = (b: Bird) => {
      let x = 50;
      let y = -4;
      for (let k = 0; k < 16; k++) {
        const side = Math.floor(Math.random() * 4);
        const along = 8 + Math.random() * 84;
        const cx = side === 0 || side === 2 ? along : side === 1 ? 104 : -4;
        const cy = side === 1 || side === 3 ? along : side === 2 ? 104 : -4;
        const e = nearest(cx, cy);
        if (Math.hypot(e.x - cx, e.y - cy) < MIN_RUN) continue;
        x = cx;
        y = cy;
        if (g.birds.every((o) => o.state !== 'fly' || Math.hypot(o.x - x, o.y - y) > 28)) break;
      }
      const target = nearest(x, y);
      const pelican = g.pelicanDue && g.scattered >= PELICAN_AFTER;
      if (pelican) g.pelicanDue = false;
      const goose = !pelican && Math.random() < p.geese;
      const zig = !goose && !pelican && Math.random() < p.zig;
      Object.assign(b, freshBird(), {
        state: 'fly',
        x,
        y,
        dx: x,
        dy: y,
        tx: target.x,
        ty: target.y,
        speed: p.speed * (pelican ? PELICAN_SPEED : goose ? 0.85 : 1) * (0.9 + Math.random() * 0.2),
        phase: Math.random() * 6,
        goose,
        pelican,
        zig,
        hp: pelican ? PELICAN_HP : goose ? 2 : 1,
      });
      // A quiet tweet as a bird flies in (a low honk for a goose, a deep one for the pelican).
      if (pelican) gameSfx.beep(165, 0.22, 0.07);
      else if (goose) gameSfx.beep(330, 0.09, 0.05);
      else gameSfx.tap(1.7);
    };

    const tick = (_time: number, deltaMs: number) => {
      const dt = Math.min(0.05, deltaMs / 1000) * gamePace();
      const reduce = reducedRef.current;
      const slow = reduce ? 0.85 : 1;
      g.missT += dt;
      g.hawkT += dt;

      // The hawk circles the plane, facing the way it flies.
      if (p.hawk) {
        g.hawkA += HAWK_SPIN * dt * (reduce ? 0.6 : 1);
        const hx = 50 + Math.cos(g.hawkA) * HAWK_R;
        const hy = 50 + Math.sin(g.hawkA) * HAWK_R * 0.85;
        const heading = (g.hawkA * 180) / Math.PI + 180;
        hawkRef.current?.setAttribute('transform', `translate(${hx.toFixed(2)} ${hy.toFixed(2)}) rotate(${heading.toFixed(1)})`);
        if (hawkBodyRef.current) hawkBodyRef.current.style.opacity = g.hawkT < 0.6 ? String(0.4 + 0.6 * (Math.floor(g.hawkT * 10) % 2)) : '1';
      }

      if (!g.done) {
        let flying = 0;
        for (const b of g.birds) if (b.state === 'fly') flying++;
        g.spawnIn -= dt;
        // An empty sky doesn't stay empty for long.
        if (flying === 0) g.spawnIn = Math.min(g.spawnIn, 0.35);
        if (g.spawnIn <= 0 && flying < p.together && g.scattered + flying < p.count) {
          const free = g.birds.find((b) => b.state === 'off');
          if (free) {
            spawn(free);
            g.spawnIn = p.gap * (0.85 + Math.random() * 0.3);
          }
        }
      }

      // A bird flying off startles the birds it brushes past: pushed away from it, never towards
      // the engine, so the swerve always buys a little time.
      for (const f of g.birds) {
        if (f.state !== 'flee') continue;
        for (const o of g.birds) {
          if (o.state !== 'fly' || o.startleT < STARTLE_S) continue;
          let ax = o.x - f.x;
          let ay = o.y - f.y;
          const l = Math.hypot(ax, ay);
          if (l > BRUSH_R) continue;
          const td = Math.hypot(o.tx - o.x, o.ty - o.y) || 1;
          const ux = (o.tx - o.x) / td;
          const uy = (o.ty - o.y) / td;
          const towards = ax * ux + ay * uy;
          if (towards > 0) {
            ax -= towards * ux;
            ay -= towards * uy;
          }
          let al = Math.hypot(ax, ay);
          if (al < 0.01) {
            // Dead ahead or behind: swerve to one side.
            ax = -uy;
            ay = ux;
            al = 1;
          }
          o.startleT = 0;
          o.sx = (ax / al) * SWERVE;
          o.sy = (ay / al) * SWERVE;
        }
      }

      g.birds.forEach((b, i) => {
        b.t += dt;
        b.tickT += dt;
        b.startleT += dt;
        // 0 just startled, 1 back to normal.
        const calm = Math.min(1, b.startleT / STARTLE_S);
        if (b.state === 'fly') {
          const ddx = b.tx - b.x;
          const ddy = b.ty - b.y;
          const d = Math.hypot(ddx, ddy);
          if (d < STRIKE_R) {
            b.state = 'struck';
            b.t = 0;
            g.missT = 0;
            shake();
            cb.current.onMiss();
          } else {
            // A startled bird hangs back, then picks up speed again.
            const step = Math.min(d, b.speed * slow * calm * dt);
            b.x += (ddx / d) * step;
            b.y += (ddy / d) * step;
            if (calm < 1) {
              b.x += b.sx * (1 - calm) * dt;
              b.y += b.sy * (1 - calm) * dt;
            }
            // A gentle side-to-side wobble that settles as it closes in; swallows zigzag hard.
            const w = b.pelican
              ? Math.sin(b.t * 1.4 + b.phase) * 2 * Math.min(1, d / 14)
              : b.zig
              ? Math.sin(b.t * 5.2 + b.phase) * 6 * Math.min(1, d / 10)
              : Math.sin(b.t * 2.4 + b.phase) * 1.4 * Math.min(1, d / 12);
            b.dx = b.x - (ddy / d) * w;
            b.dy = b.y + (ddx / d) * w;
          }
        } else if (b.state === 'flee') {
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.dx = b.x;
          b.dy = b.y;
          if (b.t > FX_S) b.state = 'off';
        } else if (b.state === 'struck' && b.t > FX_S) {
          b.state = 'off';
        }

        // Draw this slot: the bird, its tick, its puff.
        const el = birdRefs.current[i];
        if (el) {
          const shown = b.state === 'fly' || b.state === 'flee';
          el.style.display = shown ? '' : 'none';
          if (shown) {
            // A startled bird flinches: a quick tilt away that settles.
            const flinch = b.state === 'fly' && calm < 1 && !reduce ? Math.sin(calm * Math.PI * 3) * (1 - calm) * 28 * (b.sx >= 0 ? 1 : -1) : 0;
            el.setAttribute('transform', `translate(${b.dx.toFixed(2)} ${b.dy.toFixed(2)}) rotate(${flinch.toFixed(1)}) scale(${b.pelican ? PELICAN_SCALE : b.goose ? GOOSE_SCALE : BIRD_SCALE})`);
            el.style.opacity = b.state === 'flee' ? String(Math.max(0, 1 - b.t / FX_S)) : '1';
            el.style.pointerEvents = b.state === 'fly' ? '' : 'none';
            // The pelican's tap circle is smaller inside, since the whole bird is drawn bigger.
            const r = String(b.pelican ? 5 : HIT_R);
            const hc = hitRefs.current[i];
            if (hc && hc.getAttribute('r') !== r) hc.setAttribute('r', r);
            const pel = pelicanRefs.current[i];
            if (pel) pel.style.display = b.pelican ? '' : 'none';
            wingRefs.current[i]?.setAttribute('stroke-width', b.pelican ? '0.85' : '1.3');
            if (b.pelican) pipRefs.current[i]?.forEach((pip, k) => pip?.setAttribute('fill', k < b.hp ? DANGER : 'none'));
          }
        }
        const flaps = b.state === 'flee' || (b.state === 'fly' && calm < 1 && !reduce) ? 14 : b.pelican ? (reduce ? 2 : 3.5) : reduce ? 3 : 6.5;
        wingRefs.current[i]?.setAttribute('d', Math.floor(b.t * flaps + b.phase) % 2 ? WING_DOWN : WING_UP);
        const tk = tickRefs.current[i];
        if (tk) {
          const on = b.tickT < FX_S;
          tk.style.display = on ? '' : 'none';
          if (on) {
            tk.setAttribute('transform', `translate(${b.tickX.toFixed(2)} ${(b.tickY - (reduce ? 0 : b.tickT * 6)).toFixed(2)})`);
            tk.style.opacity = String(1 - b.tickT / FX_S);
          }
        }
        const puff = puffRefs.current[i];
        if (puff) {
          if (b.state === 'struck') {
            const u = b.t / FX_S;
            let d = '';
            for (let k = 0; k < 6; k++) {
              const a = (k / 6) * Math.PI * 2 + b.phase;
              const r = reduce ? 4 : 1.5 + u * 7;
              d += circle(b.tx + Math.cos(a) * r, b.ty + Math.sin(a) * r, 1.7 * (1 - u) + 0.4);
            }
            puff.setAttribute('d', d);
            puff.style.opacity = String(Math.max(0, 1 - u));
          } else if (puff.getAttribute('d')) {
            puff.setAttribute('d', '');
          }
        }
      });
      showStatus();
    };
    gsap.ticker.add(tick);
    const root = rootRef.current;
    const meter = meterRef.current;
    return () => {
      gsap.ticker.remove(tick);
      gsap.killTweensOf([root, meter]);
    };
    // showStatus only reads refs and p.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, shape]);

  const engines = ENGINES[shape];
  return (
    <div ref={rootRef} className="flex size-full flex-col p-4">
      <div role="group" aria-label="Birds flying at the plane. Tap each bird to scatter it, but not the hawk." className="relative min-h-0 flex-1 touch-none select-none">
        <svg viewBox="0 0 100 100" className="absolute inset-0 size-full">
          <rect x="0" y="0" width="100" height="100" rx="3" fill={SKY_100} aria-hidden />
          {/* A nested svg keeps birds that are arriving or leaving inside the square. */}
          <svg x="0" y="0" width="100" height="100">
            <g transform={`translate(${at(0)} ${at(0)}) scale(${S})`} aria-hidden>
              <path d={PLANE_PATHS[shape]} fill="#FFFFFF" stroke={INK} strokeWidth={0.22} strokeLinejoin="round" />
            </g>
            {engines.map(([ex, ey]) => (
              <circle key={`${ex},${ey}`} cx={at(ex)} cy={at(ey)} r="4.5" fill="none" stroke={INK} strokeOpacity="0.35" strokeWidth="0.5" strokeDasharray="1.2 1.2" aria-hidden />
            ))}
            {/* The airport's hawk, under the birds so a bird in front of it takes the tap. */}
            {p.hawk && (
              <g
                ref={hawkRef}
                role="button"
                tabIndex={0}
                aria-label="The airport's hawk. Don't tap it."
                className="cursor-pointer outline-none"
                onPointerDown={(e) => {
                  e.preventDefault();
                  hitHawk();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    hitHawk();
                  }
                }}
              >
                <circle r={HAWK_HIT} fill="transparent" />
                <path ref={hawkBodyRef} d={HAWK} fill={HAWK_COLOR} transform="scale(1.25)" />
              </g>
            )}
            {Array.from({ length: SLOTS }, (_, i) => (
              <path
                key={`puff${i}`}
                ref={(el) => {
                  puffRefs.current[i] = el;
                }}
                fill={DANGER}
                aria-hidden
              />
            ))}
            {Array.from({ length: SLOTS }, (_, i) => (
              <g
                key={`bird${i}`}
                ref={(el) => {
                  birdRefs.current[i] = el;
                }}
                role="button"
                tabIndex={0}
                aria-label="Bird"
                className="cursor-pointer outline-none [&:focus-visible>circle]:stroke-ink"
                style={{ display: 'none' }}
                onPointerDown={(e) => {
                  e.preventDefault();
                  hit(i);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    hit(i);
                  }
                }}
              >
                <circle
                  ref={(el) => {
                    hitRefs.current[i] = el;
                  }}
                  r={HIT_R}
                  fill="transparent"
                  strokeWidth="0.5"
                />
                {/* The pelican's beak and its taps left, shown only on the pelican. */}
                <g
                  ref={(el) => {
                    pelicanRefs.current[i] = el;
                  }}
                  style={{ display: 'none' }}
                  pointerEvents="none"
                >
                  <ellipse cx={0} cy={0.9} rx={0.9} ry={1.5} fill="#FFFFFF" stroke={INK} strokeWidth={0.3} />
                  <circle cx={0} cy={-0.1} r={0.65} fill="#FFFFFF" stroke={INK} strokeWidth={0.3} />
                  <path d="M-0.45 0.2L0.45 0.2L0 2.9Z" fill={PELICAN_BEAK} stroke={INK} strokeWidth={0.15} strokeLinejoin="round" />
                  {Array.from({ length: PELICAN_HP }, (_, k) => (
                    <circle
                      key={k}
                      ref={(el) => {
                        (pipRefs.current[i] ??= [])[k] = el;
                      }}
                      cx={(k - (PELICAN_HP - 1) / 2) * 1.4}
                      cy={-3.2}
                      r={0.45}
                      stroke={DANGER}
                      strokeWidth={0.2}
                    />
                  ))}
                </g>
                <path
                  ref={(el) => {
                    wingRefs.current[i] = el;
                  }}
                  d={WING_UP}
                  fill="none"
                  stroke={INK}
                  strokeWidth="1.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            ))}
            {Array.from({ length: SLOTS }, (_, i) => (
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
                pointerEvents="none"
                aria-hidden
              />
            ))}
          </svg>
        </svg>
      </div>

      <div className="mt-3">
        <div className="flex items-baseline justify-between">
          <p className="text-xs font-medium text-ink-muted">Flock</p>
          {/* Written by the game loop. */}
          <p ref={statusRef} className="tabular font-mono text-xs text-ink-muted" aria-live="polite" />
        </div>
        <div className="mt-1 h-2.5 overflow-hidden rounded-sm bg-cloud-200">
          <div ref={meterRef} className="h-full origin-left bg-jade-dark" style={{ transform: 'scaleX(0)' }} />
        </div>
      </div>
    </div>
  );
}
