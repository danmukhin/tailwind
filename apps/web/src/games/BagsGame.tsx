import type { RarityTier } from '@tw/shared';
import gsap from 'gsap';
import { useEffect, useRef } from 'react';
import { DANGER, INK, JADE, SKY_100, SKY_200 } from '../lib/format.ts';
import { gameSfx } from '../lib/gameSound.ts';
import { useReducedMotion } from '../lib/motion.ts';
import type { MiniGameProps } from './index.ts';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Bag drop, by rarity. need: bags to catch, fall: seconds from the belt down to the cart, gap:
 * seconds between bags, pair: chance the next bag follows almost at once, fragile: chance a bag
 * is fragile (let it fall; catching it is a miss), cart: cart width (units; the panel is 100).
 */
export const BAGS: Record<RarityTier, { need: number; fall: number; gap: number; pair: number; fragile: number; cart: number }> = {
  common: { need: 7, fall: 1.6, gap: 0.85, pair: 0.15, fragile: 0, cart: 20 },
  uncommon: { need: 8, fall: 1.5, gap: 0.82, pair: 0.25, fragile: 0.12, cart: 19 },
  rare: { need: 9, fall: 1.42, gap: 0.8, pair: 0.35, fragile: 0.18, cart: 18 },
  epic: { need: 10, fall: 1.32, gap: 0.78, pair: 0.4, fragile: 0.22, cart: 17 },
  legendary: { need: 11, fall: 1.22, gap: 0.75, pair: 0.45, fragile: 0.26, cart: 16 },
};

export function bagsSummary(tier: RarityTier): string {
  const p = BAGS[tier];
  return `Catch ${p.need} bags${p.pair ? ', sometimes two at once' : ''}.${p.fragile ? ' Let the fragile ones fall.' : ''}`;
}

// Geometry (SVG units, 100 x 100).
const BELT_TOP = 12;
const BAG_W = 11;
const BAG_H = 8;
/** Bag centre heights: on the belt, landing on the cart, and on the ground. */
const Y_BELT = BELT_TOP - BAG_H / 2;
const CART_TOP = 84;
const Y_CART = CART_TOP - BAG_H / 2;
const GROUND = 95;
const Y_GROUND = GROUND - BAG_H / 2;
/** A bag sits on the belt this long before it drops. */
const HOLD_S = 0.45;
/** A bag counts as caught if its middle is this close past the cart's end. */
const GRACE = 3;
/** Arrow keys move the cart this many units per second. */
const KEY_SPEED = 95;
/** Seconds a caught or dropped bag stays on screen. */
const FX_S = 0.5;
/** Gap between bags that come as a pair. */
const PAIR_S = 0.35;
const SLOTS = 6;
const TICK = 'M-2 0L-0.6 1.4L2.2 -1.4';

interface Bag {
  state: 'off' | 'hold' | 'fall' | 'caught' | 'lost';
  x: number;
  y: number;
  t: number;
  fragile: boolean;
  /** Offset from the cart once caught, so it rides along. */
  off: number;
  tickT: number;
  tickX: number;
  tickY: number;
}
const freshBag = (): Bag => ({ state: 'off', x: 50, y: Y_BELT, t: 0, fragile: false, off: 0, tickT: 99, tickX: 0, tickY: 0 });

/** Where a bag is, u = time since it left the belt / fall time: a little gravity, same arrival. */
const fallY = (u: number) => Y_BELT + (Y_CART - Y_BELT) * (0.6 * u + 0.4 * u * u);

/**
 * Bag drop. Bags come along the belt at the top and drop at different spots; slide the baggage
 * cart along the bottom (drag anywhere, or ← →) to catch them. Catch enough to win. A bag that
 * hits the ground is a miss (it doesn't cost you the ones you've caught). Rarer planes drop
 * faster, need more bags, sometimes send two at once, and (from epic) slip in fragile bags with a
 * red sticker: let those fall, because catching one is a miss.
 */
export function BagsGame({ tier, onMiss, onWin }: MiniGameProps) {
  const p = BAGS[tier];
  const half = p.cart / 2;
  const reduced = useReducedMotion();
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;

  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const meterRef = useRef<HTMLDivElement>(null);
  const beltRef = useRef<SVGLineElement>(null);
  const cartRef = useRef<SVGGElement>(null);
  const bagRefs = useRef<(SVGGElement | null)[]>([]);
  const bodyRefs = useRef<(SVGRectElement | null)[]>([]);
  const stickerRefs = useRef<(SVGGElement | null)[]>([]);
  const markRefs = useRef<(SVGLineElement | null)[]>([]);
  const tickRefs = useRef<(SVGPathElement | null)[]>([]);
  const stateRef = useRef({
    bags: Array.from({ length: SLOTS }, freshBag),
    cx: 50,
    keys: { left: false, right: false },
    /** While dragging: the cart's offset from the pointer, so it doesn't jump under the finger. */
    drag: null as null | { dx: number },
    now: 0,
    nextIn: 0.5,
    lastX: 50,
    lastLand: 0,
    caught: 0,
    /** The last message and when it was shown (for the status line). */
    note: null as null | { text: string; bad: boolean; at: number },
    belt: 0,
    done: false,
  });
  const cb = useRef({ onMiss, onWin });
  cb.current = { onMiss, onWin };

  useEffect(() => {
    const g = stateRef.current;
    const shake = () => {
      if (!reducedRef.current) gsap.fromTo(rootRef.current, { x: 0 }, { keyframes: { x: [-7, 6, -4, 2, 0] }, duration: 0.3, ease: 'none' });
    };
    const miss = (text: string) => {
      g.note = { text, bad: true, at: g.now };
      shake();
      cb.current.onMiss();
    };
    const tickAt = (b: Bag, x: number, y: number) => {
      b.tickT = 0;
      b.tickX = x;
      b.tickY = y;
    };

    /** The next bag: somewhere the cart can reach in time from where the last one lands. */
    const spawn = (b: Bag, paired: boolean) => {
      const fall = p.fall / (reducedRef.current ? 0.85 : 1);
      const land = g.now + HOLD_S + fall;
      const reach = Math.min(80, KEY_SPEED * 0.75 * Math.max(0, land - g.lastLand) + half);
      const lo = Math.min(paired ? 14 : 0, reach);
      let x = g.lastX;
      for (let k = 0; k < 6; k++) {
        x = g.lastX + (Math.random() < 0.5 ? -1 : 1) * (lo + Math.random() * (reach - lo));
        if (x >= 10 && x <= 90) break;
      }
      x = clamp(x, 10, 90);
      // Fragile bags never come as half of a pair, so there's always time to get out of the way.
      const fragile = !paired && Math.random() < p.fragile;
      Object.assign(b, freshBag(), { state: 'hold', x, fragile });
      if (!fragile) {
        g.lastX = x;
        g.lastLand = land;
      }
    };

    const tick = (_time: number, deltaMs: number) => {
      const dt = Math.min(0.05, deltaMs / 1000);
      const reduce = reducedRef.current;
      const fall = p.fall / (reduce ? 0.85 : 1);
      g.now += dt;
      if (!reduce) g.belt = (g.belt + dt * 12) % 6;

      const kx = (g.keys.right ? 1 : 0) - (g.keys.left ? 1 : 0);
      if (!g.done) g.cx = clamp(g.cx + kx * KEY_SPEED * dt, half, 100 - half);

      if (!g.done) {
        g.nextIn -= dt;
        if (g.nextIn <= 0) {
          const free = g.bags.find((b) => b.state === 'off');
          if (free) {
            const paired = Math.random() < p.pair;
            spawn(free, false);
            g.nextIn = p.gap * (0.9 + Math.random() * 0.2);
            if (paired && !free.fragile) {
              const second = g.bags.find((b) => b.state === 'off');
              if (second) {
                g.now += PAIR_S; // plan the second bag's landing from its own start time
                spawn(second, true);
                g.now -= PAIR_S;
                second.t = -PAIR_S; // it waits a moment longer on the belt
              }
            }
          }
        }
      }

      for (const b of g.bags) {
        b.t += dt;
        b.tickT += dt;
        if (b.state === 'hold' && b.t >= HOLD_S) {
          b.state = 'fall';
          b.t = 0;
          // A light tick as it tips off the belt.
          if (!g.done) gameSfx.tap(0.8);
        }
        if (b.state === 'fall') {
          const prevY = b.y;
          b.y = fallY(b.t / fall);
          // Crossing the cart's top this frame: on the cart, or past it.
          if (prevY < Y_CART && b.y >= Y_CART && Math.abs(b.x - g.cx) <= half + GRACE && !g.done) {
            b.state = 'caught';
            b.t = 0;
            b.y = Y_CART;
            b.off = clamp(b.x - g.cx, -half + BAG_W / 2, half - BAG_W / 2);
            // A soft clunk as it lands on the cart.
            gameSfx.thud(0.15);
            if (b.fragile) {
              miss('Fragile, let it fall');
            } else {
              g.caught += 1;
              // A note that climbs with every bag loaded.
              gameSfx.hit(g.caught - 1);
              tickAt(b, g.cx, Y_CART - 9);
              g.note = null;
              if (meterRef.current) meterRef.current.style.transform = `scaleX(${Math.min(1, g.caught / p.need)})`;
              if (g.caught >= p.need) {
                g.done = true;
                gsap.fromTo(meterRef.current, { opacity: 0.4 }, { opacity: 1, duration: 0.12, yoyo: true, repeat: 3 });
                cb.current.onWin();
              }
            }
          } else if (b.y >= Y_GROUND) {
            b.state = 'lost';
            b.t = 0;
            b.y = Y_GROUND;
            if (g.done) {
              // Still in the air when the hold filled: it just goes.
              b.state = 'off';
              continue;
            }
            // A heavier thump as it hits the apron.
            gameSfx.thud(0.35);
            if (b.fragile) {
              g.note = { text: 'Good call', bad: false, at: g.now };
              gameSfx.tap(1.4);
              tickAt(b, b.x, Y_GROUND - 9);
            } else {
              miss('Dropped one');
            }
          }
        } else if (b.state === 'caught') {
          b.x = g.cx + b.off;
          if (b.t > FX_S) b.state = 'off';
        } else if (b.state === 'lost' && b.t > FX_S) {
          b.state = 'off';
        }
      }

      // Draw.
      beltRef.current?.setAttribute('stroke-dashoffset', (-g.belt).toFixed(2));
      cartRef.current?.setAttribute('transform', `translate(${g.cx.toFixed(2)} 0)`);
      g.bags.forEach((b, i) => {
        const el = bagRefs.current[i];
        if (el) {
          const shown = b.state !== 'off';
          el.style.display = shown ? '' : 'none';
          if (shown) {
            // Pops onto the belt, and tips over when it lands on the ground.
            const pop = b.state === 'hold' && !reduce ? 0.6 + 0.4 * clamp(b.t / 0.15, 0, 1) : 1;
            const tilt = b.state === 'lost' && !b.fragile ? (b.x < 50 ? -12 : 12) : 0;
            el.setAttribute('transform', `translate(${b.x.toFixed(2)} ${b.y.toFixed(2)}) rotate(${tilt}) scale(${pop.toFixed(3)})`);
            el.style.opacity = b.state === 'caught' || b.state === 'lost' ? String(Math.max(0, 1 - b.t / FX_S)) : b.t < 0 ? '0' : '1';
          }
        }
        const bad = (b.state === 'lost' && !b.fragile) || (b.state === 'caught' && b.fragile);
        bodyRefs.current[i]?.setAttribute('stroke', bad ? DANGER : INK);
        const st = stickerRefs.current[i];
        if (st) st.style.display = b.fragile ? '' : 'none';
        // A small mark on the ground under each bag on its way down.
        const mk = markRefs.current[i];
        if (mk) {
          const on = (b.state === 'hold' && b.t >= 0) || b.state === 'fall';
          mk.style.display = on ? '' : 'none';
          if (on) mk.setAttribute('transform', `translate(${b.x.toFixed(2)} 0)`);
        }
        const tk = tickRefs.current[i];
        if (tk) {
          const on = b.tickT < FX_S;
          tk.style.display = on ? '' : 'none';
          if (on) {
            tk.setAttribute('transform', `translate(${b.tickX.toFixed(2)} ${(b.tickY - (reduce ? 0 : b.tickT * 6)).toFixed(2)})`);
            tk.style.opacity = String(1 - b.tickT / FX_S);
          }
        }
      });
      const st = statusRef.current;
      if (st) {
        const note = !g.done && g.note && g.now - g.note.at < 1.3 ? g.note : null;
        const text = note ? note.text : `Bags ${Math.min(g.caught, p.need)} / ${p.need}`;
        if (st.textContent !== text) st.textContent = text;
        st.style.color = note ? (note.bad ? DANGER : JADE) : '';
      }
    };
    gsap.ticker.add(tick);
    const root = rootRef.current;
    const meter = meterRef.current;
    return () => {
      gsap.ticker.remove(tick);
      gsap.killTweensOf([root, meter]);
    };
  }, [p, half]);

  // Keyboard: hold ← →.
  useEffect(() => {
    const set = (e: KeyboardEvent, on: boolean) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (on) e.preventDefault();
      stateRef.current.keys[e.key === 'ArrowLeft' ? 'left' : 'right'] = on;
    };
    const down = (e: KeyboardEvent) => set(e, true);
    const up = (e: KeyboardEvent) => set(e, false);
    const blur = () => {
      stateRef.current.keys.left = false;
      stateRef.current.keys.right = false;
      stateRef.current.drag = null;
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

  /** Pointer x in SVG units. */
  const toSvgX = (clientX: number, clientY: number) => {
    const m = svgRef.current?.getScreenCTM();
    return m ? new DOMPoint(clientX, clientY).matrixTransform(m.inverse()).x : null;
  };

  const wheelX = half - 4;
  return (
    <div ref={rootRef} className="flex size-full flex-col p-4">
      <div
        role="group"
        tabIndex={0}
        aria-label="Baggage belt. Drag, or hold the left and right arrow keys, to move the cart under the falling bags."
        className="relative min-h-0 flex-1 cursor-ew-resize touch-none select-none rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
        onPointerDown={(e) => {
          const x = toSvgX(e.clientX, e.clientY);
          if (x === null) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          stateRef.current.drag = { dx: stateRef.current.cx - x };
        }}
        onPointerMove={(e) => {
          const g = stateRef.current;
          if (!g.drag || g.done) return;
          const x = toSvgX(e.clientX, e.clientY);
          if (x !== null) g.cx = clamp(x + g.drag.dx, half, 100 - half);
        }}
        onPointerUp={() => (stateRef.current.drag = null)}
        onPointerCancel={() => (stateRef.current.drag = null)}
      >
        <svg ref={svgRef} viewBox="0 0 100 100" className="absolute inset-0 size-full" aria-hidden>
          <rect x="0" y="0" width="100" height="100" rx="3" fill={SKY_100} />
          {/* The belt: a band with rollers that run while bags come along. */}
          <rect x="0" y={BELT_TOP} width="100" height="4" fill={SKY_200} />
          <line x1="0" y1={BELT_TOP} x2="100" y2={BELT_TOP} stroke={INK} strokeWidth="0.6" />
          <line x1="0" y1={BELT_TOP + 4} x2="100" y2={BELT_TOP + 4} stroke={INK} strokeWidth="0.6" />
          <line ref={beltRef} x1="0" y1={BELT_TOP + 2} x2="100" y2={BELT_TOP + 2} stroke={INK} strokeOpacity="0.4" strokeWidth="0.8" strokeDasharray="1 5" />
          {/* The apron. */}
          <line x1="0" y1={GROUND} x2="100" y2={GROUND} stroke={INK} strokeOpacity="0.3" strokeWidth="0.6" />
          {Array.from({ length: SLOTS }, (_, i) => (
            <line
              key={`mark${i}`}
              ref={(el) => {
                markRefs.current[i] = el;
              }}
              x1="-3"
              y1={GROUND}
              x2="3"
              y2={GROUND}
              stroke={INK}
              strokeOpacity="0.45"
              strokeWidth="1.2"
              style={{ display: 'none' }}
            />
          ))}
          {/* The cart: a flat bed between two posts (its catching width), on two wheels. */}
          <g ref={cartRef} transform="translate(50 0)">
            <rect x={-half} y={CART_TOP} width={p.cart} height="4" rx="0.8" fill={INK} />
            <path d={`M${-half + 0.4} ${CART_TOP}V${CART_TOP - 4}M${half - 0.4} ${CART_TOP}V${CART_TOP - 4}`} stroke={INK} strokeWidth="0.8" strokeLinecap="round" />
            <path d={`M${-half} ${CART_TOP + 2}h-3`} stroke={INK} strokeWidth="0.8" strokeLinecap="round" />
            {[-wheelX, wheelX].map((x) => (
              <circle key={x} cx={x} cy={CART_TOP + 6.5} r="2.2" fill="#FFFFFF" stroke={INK} strokeWidth="0.8" />
            ))}
          </g>
          {Array.from({ length: SLOTS }, (_, i) => (
            <g
              key={`bag${i}`}
              ref={(el) => {
                bagRefs.current[i] = el;
              }}
              style={{ display: 'none' }}
            >
              <path d="M-2.5 -4V-5.8H2.5V-4" fill="none" stroke={INK} strokeWidth="0.8" strokeLinejoin="round" />
              <rect
                ref={(el) => {
                  bodyRefs.current[i] = el;
                }}
                x={-BAG_W / 2}
                y={-BAG_H / 2}
                width={BAG_W}
                height={BAG_H}
                rx="1.5"
                fill="#FFFFFF"
                stroke={INK}
                strokeWidth="0.8"
              />
              <line x1={-BAG_W / 2} y1="0.6" x2={BAG_W / 2} y2="0.6" stroke={INK} strokeOpacity="0.3" strokeWidth="0.6" />
              <g
                ref={(el) => {
                  stickerRefs.current[i] = el;
                }}
                style={{ display: 'none' }}
              >
                <rect x="0.6" y="-3" width="4.2" height="4.2" rx="0.4" fill={DANGER} />
                <path d="M2.7 -2.1V-0.6M2.7 0.25V0.3" stroke="#FFFFFF" strokeWidth="0.7" strokeLinecap="round" />
              </g>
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
            />
          ))}
        </svg>
      </div>

      <div className="mt-3">
        <div className="flex items-baseline justify-between">
          <p className="text-xs font-medium text-ink-muted">Loaded</p>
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
