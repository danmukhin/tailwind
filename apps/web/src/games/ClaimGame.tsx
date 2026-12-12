import type { RarityTier } from '@tw/shared';
import gsap from 'gsap';
import { useEffect, useRef, useState } from 'react';
import { DANGER, INK, INK_FAINT, INK_MUTED, SKY_100, SKY_200 } from '../lib/format.ts';
import { gameLoop, gameSfx } from '../lib/gameSound.ts';
import { useReducedMotion } from '../lib/motion.ts';
import type { MiniGameProps } from './index.ts';

/**
 * Baggage claim, by rarity. need: your bags to grab, bags: how many ride the carousel, speed:
 * belt speed (units per second along the loop), seconds: time to grab them all before it counts
 * as a miss and the clock restarts, lookalikes: bags the same colour as yours but without your
 * ribbon.
 */
export const CLAIM: Record<RarityTier, { need: number; bags: number; speed: number; seconds: number; lookalikes: number }> = {
  common: { need: 3, bags: 9, speed: 31, seconds: 17, lookalikes: 1 },
  uncommon: { need: 3, bags: 10, speed: 34, seconds: 17, lookalikes: 2 },
  rare: { need: 4, bags: 11, speed: 37, seconds: 19, lookalikes: 2 },
  epic: { need: 4, bags: 12, speed: 40, seconds: 19, lookalikes: 3 },
  legendary: { need: 5, bags: 12, speed: 43, seconds: 21, lookalikes: 3 },
};

export function claimSummary(tier: RarityTier): string {
  const p = CLAIM[tier];
  return `Grab your ${p.need} bags in ${p.seconds} s.${p.lookalikes ? ' Watch for lookalikes.' : ''}`;
}

// The carousel, seen from above: a stadium loop. Straights from x = L to R at y = TOP and BOT.
const L = 27;
const R = 73;
const RAD = 21;
const MID = 47;
const TOP = MID - RAD;
const BOT = MID + RAD;
const STRAIGHT = R - L;
const ARC = Math.PI * RAD;
const LOOP = 2 * STRAIGHT + 2 * ARC;
/** Where you stand: the middle of the bottom straight, this wide. */
const ZONE_W = 19;
const ZONE_L = 50 - ZONE_W / 2;

/** A point on the loop at distance s (clockwise from the bottom-left corner, heading right). */
function along(s: number): { x: number; y: number; a: number } {
  s = ((s % LOOP) + LOOP) % LOOP;
  if (s < STRAIGHT) return { x: L + s, y: BOT, a: 0 };
  s -= STRAIGHT;
  if (s < ARC) {
    const t = s / RAD; // 0..π, up the right end
    return { x: R + Math.sin(t) * RAD, y: MID + Math.cos(t) * RAD, a: (-t * 180) / Math.PI };
  }
  s -= ARC;
  if (s < STRAIGHT) return { x: R - s, y: TOP, a: 180 };
  s -= STRAIGHT;
  const t = s / RAD; // down the left end
  return { x: L - Math.sin(t) * RAD, y: MID - Math.cos(t) * RAD, a: 180 - (t * 180) / Math.PI };
}

const COLORS = ['#2A8C95', INK, '#56617F', '#18506A', '#55A69C', '#8590AA'];
const RIBBON = '#E0A410';
const BAG_W = 12.5;
const BAG_H = 8.5;

interface Look {
  color: string;
  ribbon: string | null;
  mine: boolean;
}

/**
 * Baggage claim. Bags ride round the carousel; yours are the ones with the gold ribbon (shown at
 * the top). Tap one of yours while it's in front of you (the marked bit of belt) to grab it.
 * Tapping someone else's bag is a miss; tapping yours before it reaches you just says wait. Grab
 * them all before the clock runs out (running out is a miss, and the clock starts again). Rarer
 * planes run the belt faster, with more bags and lookalikes in your colour without the ribbon.
 */
export function ClaimGame({ tier, onMiss, onWin }: MiniGameProps) {
  const p = CLAIM[tier];
  const reduced = useReducedMotion();
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;

  const [mineColor] = useState(() => COLORS[Math.floor(Math.random() * COLORS.length)]!);
  const [looks] = useState<Look[]>(() => {
    const others = COLORS.filter((c) => c !== mineColor);
    const list: Look[] = [];
    for (let k = 0; k < p.need; k++) list.push({ color: mineColor, ribbon: RIBBON, mine: true });
    for (let k = 0; k < p.lookalikes; k++) list.push({ color: mineColor, ribbon: k % 2 ? INK_FAINT : null, mine: false });
    while (list.length < p.bags) list.push({ color: others[list.length % others.length]!, ribbon: Math.random() < 0.3 ? '#FFFFFF' : null, mine: false });
    // Shuffle, but keep your bags apart so two never arrive together.
    for (let tries = 0; tries < 50; tries++) {
      list.sort(() => Math.random() - 0.5);
      const idx = list.flatMap((b, i) => (b.mine ? [i] : []));
      if (idx.every((v, j) => j === 0 || v - idx[j - 1]! > 1) && (idx.length < 2 || idx[0]! + list.length - idx.at(-1)! > 1)) break;
    }
    return list;
  });

  const rootRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const meterRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLDivElement>(null);
  const bagRefs = useRef<(SVGGElement | null)[]>([]);
  const stateRef = useRef({
    s: looks.map((_, i) => (i / looks.length) * LOOP + Math.random() * 4),
    state: looks.map(() => 'ride' as 'ride' | 'grabbed' | 'gone'),
    t: looks.map(() => 0),
    wobble: looks.map(() => 99),
    got: 0,
    elapsed: 0,
    note: '',
    noteT: 99,
    noteBad: false,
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
    const text = g.done ? 'All your bags' : noting ? g.note : `${p.need - g.got} to grab`;
    if (el.textContent !== text) el.textContent = text;
    el.style.color = noting && g.noteBad ? DANGER : '';
  };
  const note = (text: string, bad: boolean) => {
    const g = stateRef.current;
    g.note = text;
    g.noteT = 0;
    g.noteBad = bad;
  };

  const tap = (i: number) => {
    const g = stateRef.current;
    if (g.done || g.state[i] !== 'ride') return;
    const look = looks[i]!;
    const pos = along(g.s[i]!);
    const inFront = pos.y === BOT && pos.x >= ZONE_L - 1 && pos.x <= ZONE_L + ZONE_W + 1;
    if (!look.mine) {
      g.wobble[i] = 0;
      note('Not your bag', true);
      shake();
      cb.current.onMiss();
    } else if (!inFront) {
      g.wobble[i] = 0;
      gameSfx.tap(0.8);
      note('Wait till it reaches you', false);
    } else {
      g.state[i] = 'grabbed';
      g.t[i] = 0;
      g.got += 1;
      // Grabbed: a note that climbs with each of your bags.
      gameSfx.hit(g.got - 1);
      if (meterRef.current) meterRef.current.style.transform = `scaleX(${g.got / p.need})`;
      if (g.got >= p.need) {
        g.done = true;
        gsap.fromTo(meterRef.current, { opacity: 0.4 }, { opacity: 1, duration: 0.12, yoyo: true, repeat: 3 });
        cb.current.onWin();
      }
    }
    showStatus();
  };

  useEffect(() => {
    const g = stateRef.current;
    // The carousel's motor, a quiet hum while it turns.
    const belt = gameLoop('engine', 0.3);
    belt.set(0.1);
    /** Whole seconds left on the clock, for the last-three-seconds beeps. */
    let lastLeft = Math.ceil(p.seconds - g.elapsed);
    const tick = (_time: number, deltaMs: number) => {
      const dt = Math.min(0.05, deltaMs / 1000);
      const slow = reducedRef.current ? 0.85 : 1;
      g.noteT += dt;
      if (g.done) belt.stop();
      if (!g.done) {
        g.elapsed += dt;
        if (g.elapsed >= p.seconds) {
          g.elapsed = 0;
          note('Out of time', true);
          shake();
          cb.current.onMiss();
        }
        // A soft tick for each of the last three seconds.
        const left = Math.ceil(p.seconds - g.elapsed);
        if (left !== lastLeft && left <= 3) gameSfx.beep(660, 0.04, 0.05);
        lastLeft = left;
      }
      if (timeRef.current) timeRef.current.style.transform = `scaleX(${Math.max(0, 1 - g.elapsed / p.seconds)})`;

      looks.forEach((_, i) => {
        g.t[i]! += dt;
        g.wobble[i]! += dt;
        const el = bagRefs.current[i];
        if (g.state[i] === 'ride') g.s[i]! += p.speed * slow * dt;
        if (g.state[i] === 'grabbed' && g.t[i]! > 0.45) {
          g.state[i] = 'gone';
          // Set down beside you.
          gameSfx.thud(0.1);
        }
        if (!el) return;
        if (g.state[i] === 'gone') {
          el.style.display = 'none';
          return;
        }
        const pos = along(g.s[i]!);
        // Grabbed: lifted off towards you at the bottom.
        const u = g.state[i] === 'grabbed' ? g.t[i]! / 0.45 : 0;
        const y = pos.y + u * 30;
        const sc = 1 + u * 0.5;
        const wob = g.wobble[i]! < 0.3 ? Math.sin(g.wobble[i]! * 40) * 6 * (1 - g.wobble[i]! / 0.3) : 0;
        el.setAttribute('transform', `translate(${pos.x.toFixed(2)} ${y.toFixed(2)}) rotate(${wob.toFixed(1)}) scale(${sc.toFixed(2)})`);
        el.style.opacity = String(1 - u);
        el.style.pointerEvents = g.state[i] === 'ride' ? '' : 'none';
      });
      showStatus();
    };
    gsap.ticker.add(tick);
    const root = rootRef.current;
    const meter = meterRef.current;
    return () => {
      gsap.ticker.remove(tick);
      gsap.killTweensOf([root, meter]);
      belt.stop();
    };
    // showStatus and note only read refs and p.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, looks]);

  const bag = (look: Look) => (
    <>
      <rect x={-BAG_W / 2} y={-BAG_H / 2} width={BAG_W} height={BAG_H} rx={1.4} fill={look.color} />
      <rect x={-1.8} y={-BAG_H / 2 - 1.6} width={3.6} height={1.6} rx={0.8} fill="none" stroke={look.color} strokeWidth={0.8} />
      {look.ribbon && <rect x={-BAG_W / 2 + 2} y={-BAG_H / 2} width={1.6} height={BAG_H} fill={look.ribbon} />}
    </>
  );

  return (
    <div ref={rootRef} className="flex size-full flex-col p-4">
      <div role="group" aria-label="The baggage carousel. Tap your bags, the ones with the gold ribbon, when they reach you." className="relative min-h-0 flex-1 touch-none select-none">
        <svg viewBox="0 0 100 100" className="absolute inset-0 size-full">
          <rect x="0" y="0" width="100" height="100" rx="3" fill={SKY_100} aria-hidden />
          {/* Your bag, so you know what to look for */}
          <g aria-hidden>
            <text x="4" y="9" fontSize="3.6" fill={INK_MUTED} style={{ fontFamily: "'Departure Mono', monospace", letterSpacing: '0.06em' }}>
              YOUR BAG
            </text>
            <g transform="translate(34 7.4)">{bag({ color: mineColor, ribbon: RIBBON, mine: true })}</g>
          </g>
          {/* The belt: a wide loop with the centre plate */}
          <path
            d={`M${L} ${BOT}H${R}A${RAD} ${RAD} 0 0 0 ${R} ${TOP}H${L}A${RAD} ${RAD} 0 0 0 ${L} ${BOT}Z`}
            fill="none"
            stroke={SKY_200}
            strokeWidth={13}
            aria-hidden
          />
          <path
            d={`M${L} ${BOT - 7}H${R}A${RAD - 7} ${RAD - 7} 0 0 0 ${R} ${TOP + 7}H${L}A${RAD - 7} ${RAD - 7} 0 0 0 ${L} ${BOT - 7}Z`}
            fill="#FFFFFF"
            stroke={INK_FAINT}
            strokeWidth={0.5}
            aria-hidden
          />
          {/* Where you stand */}
          <g aria-hidden>
            <rect x={ZONE_L} y={BOT - 7} width={ZONE_W} height={14} fill="none" stroke={INK} strokeWidth={0.7} strokeDasharray="1.6 1.2" />
            <text x={50} y={BOT + 13} textAnchor="middle" fontSize="3.6" fill={INK} style={{ fontFamily: "'Departure Mono', monospace", letterSpacing: '0.06em' }}>
              YOU
            </text>
          </g>
          {looks.map((look, i) => (
            <g
              key={i}
              ref={(el) => {
                bagRefs.current[i] = el;
              }}
              role="button"
              tabIndex={0}
              aria-label={look.mine ? 'Your bag' : 'Someone else’s bag'}
              className="cursor-pointer outline-none"
              onPointerDown={(e) => {
                e.preventDefault();
                tap(i);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  tap(i);
                }
              }}
            >
              <rect x={-BAG_W / 2 - 2} y={-BAG_H / 2 - 3} width={BAG_W + 4} height={BAG_H + 5} fill="transparent" />
              {bag(look)}
            </g>
          ))}
        </svg>
      </div>

      <div className="mt-3">
        <div className="flex items-baseline justify-between">
          <p className="text-xs font-medium text-ink-muted">Your bags</p>
          {/* Written by the game loop. */}
          <p ref={statusRef} className="tabular font-mono text-xs text-ink-muted" aria-live="polite" />
        </div>
        <div className="mt-1 h-2.5 overflow-hidden rounded-sm bg-cloud-200">
          <div ref={meterRef} className="h-full origin-left bg-jade-dark" style={{ transform: 'scaleX(0)' }} />
        </div>
        <div className="mt-1.5 h-1 overflow-hidden rounded-sm bg-cloud-200" aria-hidden>
          <div ref={timeRef} className="h-full origin-left bg-ink/50" />
        </div>
      </div>
    </div>
  );
}
