import type { RarityTier } from '@tw/shared';
import gsap from 'gsap';
import { useEffect, useId, useRef, useState } from 'react';
import { DANGER, INK, INK_FAINT, INK_MUTED, JADE, SKY_100, SKY_200 } from '../lib/format.ts';
import { gameSfx } from '../lib/gameSound.ts';
import { useReducedMotion } from '../lib/motion.ts';
import type { MiniGameProps } from './index.ts';
import { gamePace, wobbleRules } from '../lib/gamePace.ts';

/**
 * TSA screening, by rarity. need: bags with something banned to stop, speed: how fast the belt
 * runs (units per second; the panel is 100), gap: seconds between bags, window: how wide the
 * X-ray window is (you only see inside a bag while it's in there), red: banned things show in red
 * (only on commons since 2026-12-13, the user: "tsa screening is wayyy to easy"; above that they're
 * the same steel blue as everything else, so you have to spot the shape).
 */
export const TSA: Record<RarityTier, { need: number; speed: number; gap: number; window: number; red: boolean }> = {
  common: { need: 6, speed: 27, gap: 1, window: 32, red: true },
  uncommon: { need: 6, speed: 29, gap: 0.95, window: 30, red: false },
  rare: { need: 7, speed: 32, gap: 0.9, window: 28, red: false },
  epic: { need: 8, speed: 35, gap: 0.85, window: 26, red: false },
  legendary: { need: 9, speed: 38, gap: 0.8, window: 24, red: false },
};
/** Wobbled (Record perk): two rarities harder (lib/gamePace.ts), plus an X-ray window 3 narrower and one more bag to stop. */
export const tsaRules = (tier: RarityTier, wobbled?: boolean) => wobbleRules(TSA, tier, wobbled, (r) => ({ window: r.window - 3, need: r.need + 1 }));

export function tsaSummary(tier: RarityTier, wobbled?: boolean): string {
  const p = tsaRules(tier, wobbled);
  return `Stop ${p.need} bags with something banned.${p.red ? ' Banned things show red.' : ' Spot them by shape.'}`;
}

/** The belt: bags ride along y = BELT_Y. */
const BELT_Y = 52;
const BAG_W = 26;
const BAG_H = 18;
/** The X-ray contents are drawn for a 20x14 bag and scaled up to fit. */
const ITEM_SCALE = 1.3;
const SLOTS = 7;
/** Bag colours with the lid closed (none of them red, so red always means banned). */
const BAG_COLORS = [INK, '#56617F', '#2A8C95', '#8590AA', '#18506A', '#55A69C'];
/** X-ray tints: everyday things in steel blue, banned ones in red. */
const XRAY_BG = '#EEF4FB';
const XRAY_ITEM = '#7D97BC';

/** Everyday things, drawn in a 20x14 bag centred on 0,0. Each sits in one of the two slots. */
const SAFE_ITEMS = [
  // laptop
  (x: number) => <rect x={x - 4} y={-4} width={8} height={6} rx={0.6} fill="none" stroke={XRAY_ITEM} strokeWidth={1.1} />,
  // shoe
  (x: number) => <path d={`M${x - 4} 1.5q0-3 2.5-3.2l1.5 1.4h3.5q0.8 1.8-0.6 1.8z`} fill={XRAY_ITEM} />,
  // keys
  (x: number) => (
    <g fill="none" stroke={XRAY_ITEM} strokeWidth={0.9}>
      <circle cx={x - 1} cy={-1} r={1.6} />
      <path d={`M${x + 0.4} 0l2.8 2.6M${x + 2} 1.6l0.9-0.8`} />
    </g>
  ),
  // book
  (x: number) => <rect x={x - 3} y={-3.8} width={5.5} height={7} rx={0.4} fill={XRAY_ITEM} opacity={0.7} />,
  // headphones
  (x: number) => <path d={`M${x - 3} 2v-1.6a3 3 0 0 1 6 0v1.6`} fill="none" stroke={XRAY_ITEM} strokeWidth={1.2} strokeLinecap="round" />,
];
/** Banned things: red on commons, otherwise the same tint as everything else. */
const BANNED_ITEMS = [
  // a big water bottle
  (x: number, c: string) => <path d={`M${x - 0.8} -4.6h1.6v1.2l1 1v6.2h-3.6v-6.2l1-1z`} fill={c} />,
  // scissors
  (x: number, c: string) => (
    <g fill="none" stroke={c} strokeWidth={0.9} strokeLinecap="round">
      <circle cx={x - 2.4} cy={2} r={1.2} />
      <circle cx={x - 2.4} cy={-2} r={1.2} />
      <path d={`M${x - 1.4} 1.4l4.2-3.2M${x - 1.4} -1.4l4.2 3.2`} />
    </g>
  ),
  // a knife
  (x: number, c: string) => <path d={`M${x - 4} 0.8h3l4.6-1.2v1.6l-4.6 0.8h-3z`} fill={c} />,
];

interface Contents {
  color: string;
  banned: number | null;
  /** [item, slot x] pairs. */
  items: [number, number][];
}
interface Bag {
  state: 'off' | 'ride' | 'pulled' | 'cleared';
  x: number;
  t: number;
  /** A clean bag you tapped (counted once). */
  wrong: boolean;
  /** Has gone into the X-ray window (its beep has played). */
  scanned: boolean;
}

/**
 * TSA screening. Bags ride a belt through the X-ray scanner. Outside it you see closed bags;
 * inside the window you see what's in them. Tap a bag with something banned in it (a big bottle,
 * scissors, a knife) to pull it off the belt. Letting one through, or pulling a clean bag, is a
 * miss. Stop enough of them to win. Rarer planes run the belt faster with a narrower window.
 */
export function TsaGame({ tier, wobbled, onMiss, onWin }: MiniGameProps) {
  const p = tsaRules(tier, wobbled);
  const id = useId().replace(/:/g, '');
  const reduced = useReducedMotion();
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  const winL = 50 - p.window / 2;

  const [contents, setContents] = useState<Contents[]>(() => Array.from({ length: SLOTS }, () => ({ color: INK, banned: null, items: [] })));
  const rootRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const meterRef = useRef<HTMLDivElement>(null);
  const bagRefs = useRef<(SVGGElement | null)[]>([]);
  const xrayRefs = useRef<(SVGGElement | null)[]>([]);
  const markRefs = useRef<(SVGGElement | null)[]>([]);
  const stateRef = useRef({
    bags: Array.from({ length: SLOTS }, (): Bag => ({ state: 'off', x: -20, t: 0, wrong: false, scanned: false })),
    banned: Array.from({ length: SLOTS }, () => false),
    stopped: 0,
    spawnIn: 0.3,
    sinceBanned: 0,
    note: '',
    noteT: 99,
    done: false,
  });
  const cb = useRef({ onMiss, onWin });
  cb.current = { onMiss, onWin };

  const shake = () => {
    if (!reducedRef.current) gsap.fromTo(rootRef.current, { x: 0 }, { keyframes: { x: [-7, 6, -4, 2, 0] }, duration: 0.3, ease: 'none' });
  };
  const showStatus = () => {
    const g = stateRef.current;
    const el = statusRef.current;
    if (!el) return;
    const noting = !g.done && g.noteT < 1.2;
    const text = g.done ? 'All clear' : noting ? g.note : `${p.need - g.stopped} to stop`;
    if (el.textContent !== text) el.textContent = text;
    el.style.color = noting ? DANGER : '';
  };

  /** A tap on bag slot i: pull it off the belt. */
  const pull = (i: number) => {
    const g = stateRef.current;
    const b = g.bags[i];
    if (g.done || !b || b.state !== 'ride') return;
    if (g.banned[i]) {
      b.state = 'pulled';
      b.t = 0;
      g.stopped += 1;
      // Pulled off the belt: a note that climbs with each bag, and a swish as it lifts away.
      gameSfx.hit(g.stopped - 1);
      gameSfx.whoosh(0.25, 0.08);
      if (meterRef.current) meterRef.current.style.transform = `scaleX(${g.stopped / p.need})`;
      if (g.stopped >= p.need) {
        g.done = true;
        gsap.fromTo(meterRef.current, { opacity: 0.4 }, { opacity: 1, duration: 0.12, yoyo: true, repeat: 3 });
        cb.current.onWin();
      }
    } else if (!b.wrong) {
      b.wrong = true;
      b.state = 'cleared';
      b.t = 0;
      g.note = 'That bag was clean';
      g.noteT = 0;
      shake();
      cb.current.onMiss();
    }
    showStatus();
  };

  useEffect(() => {
    const g = stateRef.current;

    const spawn = (i: number) => {
      // Banned about half the time, and never more than two clean bags in a row.
      const banned = g.sinceBanned >= 2 || Math.random() < 0.5;
      g.sinceBanned = banned ? 0 : g.sinceBanned + 1;
      const safe = [...SAFE_ITEMS.keys()].sort(() => Math.random() - 0.5);
      const slotsX = Math.random() < 0.5 ? [-4.5, 4.5] : [4.5, -4.5];
      const c: Contents = {
        color: BAG_COLORS[Math.floor(Math.random() * BAG_COLORS.length)]!,
        banned: banned ? Math.floor(Math.random() * BANNED_ITEMS.length) : null,
        items: banned ? [[safe[0]!, slotsX[0]!]] : [
          [safe[0]!, slotsX[0]!],
          [safe[1]!, slotsX[1]!],
        ],
      };
      g.banned[i] = banned;
      g.bags[i] = { state: 'ride', x: -BAG_W / 2 - 2, t: 0, wrong: false, scanned: false };
      setContents((prev) => prev.map((old, k) => (k === i ? { ...c, items: banned ? [...c.items, [-1, slotsX[1]!]] : c.items } : old)));
    };

    const tick = (_time: number, deltaMs: number) => {
      const dt = Math.min(0.05, deltaMs / 1000) * gamePace();
      const slow = reducedRef.current ? 0.85 : 1;
      g.noteT += dt;

      if (!g.done) {
        g.spawnIn -= dt;
        // Never closer than a bag's width to the last one in.
        const room = g.bags.every((b) => b.state !== 'ride' || b.x > BAG_W / 2 + 4);
        if (g.spawnIn <= 0 && room) {
          const free = g.bags.findIndex((b) => b.state === 'off');
          if (free >= 0) {
            spawn(free);
            g.spawnIn = p.gap * (1 + Math.random() * 0.3);
          }
        }
      }

      g.bags.forEach((b, i) => {
        b.t += dt;
        if (b.state === 'ride') {
          b.x += p.speed * slow * dt;
          // The scanner beeps as each bag goes in (the same beep for every bag, so it's no hint).
          if (!b.scanned && b.x + BAG_W / 2 >= winL) {
            b.scanned = true;
            gameSfx.beep(1320, 0.05, 0.05);
          }
          if (b.x - BAG_W / 2 > 100) {
            // Off the end of the belt. A banned bag that got through is a miss.
            b.state = 'off';
            if (g.banned[i] && !g.done) {
              g.note = 'One got through';
              g.noteT = 0;
              shake();
              cb.current.onMiss();
            }
          }
        } else if ((b.state === 'pulled' || b.state === 'cleared') && b.t > 0.5) {
          b.state = 'off';
        }

        const lift = b.state === 'pulled' ? -b.t * 60 : 0;
        const tf = `translate(${b.x.toFixed(2)} ${(BELT_Y + lift).toFixed(2)})`;
        const el = bagRefs.current[i];
        const xr = xrayRefs.current[i];
        const shown = b.state !== 'off';
        if (el) {
          el.style.display = shown ? '' : 'none';
          el.setAttribute('transform', tf);
          el.style.pointerEvents = b.state === 'ride' ? '' : 'none';
        }
        if (xr) {
          xr.style.display = shown ? '' : 'none';
          xr.setAttribute('transform', tf);
          xr.style.opacity = b.state === 'pulled' ? String(Math.max(0, 1 - b.t * 2)) : '1';
        }
        const mk = markRefs.current[i];
        if (mk) {
          mk.style.display = b.state === 'pulled' || b.state === 'cleared' ? '' : 'none';
          mk.setAttribute('transform', `translate(${b.x.toFixed(2)} ${(BELT_Y - BAG_H / 2 - 4 + lift * 0.3).toFixed(2)})`);
          mk.style.opacity = String(Math.max(0, 1 - b.t * 2));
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
    // showStatus and spawn only read refs and p.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p]);

  const bannedTint = p.red ? DANGER : XRAY_ITEM;
  const bagShape = <rect x={-BAG_W / 2} y={-BAG_H / 2} width={BAG_W} height={BAG_H} rx={2} />;
  return (
    <div ref={rootRef} className="flex size-full flex-col p-4">
      <div role="group" aria-label="Bags on the X-ray belt. Tap a bag with a bottle, scissors or a knife in it." className="relative min-h-0 flex-1 touch-none select-none">
        <svg viewBox="0 0 100 100" className="absolute inset-0 size-full">
          <defs>
            <clipPath id={`${id}-win`}>
              <rect x={winL} y={0} width={p.window} height={100} />
            </clipPath>
          </defs>
          <rect x="0" y="0" width="100" height="100" rx="3" fill={SKY_100} aria-hidden />
          {/* A nested svg keeps bags arriving and leaving inside the square. */}
          <svg x="0" y="0" width="100" height="100">
          {/* The belt, with rollers */}
          <rect x="0" y={BELT_Y - BAG_H / 2 - 3} width="100" height={BAG_H + 6} fill={SKY_200} aria-hidden />
          {Array.from({ length: 11 }, (_, k) => (
            <line key={k} x1={k * 10} x2={k * 10} y1={BELT_Y + BAG_H / 2 + 3} y2={BELT_Y + BAG_H / 2 + 5} stroke={INK_FAINT} strokeWidth="0.6" aria-hidden />
          ))}
          {/* The X-ray window, lit from inside */}
          <rect x={winL} y={BELT_Y - BAG_H / 2 - 9} width={p.window} height={BAG_H + 18} fill="#FFFFFF" aria-hidden />

          {/* Closed bags (everywhere) */}
          {contents.map((c, i) => (
            <g
              key={`bag${i}`}
              ref={(el) => {
                bagRefs.current[i] = el;
              }}
              style={{ display: 'none' }}
              role="button"
              tabIndex={0}
              aria-label="Bag"
              className="cursor-pointer outline-none"
              onPointerDown={(e) => {
                e.preventDefault();
                pull(i);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  pull(i);
                }
              }}
            >
              <rect x={-BAG_W / 2 - 2} y={-BAG_H / 2 - 4} width={BAG_W + 4} height={BAG_H + 8} fill="transparent" />
              <g fill={c.color}>{bagShape}</g>
              <rect x={-4} y={-BAG_H / 2 - 2.8} width={8} height={2.8} rx={1.2} fill="none" stroke={c.color} strokeWidth={1.2} />
            </g>
          ))}

          {/* The same bags seen through the X-ray: only inside the window */}
          <g clipPath={`url(#${id}-win)`} pointerEvents="none" aria-hidden>
            {contents.map((c, i) => (
              <g
                key={`xr${i}`}
                ref={(el) => {
                  xrayRefs.current[i] = el;
                }}
                style={{ display: 'none' }}
              >
                <rect x={-BAG_W / 2} y={-BAG_H / 2} width={BAG_W} height={BAG_H} rx={2} fill={XRAY_BG} stroke={XRAY_ITEM} strokeWidth={0.8} />
                <g transform={`scale(${ITEM_SCALE})`}>
                  {c.items.map(([item, x], k) => (item < 0 ? <g key={k}>{BANNED_ITEMS[c.banned ?? 0]!(x, bannedTint)}</g> : <g key={k}>{SAFE_ITEMS[item]!(x)}</g>))}
                </g>
              </g>
            ))}
          </g>

          {/* The scanner housing over the window */}
          <g aria-hidden>
            <rect x={winL - 2} y={BELT_Y - BAG_H / 2 - 13} width={p.window + 4} height={4} rx={1} fill={INK} />
            <rect x={winL - 2} y={BELT_Y - BAG_H / 2 - 13} width={2} height={BAG_H + 22} fill={INK} />
            <rect x={winL + p.window} y={BELT_Y - BAG_H / 2 - 13} width={2} height={BAG_H + 22} fill={INK} />
            <text x={50} y={BELT_Y - BAG_H / 2 - 15.5} textAnchor="middle" fontSize="4" fill={INK_MUTED} style={{ fontFamily: "'Departure Mono', monospace", letterSpacing: '0.08em' }}>
              X-RAY
            </text>
          </g>

          {/* What to look for: the banned shapes, under the belt */}
          <g aria-hidden>
            <text x={50} y={78} textAnchor="middle" fontSize="3.6" fill={INK_MUTED} style={{ fontFamily: "'Departure Mono', monospace", letterSpacing: '0.08em' }}>
              BANNED
            </text>
            {BANNED_ITEMS.map((item, k) => (
              <g key={k} transform={`translate(${36 + k * 14} 87) scale(${ITEM_SCALE})`}>
                {item(0, bannedTint)}
              </g>
            ))}
          </g>

          {/* A tick over a pulled bag, a cross over a clean one you pulled */}
          {contents.map((_, i) => (
            <g
              key={`mk${i}`}
              ref={(el) => {
                markRefs.current[i] = el;
              }}
              style={{ display: 'none' }}
              pointerEvents="none"
              aria-hidden
            >
              {stateRef.current.banned[i] ? (
                <path d="M-2.4 0L-0.8 1.6L2.6 -1.8" fill="none" stroke={JADE} strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
              ) : (
                <path d="M-2 -2L2 2M2 -2L-2 2" fill="none" stroke={DANGER} strokeWidth={1.3} strokeLinecap="round" />
              )}
            </g>
          ))}
          </svg>
        </svg>
      </div>

      <div className="mt-3">
        <div className="flex items-baseline justify-between">
          <p className="text-xs font-medium text-ink-muted">Stopped</p>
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
