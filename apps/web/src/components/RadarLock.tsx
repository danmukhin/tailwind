import { useGSAP } from '@gsap/react';
import { Button } from './Button.tsx';
import { Crosshair, Trophy, X } from 'lucide-react';
import { CATCH_RADIUS_KM, catchChance, type Award, type CatchXp, type NearbyAircraft, type XpBonus } from '@tw/shared';
import { useCatchBonus } from '../lib/goals.tsx';
import { useToast } from './Toaster.tsx';
import gsap from 'gsap';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { catchPlane } from '../lib/catches.ts';
import { CORAL, CORAL_DARK, DANGER, INK, INK_MUTED, PLANE_PATH, SKY_200, TIER_HEX } from '../lib/format.ts';
import { submitCatch } from '../lib/pilot.ts';
import { markEscaped } from '../lib/escapes.ts';
import {
  arcPath,
  CLEAN_BONUS,
  DRIFT_SECONDS,
  judgeTap,
  landingAngle,
  LOCK_RULES,
  MAX_MISSES,
  polar,
  SPEEDUP,
  STRUGGLE,
  wedgePath,
} from '../lib/radarLock.ts';
import { useSpot } from '../lib/spot.tsx';
import { GAME_INFO, gameFor, gameSummary, type GameKind } from '../games/index.ts';
import { SquawkGame } from '../games/SquawkGame.tsx';
import { TuneGame } from '../games/TuneGame.tsx';
import { WaypointsGame } from '../games/WaypointsGame.tsx';
import { RarityMark } from './RarityMark.tsx';

gsap.registerPlugin(useGSAP);

type Phase = 'intro' | 'playing' | 'rolling' | 'won' | 'failed' | 'lost';

interface RadarLockProps {
  plane: NearbyAircraft;
  /** XP on offer after fair-catch rules; the no-miss bonus multiplies this. */
  reward: CatchXp;
  onClose: () => void;
  onCaught: (xp: number) => void;
  /** Which minigame locks on. Defaults to the plane's own (from its hex). */
  kind?: GameKind;
}

const R = 92; // radar radius in SVG units
const TRAIL_DEG = 36;
const SPARKS = 16;
/** Radius of the catch-chance ring drawn around the reeled-in plane. */
const RING = 30;
/** Least time the reel-in runs before the result shows, so the moment has some suspense. */
const REEL_MS = 2200;
const PROMPT = 'Tap when the sweep is inside the coral zone.';

/**
 * Catch mini-game. GSAP tweens plain objects for the sweep angle and the zone drift;
 * a tap reads both and judges hit / early / late. Difficulty comes from LOCK_RULES by rarity.
 */
export function RadarLock({ plane, reward, onClose, onCaught, kind: kindProp }: RadarLockProps) {
  const kind = kindProp ?? gameFor(plane.hex);
  const { spot } = useSpot();
  const queryClient = useQueryClient();
  const rules = LOCK_RULES[plane.tier];
  const reduceMotion = useRef(window.matchMedia('(prefers-reduced-motion: reduce)').matches).current;
  const startSeconds = rules.sweepSeconds * (reduceMotion ? 1.4 : 1);

  const [phase, setPhase] = useState<Phase>('intro');
  const [locks, setLocks] = useState(0);
  const [misses, setMisses] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [message, setMessage] = useState(kind === 'radar' ? PROMPT : GAME_INFO[kind].how);
  /** The minigame panel closes as soon as it's decided, so the scope shows the getaway. */
  const [gameOver, setGameOver] = useState(false);
  const [earnedXp, setEarnedXp] = useState(0);
  const [sync, setSync] = useState<'pending' | 'counted' | string>('pending');
  const bonus = useCatchBonus(plane);
  const { show: toast } = useToast();
  /** What the server added: event and boost multipliers, and rewards (sets, streaks). */
  const [extras, setExtras] = useState<{ bonuses: XpBonus[]; awards: Award[] }>({ bonuses: [], awards: [] });
  const [chance, setChance] = useState(catchChance(plane.tier, 0, bonus.lure));
  /** Why it got away: too many misses in the lock game, or the catch roll failed. */
  const [lostTo, setLostTo] = useState<'misses' | 'roll'>('misses');

  const rootRef = useRef<HTMLDivElement>(null);
  const radarRef = useRef<SVGSVGElement>(null);
  const sweepRef = useRef<SVGGElement>(null);
  const zoneRef = useRef<SVGGElement>(null);
  const zoneFillRef = useRef<SVGPathElement>(null);
  const bracketsRef = useRef<SVGGElement>(null);
  const lockRingRef = useRef<SVGRectElement>(null);
  const targetRef = useRef<SVGGElement>(null);
  const flashRef = useRef<SVGCircleElement>(null);
  const stampRef = useRef<SVGGElement>(null);
  const burstRef = useRef<SVGGElement>(null);
  const xpRef = useRef<HTMLSpanElement>(null);
  const planeRef = useRef<SVGGElement>(null);
  const tetherRef = useRef<SVGLineElement>(null);
  const ringRef = useRef<SVGGElement>(null);
  const arcRef = useRef<SVGPathElement>(null);
  const gapRef = useRef<SVGPathElement>(null);
  const markerRef = useRef<SVGGElement>(null);
  const shockRef = useRef<SVGCircleElement>(null);
  const caughtStampRef = useRef<SVGGElement>(null);
  const xpFloatRef = useRef<SVGTextElement>(null);

  // Mutable game state read inside GSAP callbacks (no re-render per frame).
  const game = useRef({
    sweep: { deg: 0 },
    drift: { deg: 0 },
    sweepTween: null as gsap.core.Tween | null,
    driftTween: null as gsap.core.Tween | null,
    /** Reel-in loops: pull ripples, the line, the plane fighting it and the bracket wobble. */
    reel: [] as gsap.core.Animation[],
    /** The marker spinning while the server decides. */
    spin: null as gsap.core.Tween | null,
    dir: 1 as 1 | -1,
    seconds: startSeconds,
    locks: 0,
    misses: 0,
    busy: false,
  });

  const rangeKm = Math.max(CATCH_RADIUS_KM * 1.6, plane.distanceKm * 1.5);
  const target = polar((plane.distanceKm / rangeKm) * R, plane.bearingDeg);
  // Zone is drawn around north and rotated into place, so drift is just extra rotation.
  const zonePath = wedgePath(R, -rules.zoneDeg / 2, rules.zoneDeg / 2);
  const trail = dir === 1 ? wedgePath(R, -TRAIL_DEG, 0) : wedgePath(R, 0, TRAIL_DEG);
  const tierColor = TIER_HEX[plane.tier];

  const zoneCenter = () => plane.bearingDeg + game.current.drift.deg;
  const placeZone = () => zoneRef.current?.setAttribute('transform', `rotate(${zoneCenter().toFixed(2)})`);

  const { contextSafe } = useGSAP(
    () => {
      placeZone();
      const tl = gsap.timeline({
        defaults: { ease: 'power2.out', duration: reduceMotion ? 0.01 : 0.3 },
        onComplete: () => {
          setPhase('playing');
          // Other games run in their own panel over the scope; the scope comes back for the reel-in.
          if (kind !== 'radar') return;
          startSweep();
          startDrift();
        },
      });
      tl.from('[data-anim=backdrop]', { opacity: 0 })
        .from('[data-anim=panel]', { y: 20, opacity: 0 }, '<0.05')
        .from('[data-anim=ring]', { scale: 0, svgOrigin: '0 0', stagger: 0.05 }, '-=0.1')
        .from('[data-anim=target]', { scale: 0, transformOrigin: '50% 50%', ease: 'back.out(3)' }, '-=0.1')
        .from(zoneRef.current, { opacity: 0 }, '<');

      return () => {
        game.current.sweepTween?.kill();
        game.current.driftTween?.kill();
      };
    },
    { scope: rootRef },
  );

  /** (Re)start the sweep in the current direction and speed. */
  const startSweep = contextSafe(() => {
    const g = game.current;
    g.sweepTween?.kill();
    g.sweepTween = gsap.to(g.sweep, {
      deg: `+=${360 * g.dir}`,
      duration: g.seconds,
      ease: 'none',
      repeat: -1,
      onUpdate: () => {
        const deg = ((g.sweep.deg % 360) + 360) % 360;
        sweepRef.current?.setAttribute('transform', `rotate(${deg.toFixed(2)})`);
        const inside = judgeTap(deg, zoneCenter(), rules.zoneDeg, g.dir) === 'hit';
        zoneFillRef.current?.setAttribute('fill-opacity', inside ? '0.5' : '0.14');
      },
    });
  });

  /** Epic and Legendary: the zone swings back and forth around the plane. */
  const startDrift = contextSafe(() => {
    const g = game.current;
    if (!rules.driftDeg || reduceMotion) return;
    g.driftTween?.kill();
    g.driftTween = gsap.fromTo(
      g.drift,
      { deg: -rules.driftDeg },
      { deg: rules.driftDeg, duration: DRIFT_SECONDS, ease: 'sine.inOut', yoyo: true, repeat: -1, onUpdate: placeZone },
    );
  });

  const onTap = contextSafe(() => {
    const g = game.current;
    if (kind !== 'radar' || phase !== 'playing' || g.busy) return;
    const deg = ((g.sweep.deg % 360) + 360) % 360;
    const result = judgeTap(deg, zoneCenter(), rules.zoneDeg, g.dir);

    if (result === 'hit') {
      g.locks += 1;
      setLocks(g.locks);
      gsap.fromTo(
        lockRingRef.current,
        { scale: 2.4, opacity: 1, transformOrigin: '50% 50%' },
        { scale: 1, opacity: 0, duration: reduceMotion ? 0.01 : 0.4, ease: 'power3.in' },
      );
      if (g.locks >= rules.locks) return win();

      const left = rules.locks - g.locks;
      setMessage(`Locked. ${left} more. The sweep reverses.`);
      g.busy = true;
      g.sweepTween?.pause();
      gsap.delayedCall(0.35, () => {
        g.busy = false;
        g.dir = g.dir === 1 ? -1 : 1;
        g.seconds *= SPEEDUP;
        setDir(g.dir);
        startSweep();
      });
      return;
    }

    g.misses += 1;
    setMisses(g.misses);
    if (!reduceMotion) {
      gsap.fromTo(radarRef.current, { x: 0 }, { keyframes: { x: [-8, 7, -5, 3, 0] }, duration: 0.3, ease: 'none' });
    }
    if (g.misses >= MAX_MISSES) return lose();
    setMessage(result === 'early' ? 'Early. Wait for the sweep to reach the zone.' : 'Late. Try on the next pass.');
  });

  /**
   * Locked on. Now the catch roll (on the server). While it decides, the plane is reeled in to the
   * middle of the scope and a ring shows the real odds: a marker spins around it and comes to rest
   * inside the coral arc (caught) or in the gap (it breaks free).
   */
  const win = contextSafe(() => {
    const g = game.current;
    g.sweepTween?.kill();
    g.driftTween?.kill();
    g.busy = true;
    const misses = g.misses;
    const claim = Math.round(reward.xp * (misses === 0 ? CLEAN_BONUS : 1));
    const odds = catchChance(plane.tier, misses, bonus.lure);
    setChance(odds);
    setPhase('rolling');
    setMessage(`Locked on. Reeling it in${misses === 0 ? ', clean lock bonus included' : ''}…`);

    const minWait = new Promise((r) => setTimeout(r, reduceMotion ? 0 : REEL_MS));
    const request = submitCatch({ hex: plane.hex, lat: spot?.lat ?? plane.lat, lon: spot?.lon ?? plane.lon, isRemote: spot?.isRemote ?? false, xp: claim, misses });
    void Promise.all([request, minWait]).then(([r]) => {
      // No server: roll the same odds here and keep the catch in this browser only.
      if (r.unreachable) {
        if (Math.random() < odds) return land(true, odds, () => caught(claim, r.error ?? 'Saved in this browser only.'));
        return land(false, odds, () => lose('roll'));
      }
      if (r.ok) return land(true, odds, () => caught(r.xp ?? claim, 'counted', { bonuses: r.bonuses ?? [], awards: r.awards ?? [] }));
      if (r.fled) return land(false, odds, () => lose('roll'));
      // Anything else (left your zone, already caught today): nothing was caught.
      stopReel();
      gsap.to(ringRef.current, { opacity: 0, duration: 0.2 });
      setMessage(r.error ?? 'That catch didn\u2019t count.');
      setPhase('failed');
    });
  });

  // The reel-in itself, once the rolling phase has rendered the ring for these odds.
  useGSAP(
    () => {
      if (phase !== 'rolling') return;
      const g = game.current;
      const t = (sec: number) => (reduceMotion ? 0.01 : sec);
      const tether = tetherRef.current!;
      const follow = () => {
        tether.setAttribute('x2', String(gsap.getProperty(targetRef.current, 'x')));
        tether.setAttribute('y2', String(gsap.getProperty(targetRef.current, 'y')));
      };
      follow();
      gsap.set(markerRef.current, { rotation: 0, svgOrigin: '0 0' });

      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
      tl.to([sweepRef.current, zoneRef.current], { opacity: 0, duration: t(0.2) })
        .to(tether, { opacity: 1, duration: t(0.15) }, '<')
        .fromTo(bracketsRef.current, { scale: 2.6, opacity: 0, rotation: 0, transformOrigin: '50% 50%' }, { scale: 1, opacity: 1, duration: t(0.3) }, '<')
        // The pull: a first tug, a little slip back as it fights, then it comes in fast.
        .to(targetRef.current, {
          keyframes: [
            { x: target.x * 0.72, y: target.y * 0.72, duration: t(0.3), ease: 'power2.out' },
            { x: target.x * 0.82, y: target.y * 0.82, duration: t(0.18), ease: 'sine.inOut' },
            { x: 0, y: 0, duration: t(0.5), ease: 'power3.in' },
          ],
          onUpdate: follow,
        })
        .to(tether, { opacity: 0, duration: t(0.15) })
        // Up close: the plane grows, the brackets frame it and the odds ring draws around it.
        .to(planeRef.current, { scale: 1.7, transformOrigin: '50% 50%', duration: t(0.35), ease: 'back.out(2.2)' }, '<')
        .to(bracketsRef.current, { scale: 1.45, duration: t(0.35), ease: 'back.out(2.2)' }, '<')
        .to(ringRef.current, { opacity: 1, duration: t(0.2) }, '<')
        .fromTo(arcRef.current, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: t(0.55), ease: 'power2.inOut' }, '<');

      if (reduceMotion) return;
      g.reel.push(
        // Ripples rolling in toward the middle while it's being pulled.
        gsap.fromTo('[data-anim=pull]', { attr: { r: R }, opacity: 0.5 }, { attr: { r: 10 }, opacity: 0, duration: 0.9, ease: 'power1.in', stagger: { each: 0.3, repeat: -1 } }),
        gsap.to(tether, { strokeDashoffset: 14, duration: 0.3, ease: 'none', repeat: -1 }),
      );
      tl.call(() => {
        if (game.current.spin === null && phaseRef.current === 'rolling') {
          // The marker spins until the server answers.
          g.spin = gsap.to(markerRef.current, { rotation: '+=360', svgOrigin: '0 0', duration: 0.6, ease: 'none', repeat: -1 });
        }
        g.reel.push(
          // The plane fights the line; rarer planes fight harder.
          gsap.to(planeRef.current, {
            x: `random(-${STRUGGLE[plane.tier]}, ${STRUGGLE[plane.tier]})`,
            y: `random(-${STRUGGLE[plane.tier]}, ${STRUGGLE[plane.tier]})`,
            duration: 0.06,
            ease: 'none',
            repeat: -1,
            repeatRefresh: true,
          }),
          gsap.to(bracketsRef.current, { keyframes: { rotation: [0, -9, 7, -4, 0] }, duration: 0.5, ease: 'none', repeat: -1, repeatDelay: 0.15 }),
        );
      });
    },
    { scope: rootRef, dependencies: [phase] },
  );

  /** Stop the reel-in loops and settle the plane in the middle. */
  const stopReel = contextSafe(() => {
    const g = game.current;
    g.reel.forEach((x) => x.kill());
    g.reel = [];
    g.spin?.kill();
    g.spin = null;
    gsap.set(planeRef.current, { x: 0, y: 0 });
    gsap.set(bracketsRef.current, { rotation: 0 });
    gsap.set('[data-anim=pull]', { opacity: 0 });
  });

  /** The answer is in: the marker slows down and comes to rest on the outcome, then it plays. */
  const land = contextSafe((success: boolean, odds: number, then: () => void) => {
    const g = game.current;
    const marker = markerRef.current;
    g.spin?.kill();
    g.spin = gsap.to({}, {}); // a placeholder so a late reel-in callback doesn't start spinning again
    const now = Number(gsap.getProperty(marker, 'rotation')) || 0;
    const end = now - (((now % 360) + 360) % 360) + 720 + landingAngle(odds, success, Math.random());
    gsap.to(marker, {
      rotation: end,
      svgOrigin: '0 0',
      duration: reduceMotion ? 0.01 : 1.8,
      ease: 'power4.out',
      onComplete: () => {
        stopReel();
        then();
      },
    });
  });

  const caught = contextSafe((xp: number, syncState: string, more?: { bonuses: XpBonus[]; awards: Award[] }) => {
    catchPlane(plane, spot?.isRemote ?? false, xp);
    if (more) setExtras(more);
    void queryClient.invalidateQueries({ queryKey: ['progress'] });
    // Rewards also go to toasts, so they're still there after the game closes.
    for (const a of more?.awards ?? []) toast({ id: `award-${a.id}`, icon: Trophy, title: a.title, body: a.detail, durationMs: 12_000 });
    // New verified XP: refresh level, zones and the leaderboard straight away.
    void queryClient.invalidateQueries({ queryKey: ['profile'] });
    void queryClient.invalidateQueries({ queryKey: ['zones'] });
    void queryClient.invalidateQueries({ queryKey: ['leaderboard'] });
    setEarnedXp(xp);
    setSync(syncState);
    setMessage('Caught!');
    if (xpFloatRef.current) xpFloatRef.current.textContent = `+${xp} XP`;
    const d = reduceMotion ? 0.01 : 1;
    gsap
      .timeline({ defaults: { ease: 'power3.out' }, onComplete: () => setPhase('won') })
      // The arc lights up where the marker stopped and the brackets snap shut on the plane…
      .to(arcRef.current, { attr: { 'stroke-width': 7 }, duration: 0.12 * d, yoyo: true, repeat: 1 })
      .to(bracketsRef.current, { scale: 1.05, duration: 0.18 * d, ease: 'back.in(3)' }, '<')
      .to(planeRef.current, { scale: 2, duration: 0.18 * d, ease: 'back.out(3)' }, '<0.1')
      // …then it bursts: the ring flies outward, a shockwave crosses the scope, sparks scatter.
      .to(ringRef.current, { scale: 1.35, opacity: 0, transformOrigin: '50% 50%', duration: 0.45 * d })
      .fromTo(shockRef.current, { attr: { r: 12 }, opacity: 0.55 }, { attr: { r: R }, opacity: 0, duration: 0.7 * d, ease: 'power2.out' }, '<')
      .fromTo('[data-anim=burst-ring]', { attr: { r: 6 }, opacity: 0.9 }, { attr: { r: 52 }, opacity: 0, duration: 0.7 * d }, '<')
      .fromTo(
        '[data-anim=spark]',
        { x: 0, y: 0, opacity: 1, scale: 1.2 },
        {
          x: (i: number) => Math.sin((i / SPARKS) * Math.PI * 2) * (34 + (i % 3) * 10),
          y: (i: number) => -Math.cos((i / SPARKS) * Math.PI * 2) * (34 + (i % 3) * 10),
          opacity: 0,
          scale: 0.3,
          duration: 0.85 * d,
          ease: 'power2.out',
          stagger: 0.008,
        },
        '<',
      )
      .to(planeRef.current, { scale: 1.7, duration: 0.3 * d, ease: 'power2.out' }, '<')
      // The XP rises off the plane and the stamp lands with a thump.
      .fromTo(xpFloatRef.current, { y: 0, opacity: 0 }, { y: -20, opacity: 1, duration: 0.5 * d }, '<0.1')
      .fromTo(
        caughtStampRef.current,
        { scale: 2.2, opacity: 0, rotation: 10, transformOrigin: '50% 50%' },
        { scale: 1, opacity: 1, rotation: -6, duration: 0.35 * d, ease: 'back.out(2.6)' },
        '<0.05',
      )
      .fromTo(radarRef.current, { y: 0 }, { keyframes: { y: [3, -2, 1, 0] }, duration: 0.25 * d, ease: 'none' }, '<0.25');
  });

  /**
   * It gets away: three misses in the lock game, or the catch roll failed (then it jolts free of
   * the line first). Either way it's off limits until it leaves your zone and comes back.
   */
  const lose = contextSafe((why: 'misses' | 'roll' = 'misses') => {
    const g = game.current;
    g.sweepTween?.kill();
    g.driftTween?.kill();
    stopReel();
    g.busy = true;
    markEscaped(plane.hex);
    setLostTo(why);
    setMessage(why === 'roll' ? 'It broke free and got away.' : 'Lost contact.');
    const away = polar(150, plane.trackDeg ?? plane.bearingDeg);
    const d = reduceMotion ? 0.01 : 1;

    const tl = gsap.timeline({ defaults: { ease: 'power2.out' }, onComplete: () => setPhase('lost') });
    if (why === 'roll') {
      // The gap the marker stopped in flashes, the scope jolts, and the line snaps.
      tl.fromTo(gapRef.current, { opacity: 0 }, { opacity: 1, duration: 0.1 * d, yoyo: true, repeat: 3 })
        .fromTo(radarRef.current, { x: 0 }, { keyframes: { x: [-9, 8, -6, 4, -2, 0] }, duration: 0.35 * d, ease: 'none' }, '<')
        .to(bracketsRef.current, { scale: 3, rotation: 25, duration: 0.35 * d, ease: 'power2.in' }, '-=0.1')
        .to(planeRef.current, { scale: 1, duration: 0.3 * d }, '<');
    }
    tl
      .fromTo(flashRef.current, { opacity: 0 }, { opacity: 0.22, duration: 0.12, yoyo: true, repeat: 1 })
      .to([sweepRef.current, zoneRef.current], { opacity: 0.15, duration: 0.3 }, '<')
      .to([ringRef.current, bracketsRef.current], { opacity: 0, duration: 0.25 }, '<')
      // The plane turns tail and flies off the edge of the scope.
      .to(targetRef.current, { x: `+=${away.x}`, y: `+=${away.y}`, opacity: 0, duration: reduceMotion ? 0.01 : 1.1, ease: 'power2.in' }, '<0.1')
      .fromTo(
        stampRef.current,
        { scale: 1.8, opacity: 0, rotation: -14, transformOrigin: '50% 50%' },
        { scale: 1, opacity: 1, rotation: -8, duration: reduceMotion ? 0.01 : 0.35, ease: 'back.out(2.5)' },
        '-=0.45',
      );
  });

  // Result: XP counts up, then the strip shows the catch.
  useGSAP(
    () => {
      if (phase !== 'won') return;
      gsap.from('[data-anim=result]', { y: 12, opacity: 0, duration: 0.3, ease: 'power2.out' });
      const counter = { v: 0 };
      gsap.to(counter, {
        v: earnedXp,
        duration: reduceMotion ? 0.01 : 0.8,
        ease: 'power2.out',
        onUpdate: () => {
          if (xpRef.current) xpRef.current.textContent = `+${Math.round(counter.v)} XP`;
        },
        onComplete: () => {
          if (xpRef.current) xpRef.current.textContent = `+${earnedXp} XP`;
          onCaught(earnedXp);
        },
      });
    },
    { scope: rootRef, dependencies: [phase] },
  );

  // Keyboard: Space/Enter to lock, Escape to close.
  const tapRef = useRef(onTap);
  tapRef.current = onTap;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (kind === 'radar' && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        tapRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, kind]);

  /** A mistake in one of the other minigames: same rules as a missed tap. */
  const gameMiss = contextSafe(() => {
    const g = game.current;
    if (g.busy) return;
    g.misses += 1;
    setMisses(g.misses);
    if (g.misses >= MAX_MISSES) {
      setGameOver(true);
      return lose();
    }
    setMessage(`Missed. ${MAX_MISSES - g.misses} ${MAX_MISSES - g.misses === 1 ? 'miss' : 'misses'} left before it gets away.`);
  });

  return createPortal(
    <div ref={rootRef} className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal aria-label={`Catch ${plane.callsign}`}>
      <div data-anim="backdrop" className="absolute inset-0 bg-ink/30 backdrop-blur-sm" onClick={onClose} />

      <div data-anim="panel" className="relative w-full max-w-[420px] overflow-hidden rounded-xl bg-white">
        <div className="flex items-start justify-between gap-4 px-5 pt-5">
          <div className="min-w-0">
            <RarityMark tier={plane.tier} />
            <h2 className="mt-1 truncate text-xl font-semibold">
              {plane.airlineName ?? plane.callsign} {plane.typeCode ? plane.typeName : ''}
            </h2>
            <p className="mt-0.5 text-sm text-ink-muted">
              {GAME_INFO[kind].name}. {gameSummary(kind, plane.tier)}
            </p>
          </div>
          <Button variant="ghost" size="sm" icon={X} onClick={onClose} aria-label="Close" className="!px-2" />
        </div>

        <div className="relative mx-auto mt-3 w-full max-w-[360px]">
        {/* Non-radar games play here, over the scope; the scope shows again for the reel-in */}
        {kind !== 'radar' && !gameOver && (phase === 'intro' || phase === 'playing') && (
          <div className="absolute inset-0 z-10 mx-5 bg-white">
            {kind === 'tune' && <TuneGame tier={plane.tier} onMiss={gameMiss} onWin={win} />}
            {kind === 'waypoints' && <WaypointsGame tier={plane.tier} onMiss={gameMiss} onWin={win} />}
            {kind === 'squawk' && <SquawkGame tier={plane.tier} onMiss={gameMiss} onWin={win} />}
          </div>
        )}
        <svg
          ref={radarRef}
          viewBox="-100 -100 200 200"
          className="block w-full cursor-crosshair touch-manipulation select-none px-5"
          onPointerDown={(e) => {
            e.preventDefault();
            onTap();
          }}
          role="button"
          aria-label="Radar. Tap when the sweep is inside the coral zone."
        >
          <circle data-anim="ring" r={R} fill="#FFFFFF" />
          <circle data-anim="ring" r={R} fill="none" stroke={SKY_200} strokeWidth="1" />
          <circle data-anim="ring" r={R * 0.66} fill="none" stroke={SKY_200} strokeWidth="0.6" />
          <circle data-anim="ring" r={R * 0.33} fill="none" stroke={SKY_200} strokeWidth="0.6" />

          <g ref={zoneRef}>
            <path ref={zoneFillRef} d={zonePath} fill={CORAL} fillOpacity="0.14" stroke={CORAL} strokeOpacity="0.7" strokeWidth="0.7" />
          </g>

          <g ref={sweepRef}>
            <path d={trail} fill={INK} fillOpacity="0.07" />
            <line x1="0" y1="0" x2="0" y2={-R} stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
          </g>

          <circle ref={flashRef} r={R} fill={DANGER} opacity="0" pointerEvents="none" />
          <circle r="2.4" fill={INK} />

          {/* Reel-in: ripples pulling toward the middle, the line to the plane, the catch shockwave */}
          <g pointerEvents="none">
            {[0, 1, 2].map((i) => (
              <circle key={i} data-anim="pull" r={R} fill="none" stroke={CORAL} strokeWidth="0.8" opacity="0" />
            ))}
            <line ref={tetherRef} x1="0" y1="0" x2={target.x} y2={target.y} stroke={CORAL_DARK} strokeWidth="1.3" strokeDasharray="4 3" strokeLinecap="round" opacity="0" />
            <circle ref={shockRef} r="12" fill="none" stroke={CORAL} strokeWidth="2" opacity="0" />
          </g>

          {/* The odds ring: the coral arc is your catch chance, the marker shows the roll */}
          <g ref={ringRef} opacity="0" pointerEvents="none">
            <circle r={RING} fill="none" stroke={SKY_200} strokeWidth="3" />
            <path ref={gapRef} d={arcPath(RING, chance * 360, 360)} fill="none" stroke={DANGER} strokeWidth="3.5" opacity="0" />
            <path ref={arcRef} d={arcPath(RING, 0, chance * 360)} fill="none" stroke={CORAL} strokeWidth="3.5" strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset="1" />
            <g ref={markerRef}>
              <path d={`M0 ${-RING + 5} L-3.6 ${-RING - 5} L3.6 ${-RING - 5} Z`} fill={INK} stroke="#FFFFFF" strokeWidth="1" strokeLinejoin="round" />
            </g>
            <text y={RING + 15} textAnchor="middle" fill={INK_MUTED} fontSize="9" fontWeight="600" fontFamily="Barlow">
              {Math.round(chance * 100)}% chance
            </text>
          </g>

          <g ref={targetRef} transform={`translate(${target.x.toFixed(2)} ${target.y.toFixed(2)})`}>
            <rect ref={lockRingRef} x="-7" y="-7" width="14" height="14" rx="2" fill="none" stroke={CORAL} strokeWidth="1.4" opacity="0" />
            <g ref={planeRef} data-anim="target">
              <path
                d={PLANE_PATH}
                transform={`rotate(${plane.trackDeg ?? 0}) translate(-6 -6) scale(0.5)`}
                fill={tierColor}
                style={{ filter: `drop-shadow(0 0 3px ${tierColor})` }}
              />
            </g>
            <g ref={bracketsRef} opacity="0" stroke={CORAL} strokeWidth="1.6" fill="none" strokeLinecap="round">
              <path d="M-13 -7 V-13 H-7" />
              <path d="M7 -13 H13 V-7" />
              <path d="M13 7 V13 H7" />
              <path d="M-7 13 H-13 V7" />
            </g>
            <g ref={burstRef} pointerEvents="none">
              <circle data-anim="burst-ring" r="4" fill="none" stroke={CORAL} strokeWidth="1.5" opacity="0" />
              {Array.from({ length: SPARKS }, (_, i) => (
                <circle key={i} data-anim="spark" r={i % 2 ? 1.6 : 2.2} fill={i % 3 ? CORAL : tierColor} opacity="0" />
              ))}
            </g>
          </g>

          <text ref={xpFloatRef} y={-RING - 8} textAnchor="middle" fill={CORAL_DARK} fontSize="13" fontWeight="700" fontFamily="Barlow Semi Condensed" opacity="0" pointerEvents="none">
            +XP
          </text>

          <g ref={caughtStampRef} opacity="0" pointerEvents="none" transform="translate(0 56)">
            <rect x="-38" y="-13" width="76" height="26" rx="5" fill="#FFFFFF" stroke={CORAL_DARK} strokeWidth="2" />
            <text y="5" textAnchor="middle" fill={CORAL_DARK} fontSize="14" fontWeight="700" fontFamily="Barlow Semi Condensed" letterSpacing="0.5">
              Caught!
            </text>
          </g>

          <g ref={stampRef} opacity="0" pointerEvents="none">
            <rect x="-46" y="-13" width="92" height="26" rx="5" fill="#FFFFFF" stroke={DANGER} strokeWidth="2" />
            <text y="5" textAnchor="middle" fill={DANGER} fontSize="13" fontWeight="700" fontFamily="Barlow Semi Condensed">
              {lostTo === 'roll' ? 'Got away' : 'Lost contact'}
            </text>
          </g>

        </svg>
        </div>

        {phase === 'won' ? (
          <div data-anim="result" className="px-5 pb-5 pt-3">
            <p className="text-2xl font-semibold">Caught</p>
            <p className="mt-1 text-ink-muted">
              <span ref={xpRef} className="tabular font-display font-semibold text-coral-dark">
                +0 XP
              </span>
              {misses === 0 && <span>, with the no-miss bonus</span>}
              {extras.bonuses.length > 0 && <span>, {extras.bonuses.map((b) => `${b.label} ×${b.factor}`).join(', ')}</span>}
            </p>
            {extras.awards.length > 0 && (
              <ul className="mt-3 border-t border-cloud-200">
                {extras.awards.map((a) => (
                  <li key={a.id} className="flex items-start gap-2 border-b border-cloud-200 py-2">
                    <Trophy size={18} strokeWidth={2} className="mt-0.5 shrink-0 text-coral-dark" aria-hidden />
                    <span>
                      <span className="block font-medium">{a.title}</span>
                      <span className="block text-sm text-ink-muted">{a.detail}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-1 text-sm text-ink-muted">
              {sync === 'pending' ? 'Sending to the leaderboard…' : sync === 'counted' ? 'Counted on the leaderboard.' : sync}
            </p>
            <Button variant="dark" size="lg" onClick={onClose} block className="mt-4">
              Back to the scope
            </Button>
          </div>
        ) : (
          <div className="px-5 pb-5 pt-3">
            <div className="flex items-center justify-between text-sm text-ink-muted">
              {kind === 'radar' ? <Tally label="Locks" count={rules.locks} filled={locks} color={CORAL} /> : <span>{GAME_INFO[kind].name}</span>}
              <Tally label="Misses" count={MAX_MISSES} filled={misses} color={DANGER} />
            </div>
            <p className="mt-3 min-h-[1.5rem] text-ink" aria-live="polite">
              {message}
            </p>
            {phase === 'lost' ? (
              <>
                <p className="text-sm text-ink-muted">You can try this plane again after it leaves your zones and comes back in.</p>
                <Button variant="dark" size="lg" onClick={onClose} block className="mt-3">
                  Back to the scope
                </Button>
              </>
            ) : phase === 'failed' ? (
              <Button variant="dark" size="lg" onClick={onClose} block className="mt-3">
                Back to the scope
              </Button>
            ) : (
              <>
                {(kind === 'radar' || phase === 'rolling') && (
                  <Button size="lg" icon={Crosshair} onClick={onTap} disabled={phase !== 'playing'} block className="mt-3">
                    {phase === 'rolling' ? 'Reeling it in…' : 'Lock on'}
                    {phase !== 'rolling' && <kbd className="ml-1 rounded-md bg-ink/10 px-1.5 py-0.5 font-sans text-xs font-medium">Space</kbd>}
                  </Button>
                )}
                <p className="mt-2 text-center text-xs text-ink-faint">
                  {phase === 'rolling'
                    ? `${Math.round(chance * 100)}% catch chance: the marker has to stop in the coral arc.`
                    : `Catch chance ${Math.round(catchChance(plane.tier, 1, bonus.lure) * 100)}%, or ${Math.round(catchChance(plane.tier, 0, bonus.lure) * 100)}% with no misses${bonus.lure ? ' (Lure on)' : ''}. Worth ${Math.round(reward.xp * bonus.factor)} XP, ${Math.round(reward.xp * CLEAN_BONUS * bonus.factor)} with no misses${bonus.bonuses.length ? ` (${bonus.bonuses.map((b) => `${b.label} ×${b.factor}`).join(', ')})` : ''}.`}
                </p>
              </>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

function Tally({ label, count, filled, color }: { label: string; count: number; filled: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      {label}
      <span className="flex gap-1">
        {Array.from({ length: count }, (_, i) => (
          <span
            key={i}
            className="size-3 rounded-sm border transition-colors"
            style={{ borderColor: color, backgroundColor: i < filled ? color : 'transparent' }}
          />
        ))}
      </span>
    </div>
  );
}
