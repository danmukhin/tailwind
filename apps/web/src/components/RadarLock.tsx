import { useGSAP } from '@gsap/react';
import { Button } from './Button.tsx';
import { Crosshair, Volume2, VolumeX, X } from 'lucide-react';
import { CATCH_RADIUS_KM, PERKS, RARITY_TIERS, TYPE_SPECS, type CatchXp, type NearbyAircraft } from '@tw/shared';
import { useToast } from './Toaster.tsx';
import gsap from 'gsap';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { catchPlane } from '../lib/catches.ts';
import { JADE, JADE_DARK, INK, DANGER, planePath, SKY_200, TIER_HEX, TIER_INK } from '../lib/format.ts';
import { gameSfx } from '../lib/gameSound.ts';
import { hasSeenGame, markGameSeen } from '../lib/gamesSeen.ts';
import { gamePace, setGamePace } from '../lib/gamePace.ts';
import { loseWobble, recordAttempt, startPressure, startWobble, submitCatch } from '../lib/pilot.ts';
import { markEscaped } from '../lib/escapes.ts';
import { catchSounds, primeAudio, setSoundOn, useSoundOn } from '../lib/catchSound.ts';
import { catchHaptics } from '../lib/haptics.ts';
import { HapticArea } from './HapticArea.tsx';
import {
  arcPath,
  CLEAN_BONUS,
  DRIFT_SECONDS,
  judgeTap,
  lockRules,
  MAX_MISSES,
  polar,
  SPEEDUP,
  STRUGGLE,
  wedgePath,
} from '../lib/radarLock.ts';
import { useSpot } from '../lib/spot.tsx';
import { GAME_INFO, gameFor, WOBBLE, type GameKind } from '../games/index.ts';
import { GAME_COMPONENTS } from '../games/all.ts';
import { armGameKeys } from '../lib/gameKeys.ts';
import { useDarkGame } from '../lib/gameDark.ts';
import { holdSelection, noContextMenu } from '../lib/gameTouch.ts';
import { flourishRoomWanted, FlourishCard, FlourishSky, GLOW, ORNATE, playFlourish } from './CatchFlourish.tsx';

gsap.registerPlugin(useGSAP);

type Phase = 'intro' | 'playing' | 'reeling' | 'won' | 'failed' | 'lost';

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
/**
 * The caught plane's victory loop, a ribbon that's different every catch: it spirals out from the
 * middle, sweeps 320–540° round the scope (either way, starting anywhere) with its distance from
 * the middle gently wobbling, and spirals back in to the middle, where the XP appears. `reach` is
 * how far out it swings. A smooth curve (Catmull-Rom) through points along the way, as an SVG path.
 */
function randomContrail(reach: number) {
  const dir = Math.random() < 0.5 ? 1 : -1;
  const start = Math.random() * 360;
  const sweep = 320 + Math.random() * 220;
  const waves = 1 + Math.floor(Math.random() * 3);
  const wobble = 0.08 + Math.random() * 0.17;
  const phase = Math.random() * Math.PI * 2;
  const steps = 12;
  const pts = [{ x: 0, y: 0 }];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    // Out from the middle quickly, round at full reach, then home to the middle.
    const envelope = Math.min(1, 0.25 + t * 3.5) * Math.min(1, (1 - t) * 3.6);
    const r = reach * envelope * (1 - wobble + wobble * Math.sin(t * Math.PI * 2 * waves + phase));
    const a = ((start + dir * sweep * t) * Math.PI) / 180;
    pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  }
  const at = (k: number) => pts[Math.min(pts.length - 1, Math.max(0, k))]!;
  const f = (v: number) => v.toFixed(1);
  let d = 'M0 0';
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    d += ` C${f(p1.x + (p2.x - p0.x) / 6)} ${f(p1.y + (p2.y - p0.y) / 6)} ${f(p2.x - (p3.x - p1.x) / 6)} ${f(p2.y - (p3.y - p1.y) / 6)} ${f(p2.x)} ${f(p2.y)}`;
  }
  return d;
}

/** Most pings the biggest planes send across the room. */
const MAX_PINGS = 5;

/**
 * How big the plane is, 0 to 1, from its wingspan: a regional jet (~70 ft) is 0, a 737 about 0.25,
 * a 777 about 0.7, an A380 (262 ft) 1. The catch gets grander with it. Unknown types sit at 0.3.
 */
function planeSize(typeCode: string | null) {
  const span = typeCode ? TYPE_SPECS[typeCode]?.wingspanFt : undefined;
  return span == null ? 0.3 : Math.min(1, Math.max(0, (span - 70) / 190));
}
/** Radius of the capture ring drawn around the reeled-in plane. */
const RING = 30;
/** Least time the reel-in runs before the catch lands, so the moment plays out. */
const REEL_MS = 850;

/**
 * Catch mini-game. GSAP tweens plain objects for the sweep angle and the zone drift;
 * a tap reads both and judges hit / early / late. Difficulty comes from lockRules by rarity (harder when wobbled).
 */
/** A bonus stamp's width for its text (10px bold Barlow Semi Condensed, letter-spaced). */
const stampWidth = (text: string) => Math.round(text.length * 5.2 + 8);

export function RadarLock({ plane, reward, onClose, onCaught, kind: kindProp }: RadarLockProps) {
  const kind = kindProp ?? gameFor(plane.hex);
  const Game = GAME_COMPONENTS[kind];
  const { spot } = useSpot();
  const queryClient = useQueryClient();
  // Record perk "Wobble" (set below, once the server says who wobbled this game).
  const [wobbleBy, setWobbleBy] = useState<string | null>(null);
  // Record perk "Pressure" (Streaks, 2026-12-16): a friend made this game allow one miss, not three.
  const [pressureBy, setPressureBy] = useState<string | null>(null);
  const missLimitRef = useRef<number>(MAX_MISSES);
  const missLimit = pressureBy ? PERKS.pressureMisses : MAX_MISSES;
  const rules = lockRules(plane.tier, !!wobbleBy);
  /** The rules for the sweep and drift tweens, which outlive a render (a wobble can land mid-game). */
  const rulesRef = useRef(rules);
  rulesRef.current = rules;
  const reduceMotion = useRef(window.matchMedia('(prefers-reduced-motion: reduce)').matches).current;
  const startSeconds = rules.sweepSeconds * (reduceMotion ? 1.4 : 1);
  /**
   * This game's layout, new every time (the user, 2026-12-16: "the radar lock is always in the same
   * place for each rarity level"). The target used to sit at the plane's real bearing with the
   * sweep starting at north, clockwise, but your catchable planes are all in your own zones, so
   * they came from the same direction and every game played the same. Now the target points a
   * random way (at the plane's real distance), and the sweep starts at least 90° from it, turning
   * either way.
   */
  const [layout] = useState(() => {
    const bearing = Math.random() * 360;
    return { bearing, sweepStart: (bearing + 90 + Math.random() * 180) % 360, dir: (Math.random() < 0.5 ? 1 : -1) as 1 | -1 };
  });

  // The full directions the first time you meet a game; after that, just a short cue.
  const [firstTime] = useState(() => !hasSeenGame(kind));
  useEffect(() => markGameSeen(kind), [kind]);
  const [phase, setPhase] = useState<Phase>('intro');
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const [locks, setLocks] = useState(0);
  const [misses, setMisses] = useState(0);
  const [dir, setDir] = useState<1 | -1>(layout.dir);
  // Feedback only (locks, misses, reeling): the how-to sits once, under the plane's name.
  const [message, setMessage] = useState('');
  /** The minigame panel closes as soon as it's decided, so the scope shows the getaway. */
  const [gameOver, setGameOver] = useState(false);
  const [earnedXp, setEarnedXp] = useState(0);
  /** The card has turned over: only then does Done appear (the user, 2026-12-13: "dont show done button before card is revealed"). */
  const [revealed, setRevealed] = useState(false);
  const [sync, setSync] = useState<'pending' | 'counted' | string>('pending');
  /** Set when this catch finished today's challenge. */
  const [challengeBonus, setChallengeBonus] = useState<{ text: string; xp: number } | null>(null);
  /** Caught with no misses: the "Perfect" stamp shows. */
  const [perfect, setPerfect] = useState(false);
  /**
   * Record perks: what the catch did for perks: shrugged the wobble off, matched a call-out, lost
   * half to a snipe, tipped the Top XP holder.
   */
  const wobbledRef = useRef(false);
  const [perkNews, setPerkNews] = useState<{
    shrug?: { xp: number; by: string };
    callout?: { xp: number; by: string };
    sniped?: { xp: number; by: string };
    tip?: { to: string; xp: number };
    /** Perfect streak bonus: this catch was the nth perfect game in a row in its game. */
    streak?: { n: number; pct: number; xp: number };
  }>({});
  const birdRef = useRef<SVGSVGElement>(null);
  const { show: toast } = useToast();
  const soundIsOn = useSoundOn();

  const rootRef = useRef<HTMLDivElement>(null);
  const radarRef = useRef<SVGSVGElement>(null);
  /** Around the scope: shrinks after a catch when the card needs the room (celebrate). */
  const scopeWrapRef = useRef<HTMLDivElement>(null);
  // Dark theme: the scope and the game draw in the dark palette (lib/gameDark.ts).
  const darkGameRef = useDarkGame();
  const setScopeWrap = useCallback(
    (el: HTMLDivElement | null) => {
      scopeWrapRef.current = el;
      darkGameRef(el);
    },
    [darkGameRef],
  );
  const sweepRef = useRef<SVGGElement>(null);
  const zoneRef = useRef<SVGGElement>(null);
  const zoneFillRef = useRef<SVGPathElement>(null);
  const bracketsRef = useRef<SVGGElement>(null);
  const lockRingRef = useRef<SVGRectElement>(null);
  const targetRef = useRef<SVGGElement>(null);
  const flashRef = useRef<SVGCircleElement>(null);
  const stampRef = useRef<SVGGElement>(null);
  const contrailRef = useRef<SVGPathElement>(null);
  const planeRef = useRef<SVGGElement>(null);
  const tetherRef = useRef<SVGLineElement>(null);
  const ringRef = useRef<SVGGElement>(null);
  const arcRef = useRef<SVGPathElement>(null);
  const shockRef = useRef<SVGCircleElement>(null);
  const caughtStampRef = useRef<SVGGElement>(null);
  const xpFloatRef = useRef<SVGTextElement>(null);
  const centreDotRef = useRef<SVGCircleElement>(null);

  // Mutable game state read inside GSAP callbacks (no re-render per frame).
  const game = useRef({
    sweep: { deg: layout.sweepStart },
    drift: { deg: 0 },
    sweepTween: null as gsap.core.Tween | null,
    driftTween: null as gsap.core.Tween | null,
    /** Reel-in loops: pull ripples, the line, the plane fighting it and the bracket wobble. */
    reel: [] as gsap.core.Animation[],
    dir: layout.dir,
    seconds: startSeconds,
    locks: 0,
    misses: 0,
    busy: false,
  });

  const rangeKm = Math.max(CATCH_RADIUS_KM * 1.6, plane.distanceKm * 1.5);
  const target = polar((plane.distanceKm / rangeKm) * R, layout.bearing);
  // Zone is drawn around north and rotated into place, so drift is just extra rotation.
  const zonePath = wedgePath(R, -rules.zoneDeg / 2, rules.zoneDeg / 2);
  const trail = dir === 1 ? wedgePath(R, -TRAIL_DEG, 0) : wedgePath(R, 0, TRAIL_DEG);
  const tierColor = TIER_HEX[plane.tier];
  // Bigger planes, grander catch: more and brighter pings, a wider loop, a thicker contrail, bigger XP.
  const size = planeSize(plane.typeCode);
  const pingCount = 2 + Math.round(size * (MAX_PINGS - 2));
  /** The caught XP's font size: bigger planes, bigger number. */
  const xpFont = Math.round(21 + size * 9);
  // The bonuses won with this catch, as stamps above the XP (bottom first, in the order they stamp on).
  // Jade: XP for you. Record perks: red for the XP a snipe took, gold for the tip you gave a record
  // holder (it isn't yours).
  const bonuses = [
    perfect && { id: 'perfect', text: `PERFECT ×${CLEAN_BONUS}`, color: JADE },
    perkNews.streak && { id: 'streak', text: `STREAK ×${perkNews.streak.n} +${Math.round(perkNews.streak.pct * 100)}%`, color: JADE },
    reward.airportPct > 0 && { id: 'airport', text: `AIRPORT +${reward.airportPct}%`, color: JADE },
    challengeBonus && { id: 'daily', text: `DAILY +${challengeBonus.xp} XP`, color: JADE },
    perkNews.shrug && { id: 'shrug', text: `SHRUGGED OFF +${perkNews.shrug.xp} XP`, color: JADE },
    perkNews.callout && { id: 'callout', text: `CALL-OUT MATCHED +${perkNews.callout.xp} XP`, color: JADE },
    perkNews.sniped && { id: 'sniped', text: `SNIPED BY ${perkNews.sniped.by.toUpperCase()} −${perkNews.sniped.xp} XP`, color: DANGER },
    perkNews.tip && { id: 'tip', text: `TIP +${perkNews.tip.xp} TO ${perkNews.tip.to.toUpperCase()}`, color: TIER_INK.legendary },
  ].filter((b) => !!b);

  const zoneCenter = () => layout.bearing + game.current.drift.deg;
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
      tl.from('[data-anim=backdrop]', { opacity: 0, duration: reduceMotion ? 0.01 : 0.4 })
        // Phones: the sheet slides up from the bottom edge; elsewhere the card rises a little.
        .from('[data-anim=panel]', window.matchMedia('(max-width: 639px)').matches ? { yPercent: 35, opacity: 0, duration: reduceMotion ? 0.01 : 0.26, ease: 'power3.out' } : { y: 20, opacity: 0 }, '<0.05')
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

  // Record perk "Wobble": a friend who holds a record made this game harder, its own way (WOBBLE in
  // games/index.ts: two rarities harder, a twist, and its own speed-up). The other games remount
  // with the harder rules (keyed on it below); radar lock picks them up here. The dialog gives a
  // little wobble and a bird flaps across the top, never over the game itself.
  // One call per game: the server uses the wobble up when asked, and dev mode runs effects twice.
  const wobbleCall = useRef<Promise<string | null> | null>(null);
  useEffect(() => {
    let live = true;
    void (wobbleCall.current ??= startWobble()).then((by) => {
      if (!live || !by) return;
      wobbledRef.current = true;
      setGamePace(WOBBLE[kind].pace);
      setWobbleBy(by);
    });
    return () => {
      live = false;
      setGamePace(1);
    };
  }, []);
  // Record perk "Pressure": a friend who holds the Streaks record made this game allow one miss.
  const pressureCall = useRef<Promise<string | null> | null>(null);
  useEffect(() => {
    let live = true;
    void (pressureCall.current ??= startPressure()).then((by) => {
      if (!live || !by) return;
      missLimitRef.current = PERKS.pressureMisses;
      setPressureBy(by);
    });
    return () => {
      live = false;
    };
  }, []);
  // Lose a wobbled game (the plane gets away, or you close it mid-game) and you pay the wobbler
  // (the user, 2026-12-14: "wobble should give something to the person wobbled").
  const wobbleSettledRef = useRef(false);
  const settleLostWobble = useCallback(() => {
    if (!wobbledRef.current || wobbleSettledRef.current) return;
    wobbleSettledRef.current = true;
    void loseWobble().then(() => queryClient.invalidateQueries({ queryKey: ['profile'] }));
  }, [queryClient]);
  useEffect(() => {
    if (phase === 'lost') settleLostWobble();
  }, [phase, settleLostWobble]);
  useEffect(
    () => () => {
      if (phaseRef.current === 'intro' || phaseRef.current === 'playing') settleLostWobble();
    },
    [settleLostWobble],
  );
  // The Hangar's Logbook: every real game, won or lost, from when it starts. Closing it once it's
  // started counts as lost (like a wobble); closing during the intro doesn't count at all.
  const playedAtRef = useRef(0);
  const attemptLoggedRef = useRef(false);
  const logAttempt = useCallback(
    (won: boolean) => {
      if (attemptLoggedRef.current || !playedAtRef.current) return;
      attemptLoggedRef.current = true;
      recordAttempt({ game: kind, tier: plane.tier, wobbled: wobbledRef.current, won, misses: game.current.misses, ms: Math.round(performance.now() - playedAtRef.current) });
    },
    [kind, plane.tier],
  );
  useEffect(() => {
    if (phase === 'playing' && !playedAtRef.current) playedAtRef.current = performance.now();
    if (phase === 'lost') logAttempt(false);
  }, [phase, logAttempt]);
  useEffect(
    () => () => {
      if (phaseRef.current === 'playing') logAttempt(false);
    },
    [logAttempt],
  );
  useGSAP(
    () => {
      if (!wobbleBy || reduceMotion) return;
      gsap.fromTo('[data-anim=panel]', { rotation: 0 }, { keyframes: { rotation: [0, -1.6, 1.3, -0.7, 0] }, duration: 0.7, ease: 'none', transformOrigin: '50% 100%' });
      const bird = birdRef.current;
      const width = rootRef.current?.querySelector('[data-anim=panel]')?.getBoundingClientRect().width ?? 400;
      if (bird) {
        gsap.fromTo(bird, { x: -40, y: 0 }, { x: width + 40, duration: 3.2, ease: 'none', repeat: -1, repeatDelay: 3, delay: 0.4 });
        gsap.to(bird, { y: 6, duration: 0.8, ease: 'sine.inOut', yoyo: true, repeat: -1 });
        gsap.to(bird.querySelectorAll('[data-anim=wing]'), { scaleY: -0.6, transformOrigin: '50% 100%', duration: 0.18, ease: 'sine.inOut', yoyo: true, repeat: -1 });
      }
    },
    { scope: rootRef, dependencies: [wobbleBy] },
  );
  // ...and keeps swaying, unevenly, the whole time you play, so a wobbled game can't go unnoticed (the
  // user, 2026-12-14: "make the wobble worse, no one is noticing it").
  const swaying = !!wobbleBy && !reduceMotion && (phase === 'intro' || phase === 'playing');
  useEffect(() => {
    const panel = rootRef.current?.querySelector('[data-anim=panel]');
    if (!swaying || !panel) return;
    const sway = gsap.to(panel, {
      keyframes: { rotation: [0, -1.3, 1.1, -0.6, 1.4, -0.9, 0] },
      duration: 2.6,
      ease: 'none',
      repeat: -1,
      delay: 0.7,
      transformOrigin: '50% 100%',
    });
    return () => {
      sway.kill();
      gsap.to(panel, { rotation: 0, duration: 0.25, overwrite: 'auto' });
    };
  }, [swaying]);

  /** (Re)start the sweep in the current direction and speed. */
  const startSweep = contextSafe(() => {
    const g = game.current;
    g.sweepTween?.kill();
    g.sweepTween = gsap.to(g.sweep, {
      deg: `+=${360 * g.dir}`,
      duration: g.seconds / gamePace(),
      ease: 'none',
      repeat: -1,
      onUpdate: () => {
        const deg = ((g.sweep.deg % 360) + 360) % 360;
        sweepRef.current?.setAttribute('transform', `rotate(${deg.toFixed(2)})`);
        const inside = judgeTap(deg, zoneCenter(), rulesRef.current.zoneDeg, g.dir) === 'hit';
        zoneFillRef.current?.setAttribute('fill-opacity', inside ? '0.5' : '0.14');
      },
    });
  });

  /** Epic and Legendary: the zone swings back and forth around the plane. */
  const startDrift = contextSafe(() => {
    const g = game.current;
    const { driftDeg } = rulesRef.current;
    if (!driftDeg || reduceMotion) return;
    g.driftTween?.kill();
    g.driftTween = gsap.fromTo(
      g.drift,
      { deg: -driftDeg },
      { deg: driftDeg, duration: DRIFT_SECONDS / gamePace(), ease: 'sine.inOut', yoyo: true, repeat: -1, onUpdate: placeZone },
    );
  });

  // A wobble usually lands during the intro; if the sweep is already going, restart it on the harder
  // rules (and, before the first lock, at the harder sweep speed).
  useEffect(() => {
    if (!wobbleBy || kind !== 'radar') return;
    const g = game.current;
    if (g.locks === 0) g.seconds = rulesRef.current.sweepSeconds * (reduceMotion ? 1.4 : 1);
    if (phaseRef.current !== 'playing') return;
    startSweep();
    startDrift();
    // Only when the wobble lands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wobbleBy]);

  const onTap = contextSafe(() => {
    const g = game.current;
    if (kind !== 'radar' || phase !== 'playing' || g.busy) return;
    const deg = ((g.sweep.deg % 360) + 360) % 360;
    const result = judgeTap(deg, zoneCenter(), rules.zoneDeg, g.dir);

    if (result === 'hit') {
      g.locks += 1;
      setLocks(g.locks);
      // A lock rings higher each time; the last one is the win's three notes instead.
      if (g.locks >= rules.locks) gameSfx.win();
      else gameSfx.hit(g.locks * 2);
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
    gameSfx.miss();
    if (!reduceMotion) {
      gsap.fromTo(radarRef.current, { x: 0 }, { keyframes: { x: [-8, 7, -5, 3, 0] }, duration: 0.3, ease: 'none' });
    }
    if (g.misses >= missLimitRef.current) return lose();
    setMessage(result === 'early' ? 'Early. Wait for the sweep to reach the zone.' : 'Late. Try on the next pass.');
  });

  /**
   * Won the game: the plane is caught. While the server records it, the plane is reeled in to the
   * middle of the scope and the capture ring closes around it.
   */
  const win = contextSafe(() => {
    const g = game.current;
    g.sweepTween?.kill();
    g.driftTween?.kill();
    g.busy = true;
    const misses = g.misses;
    logAttempt(true);
    const claim = Math.round(reward.xp * (misses === 0 ? CLEAN_BONUS : 1));
    setPhase('reeling');
    setMessage(`Locked on. Reeling it in${misses === 0 ? ', with the perfect bonus' : ''}…`);

    const minWait = new Promise((r) => setTimeout(r, reduceMotion ? 0 : REEL_MS));
    const request = submitCatch({ hex: plane.hex, lat: spot?.lat ?? plane.lat, lon: spot?.lon ?? plane.lon, isRemote: spot?.isRemote ?? false, xp: claim, misses, wobbled: wobbledRef.current });
    void Promise.all([request, minWait]).then(([r]) => {
      // The bonus stamps are drawn now, so the catch animation below can stamp each one on.
      flushSync(() => {
        setPerfect(misses === 0);
        if (r.ok && r.challenge?.justDone) setChallengeBonus({ text: r.challenge.text, xp: r.challenge.reward });
        if (r.ok) setPerkNews({ shrug: r.shrug, callout: r.callout, sniped: r.sniped, tip: r.tip, streak: r.streak });
      });
      // Perks follow every catch: it may have won you a record (or the perk news above).
      if (r.ok) void queryClient.invalidateQueries({ queryKey: ['perks'] });
      // No server: keep the catch in this browser only.
      if (r.unreachable) return land(() => caught(claim, r.error ?? 'Saved in this browser only.'));
      if (r.ok) {
        // Today's challenges moved on: fetch them again. (This used to write the one challenge into
        // the cache, where the profile menu keeps the whole day's list, and opening the menu after a
        // catch crashed; 2026-12-16, the user: "when you click on your profile the screen goes white".)
        if (r.challenge) void queryClient.invalidateQueries({ queryKey: ['challenge'] });
        return land(() => caught(r.xp ?? claim, 'counted'));
      }
      // Anything else (left your zone, already caught today): nothing was caught.
      stopReel();
      gsap.to(ringRef.current, { opacity: 0, duration: 0.2 });
      setMessage(r.error ?? 'That catch didn\u2019t count.');
      setPhase('failed');
    });
  });

  // The reel-in itself.
  useGSAP(
    () => {
      if (phase !== 'reeling') return;
      const g = game.current;
      const t = (sec: number) => (reduceMotion ? 0.01 : sec);
      const tether = tetherRef.current!;
      const follow = () => {
        tether.setAttribute('x2', String(gsap.getProperty(targetRef.current, 'x')));
        tether.setAttribute('y2', String(gsap.getProperty(targetRef.current, 'y')));
      };
      follow();

      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
      tl.to([sweepRef.current, zoneRef.current], { opacity: 0, duration: t(0.2) })
        .to(tether, { opacity: 1, duration: t(0.15) }, '<')
        .fromTo(bracketsRef.current, { scale: 2.6, opacity: 0, rotation: 0, transformOrigin: '50% 50%' }, { scale: 1, opacity: 1, duration: t(0.2) }, '<')
        // The pull: a first tug, a little slip back as it fights, then it comes in fast.
        .to(targetRef.current, {
          keyframes: [
            { x: target.x * 0.72, y: target.y * 0.72, duration: t(0.18), ease: 'power2.out' },
            { x: target.x * 0.82, y: target.y * 0.82, duration: t(0.1), ease: 'sine.inOut' },
            { x: 0, y: 0, duration: t(0.3), ease: 'power3.in' },
          ],
          onUpdate: follow,
        })
        .to(tether, { opacity: 0, duration: t(0.1) })
        // Up close: the plane grows, the brackets frame it and the capture ring draws around it.
        .to(planeRef.current, { scale: 1.7, transformOrigin: '50% 50%', duration: t(0.25), ease: 'back.out(2.2)' }, '<')
        .to(bracketsRef.current, { scale: 1.45, duration: t(0.25), ease: 'back.out(2.2)' }, '<')
        .to(ringRef.current, { opacity: 1, duration: t(0.2) }, '<')
        .fromTo(arcRef.current, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: t(0.3), ease: 'power2.inOut' }, '<');

      if (reduceMotion) return;
      g.reel.push(
        // Ripples rolling in toward the middle while it's being pulled.
        gsap.fromTo('[data-anim=pull]', { attr: { r: R }, opacity: 0.5 }, { attr: { r: 10 }, opacity: 0, duration: 0.9, ease: 'power1.in', stagger: { each: 0.3, repeat: -1 } }),
        gsap.to(tether, { strokeDashoffset: 14, duration: 0.3, ease: 'none', repeat: -1 }),
      );
      tl.call(() => {
        if (phaseRef.current !== 'reeling') return;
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
    gsap.set(planeRef.current, { x: 0, y: 0 });
    gsap.set(bracketsRef.current, { rotation: 0 });
    gsap.set('[data-anim=pull]', { opacity: 0 });
  });

  /** The server has it: stop the reel-in and play the catch. */
  const land = contextSafe((then: () => void) => {
    stopReel();
    then();
  });

  const caught = contextSafe((xp: number, syncState: string) => {
    catchPlane(plane, spot?.isRemote ?? false, xp);
    // New verified XP: refresh level, zones and the leaderboard straight away.
    void queryClient.invalidateQueries({ queryKey: ['profile'] });
    void queryClient.invalidateQueries({ queryKey: ['zones'] });
    void queryClient.invalidateQueries({ queryKey: ['leaderboard'] });
    setEarnedXp(xp);
    setSync(syncState);
    // A perfect catch (no misses) shows its bonus on its own beat, so it's clear where the XP came from
    // (2026-12-13, the user: "when you get it perfect, its not clear you get a bonus").
    const isPerfect = game.current.misses === 0;
    const baseXp = isPerfect ? Math.round(xp / CLEAN_BONUS) : xp;
    setMessage('Caught!');
    const xpText = xpFloatRef.current;
    if (xpText) xpText.textContent = reduceMotion ? `+${xp} XP` : '+0 XP';
    // The scope's centre dot would sit in the middle of the XP (the user, 2026-12-14: "the dot is in the way").
    gsap.to(centreDotRef.current, { opacity: 0, duration: reduceMotion ? 0.01 : 0.2 });
    const d = reduceMotion ? 0.01 : 1;
    // Sounds on each beat of the animation (just the "Caught!" chime when motion is reduced).
    const sfx = catchSounds(size, plane.tier);
    // …and vibrations on the same beats (on their own switch, so they work with sound off).
    const hx = catchHaptics(size, RARITY_TIERS.indexOf(plane.tier));
    if (reduceMotion) (sfx?.stamp(), hx.stamp());
    else {
      sfx?.snap();
      sfx?.pings(pingCount, 0.32);
      hx.lock(pingCount, 0.32);
    }
    let whoosh: ReturnType<NonNullable<typeof sfx>['whoosh']> | undefined;

    // Radar ping: rings in the rarity colour ripple out from the scope across the dark room.
    const scope = radarRef.current?.getBoundingClientRect();
    const pings = rootRef.current?.querySelectorAll<SVGCircleElement>('[data-anim=ping]');
    if (!reduceMotion && scope && pings?.length) {
      const from = ((scope.width - 40) / 200) * R;
      gsap.set(pings, { attr: { cx: scope.left + scope.width / 2, cy: scope.top + scope.height / 2 } });
      gsap.fromTo(
        [...pings].slice(0, pingCount),
        { attr: { r: from }, opacity: 0.9 },
        { attr: { r: Math.hypot(window.innerWidth, window.innerHeight) / 2 }, opacity: 0, duration: 1.6 + size * 0.6, ease: 'power1.out', stagger: 0.32 },
      );
    }

    // Contrail: the plane loops round the scope, drawing its trail, and lands in the XP.
    const trail = contrailRef.current;
    // A fresh flight path every catch; bigger planes swing wider.
    const path = randomContrail(48 + size * 17);
    rootRef.current?.querySelectorAll('[data-anim=contrail]').forEach((el) => el.setAttribute('d', path));
    const len = trail?.getTotalLength() ?? 0;
    const flight = { p: 0 };
    const fly = () => {
      if (!trail) return;
      const at = trail.getPointAtLength(flight.p * len);
      const ahead = trail.getPointAtLength(Math.min(len, flight.p * len + 1));
      const heading = (Math.atan2(ahead.y - at.y, ahead.x - at.x) * 180) / Math.PI;
      // The plane art points north at its track, so turn it to face along the trail.
      gsap.set(planeRef.current, { x: at.x, y: at.y, rotation: heading + 90 - (plane.trackDeg ?? 0) });
      whoosh?.follow(at.x, at.y);
    };
    const flightSeconds = (1 + size * 0.3) * d;
    const shown = { xp: 0 };
    gsap.set('[data-anim=contrail]', { strokeDasharray: len, strokeDashoffset: len, opacity: 1 });

    const tl = gsap
      .timeline({ defaults: { ease: 'power3.out' }, onComplete: () => setPhase('won') })
      // The ring flashes and the brackets snap shut on the plane…
      .to(arcRef.current, { attr: { 'stroke-width': 7 }, duration: 0.12 * d, yoyo: true, repeat: 1 })
      .to(bracketsRef.current, { scale: 1.05, duration: 0.18 * d, ease: 'back.in(3)' }, '<')
      // …the scope pings and the dialog gives one heartbeat…
      .fromTo(shockRef.current, { attr: { r: 12 }, opacity: 0.6 }, { attr: { r: R }, opacity: 0, duration: 0.8 * d, ease: 'power2.out' }, 0)
      .to('[data-anim=panel]', { keyframes: { scale: [1, 1.025 + size * 0.05, 0.99, 1] }, duration: (0.45 + size * 0.2) * d, ease: 'none' }, '<')
      // The big ones light up the whole room in their rarity colour and shake the dialog.
      .fromTo('[data-anim=flash]', { opacity: 0.12 + size * 0.3 }, { opacity: 0, duration: (0.4 + size * 0.5) * d, ease: 'power2.out' }, 0)
      .fromTo('[data-anim=panel]', { x: 0 }, { keyframes: { x: [0, -4 * size, 4 * size, -2 * size, 0] }, duration: 0.3 * d, ease: 'none' }, 0)
      .to([ringRef.current, bracketsRef.current], { opacity: 0, duration: 0.25 * d }, 0.15 * d)
      // …then the plane loops out on its contrail and comes home into the XP.
      .to(planeRef.current, { scale: 1.15 + size * 0.55, duration: 0.2 * d }, 0.1 * d)
      .to(flight, { p: 1, duration: flightSeconds, ease: 'power1.inOut', onStart: () => { if (!reduceMotion) whoosh = sfx?.whoosh(flightSeconds); }, onUpdate: fly }, '<')
      .to('[data-anim=contrail]', { strokeDashoffset: 0, duration: flightSeconds, ease: 'power1.inOut' }, '<')
      .to(planeRef.current, { scale: 0, opacity: 0, duration: 0.15 * d, ease: 'power2.in' })
      .fromTo(xpText, { scale: 0.5, opacity: 0, transformOrigin: '50% 50%' }, { scale: 1, opacity: 1, duration: 0.45 * d, ease: `back.out(${(2 + size * 2.5).toFixed(1)})` }, '<0.05')
      .to(shown, { xp: baseXp, duration: 0.6 * d, ease: 'power1.out', onStart: () => { if (!reduceMotion) sfx?.ticks(0.6); }, onUpdate: () => { if (xpText) xpText.textContent = `+${Math.round(shown.xp)} XP`; } }, '<')
      .to('[data-anim=contrail]', { opacity: 0, duration: 0.6 * d, ease: 'power1.in' }, '<');
    // The bonuses stamp on one by one above the XP: "Perfect ×1.5" (and the XP climbs to the full
    // amount), the My Airport boost, today's challenge (the user, 2026-12-14: "any other bonuses
    // should all be stamps").
    let at = '<0.65';
    for (const el of bonusEls()) {
      tl.fromTo(el, { scale: 2.2, opacity: 0, transformOrigin: '50% 50%' }, { scale: 1, opacity: 1, duration: 0.3 * d, ease: 'back.out(3)', onStart: () => { if (!reduceMotion) (sfx?.snap(), hx.lock(1, 0.1)); } }, at);
      at = '<0.3';
      if (el.dataset.bonus === 'perfect' && isPerfect) {
        tl.to(shown, { xp, duration: 0.4 * d, ease: 'power1.out', onStart: () => { if (!reduceMotion) sfx?.ticks(0.4); }, onUpdate: () => { if (xpText) xpText.textContent = `+${Math.round(shown.xp)} XP`; } }, '<0.1')
          .fromTo(xpText, { scale: 1 }, { keyframes: { scale: [1, 1.18, 1] }, duration: 0.35 * d, ease: 'none' }, '<0.3');
        at = '<0.25';
      }
    }
    // The stamp lands with a thump.
    tl
      .fromTo(
        caughtStampRef.current,
        { scale: 2.2, opacity: 0, rotation: 10, transformOrigin: '50% 50%' },
        { scale: 1, opacity: 1, rotation: -6, duration: 0.35 * d, ease: 'back.out(2.6)' },
        '<0.3',
      )
      .fromTo(
        radarRef.current,
        { y: 0 },
        { keyframes: { y: [2 + size * 5, -1.5 - size * 3, 1, 0] }, duration: (0.22 + size * 0.15) * d, ease: 'none', onStart: () => { if (!reduceMotion) (sfx?.stamp(), hx.stamp()); } },
        '<0.25',
      )
      .call(() => celebrate(() => { if (!reduceMotion) sfx?.fanfare(); }), [], '<');
  });

  /** The bonus stamps drawn in the scope, bottom (nearest the XP) first. */
  const bonusEls = () => [...(rootRef.current?.querySelectorAll<SVGGElement>('[data-anim=bonus]') ?? [])];

  /** Rarer catches: the airshow and the card (CatchFlourish.tsx), as "Caught!" lands. */
  const celebrate = contextSafe((onReveal?: () => void) => {
    const root = rootRef.current;
    const panelEl = root?.querySelector('[data-anim=panel]');
    const play = () => {
      const panel = panelEl?.getBoundingClientRect();
      const scope = radarRef.current?.getBoundingClientRect();
      if (root && panel && scope) playFlourish(root, panel, scope, plane.tier, reduceMotion, onReveal, () => setRevealed(true));
      else setRevealed(true);
    };
    // Short of room above the dialog for the card? Make room first, so the card fits above without
    // covering anything: a dialog in the middle slides down into the space under it, and then (or on
    // a phone's sheet, straight away) the scope, just the XP and stamps by now, shrinks. A sheet's top
    // moves down as far as the scope shrinks; a dialog in the middle, half as far.
    const wrap = scopeWrapRef.current;
    const box = panelEl?.getBoundingClientRect();
    const want = box ? flourishRoomWanted(box) : 0;
    if (panelEl && box && wrap && want > 0) {
      const sheet = window.innerWidth < 640;
      const drop = sheet ? 0 : Math.min(want, Math.max(0, window.innerHeight - box.bottom - 16));
      const w = wrap.getBoundingClientRect().width;
      const maxWidth = Math.max(w * 0.66, w - (want - drop) * (sheet ? 1 : 2));
      if (reduceMotion) (gsap.set(panelEl, { y: drop }), gsap.set(wrap, { maxWidth }), play());
      else {
        gsap.to(panelEl, { y: drop, duration: 0.45, ease: 'power2.inOut' });
        gsap.to(wrap, { maxWidth, duration: 0.45, ease: 'power2.inOut', onComplete: play });
      }
    } else play();
  });

  /** It gets away: three misses. It's off limits until it leaves your zone and comes back. */
  const lose = contextSafe(() => {
    const g = game.current;
    g.sweepTween?.kill();
    g.driftTween?.kill();
    stopReel();
    g.busy = true;
    markEscaped(plane.hex);
    setMessage('Lost contact.');
    const away = polar(150, plane.trackDeg ?? plane.bearingDeg);
    const d = reduceMotion ? 0.01 : 1;

    gsap
      .timeline({ defaults: { ease: 'power2.out' }, onComplete: () => setPhase('lost') })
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

  // The catch is reported up once the stamp has settled. (Done fades in by itself once the card has
  // turned over; it no longer slides up, which pushed past the dialog's bottom and flashed a scrollbar.)
  useGSAP(
    () => {
      if (phase !== 'won') return;
      gsap.delayedCall(reduceMotion ? 0.01 : 0.8, () => onCaught(earnedXp));
    },
    { scope: rootRef, dependencies: [phase] },
  );

  // A Space or Enter held while you play can't press anything after the game ends (see gameKeys.ts).
  const inPlay = (phase === 'intro' || phase === 'playing') && !gameOver;
  useEffect(() => {
    armGameKeys(inPlay);
    return () => armGameKeys(false);
  }, [inPlay]);

  // Keyboard: Space/Enter to lock, Escape to close.
  const tapRef = useRef(onTap);
  tapRef.current = onTap;
  /** When Space or Enter last locked, so the Lock on button's keyboard click can't count twice. */
  const keyTapAt = useRef(-Infinity);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (kind === 'radar' && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        if (e.repeat) return;
        keyTapAt.current = performance.now();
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
    if (g.misses >= missLimitRef.current) {
      setGameOver(true);
      return lose();
    }
    const left = missLimitRef.current - g.misses;
    setMessage(`Missed. ${left} ${left === 1 ? 'miss' : 'misses'} left before it gets away.`);
  });

  return createPortal(
    // Phones (redesigned 2026-12-13): a bottom sheet the full width of the screen, so the game is as
    // big as it can be and right under your thumb, with the dark room above it for the catch's ripples.
    <div ref={rootRef} className="game-surface fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal aria-label={`Catch ${plane.callsign}`} onPointerDownCapture={(e) => {
        primeAudio();
        holdSelection(e);
      }} onKeyDownCapture={primeAudio} onContextMenu={noContextMenu}>
      {/* The room goes dark while you play, so everything else falls away. When you catch the
          plane, pings in its rarity colour ripple out from the scope across the room. */}
      <div data-anim="backdrop" className="absolute inset-0 bg-ink/80 backdrop-blur-md dark:bg-black/80" onClick={onClose} />
      <div data-anim="flash" aria-hidden className="pointer-events-none absolute inset-0 opacity-0" style={{ background: GLOW[plane.tier] }} />
      <FlourishSky tier={plane.tier} />
      <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full">
        {Array.from({ length: MAX_PINGS }, (_, i) => (
          <circle
            key={i}
            data-anim="ping"
            r="0"
            fill="none"
            stroke={GLOW[plane.tier]}
            strokeWidth={1.6 + size * 2.6}
            opacity="0"
            style={{ filter: `drop-shadow(0 0 ${Math.round(4 + size * 12)}px ${GLOW[plane.tier]})` }}
          />
        ))}
      </svg>

      <div data-anim="panel" className="relative max-h-full w-full overflow-y-auto rounded-t-2xl bg-paper pb-[env(safe-area-inset-bottom)] sm:max-w-[420px] sm:rounded-xl sm:pb-0">
        {wobbleBy && (phase === 'intro' || phase === 'playing') && (
          // The wobble's bird: flaps across the top of the dialog, over the title, never the game.
          <svg ref={birdRef} aria-hidden viewBox="0 0 24 14" className="pointer-events-none absolute left-0 top-1 z-30 h-4 w-7">
            <path data-anim="wing" d="M12 9 Q7 1 1 4" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
            <path data-anim="wing" d="M12 9 Q17 1 23 4" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        )}
        {/* A grab handle, so it reads as a sheet on a phone */}
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-cloud-300 sm:hidden" aria-hidden />
        <div className="flex items-start justify-between gap-4 px-5 pt-3 sm:pt-5">
          <div className="min-w-0">
            {/* No rarity line here (the user, 2026-12-13): the catch reveals it, stamped over the card. */}
            <h2 className="truncate text-xl font-semibold">
              {plane.airlineName ?? plane.callsign} {plane.typeCode ? plane.typeName : ''}
            </h2>
            {(phase === 'intro' || phase === 'playing') && (
              <p className="mt-0.5 text-sm text-ink-muted">
                {firstTime ? GAME_INFO[kind].how : GAME_INFO[kind].cue}
              </p>
            )}
            {wobbleBy && (phase === 'intro' || phase === 'playing') && (
              <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                <span style={{ backgroundColor: DANGER }} className="rounded-[3px] px-1.5 py-1 font-display text-[11px] font-bold uppercase leading-none tracking-[0.08em] text-white">Wobbled by {wobbleBy}</span>
                This game plays two rarities harder, with {WOBBLE[kind].twist}{WOBBLE[kind].pace > 1 ? `, and runs ${Math.round((WOBBLE[kind].pace - 1) * 100)}% faster` : ''}. Win for +{PERKS.shrugXp} XP; lose or close it and you pay {wobbleBy} {PERKS.wobbleLoss}.
              </p>
            )}
            {pressureBy && (phase === 'intro' || phase === 'playing') && (
              <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                <span style={{ backgroundColor: DANGER }} className="rounded-[3px] px-1.5 py-1 font-display text-[11px] font-bold uppercase leading-none tracking-[0.08em] text-white">Pressure from {pressureBy}</span>
                One miss and it gets away.
              </p>
            )}
          </div>
          <div className="flex shrink-0">
            <Button
              variant="ghost"
              size="sm"
              icon={soundIsOn ? Volume2 : VolumeX}
              onClick={() => setSoundOn(!soundIsOn)}
              aria-label={soundIsOn ? 'Mute sounds' : 'Turn sounds on'}
              aria-pressed={!soundIsOn}
              className="!px-2"
            />
            {/* Only while playing: once it's caught or gone, Done is the way out (the user: "why is there an x button if theres a done button"). */}
            {(phase === 'intro' || phase === 'playing') && <Button variant="ghost" size="sm" icon={X} onClick={onClose} aria-label="Close" className="!px-2" />}
          </div>
        </div>

        <div ref={setScopeWrap} className="relative mx-auto mt-3 w-full max-w-[420px] touch-none sm:max-w-[360px]">
        {/* Non-radar games play here, over the scope; the scope shows again for the reel-in */}
        {kind !== 'radar' && !gameOver && (phase === 'intro' || phase === 'playing') && (
          <div className="absolute inset-0 z-10 mx-3 bg-paper sm:mx-5">
            <Game key={wobbleBy ? 'wobbled' : 'plain'} tier={plane.tier} wobbled={!!wobbleBy} plane={{ callsign: plane.callsign, typeCode: plane.typeCode }} onMiss={gameMiss} onWin={win} />
          </div>
        )}
        <HapticArea>
        <svg
          ref={radarRef}
          viewBox="-100 -100 200 200"
          className="block w-full cursor-crosshair touch-manipulation select-none px-3 sm:px-5"
          onPointerDown={(e) => {
            e.preventDefault();
            onTap();
          }}
          role="button"
          aria-label="Radar. Tap when the sweep is inside the green zone."
        >
          <circle data-anim="ring" r={R} fill="#FFFFFF" />
          <circle data-anim="ring" r={R} fill="none" stroke={SKY_200} strokeWidth="1" />
          <circle data-anim="ring" r={R * 0.66} fill="none" stroke={SKY_200} strokeWidth="0.6" />
          <circle data-anim="ring" r={R * 0.33} fill="none" stroke={SKY_200} strokeWidth="0.6" />

          <g ref={zoneRef}>
            <path ref={zoneFillRef} d={zonePath} fill={JADE} fillOpacity="0.14" stroke={JADE} strokeOpacity="0.7" strokeWidth="0.7" />
          </g>

          <g ref={sweepRef} transform={`rotate(${layout.sweepStart.toFixed(2)})`}>
            <path d={trail} fill={INK} fillOpacity="0.07" />
            <line x1="0" y1="0" x2="0" y2={-R} stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
          </g>

          <circle ref={flashRef} r={R} fill={DANGER} opacity="0" pointerEvents="none" />
          <circle ref={centreDotRef} r="2.4" fill={INK} />

          {/* Reel-in: ripples pulling toward the middle, the line to the plane, the catch shockwave */}
          <g pointerEvents="none">
            {[0, 1, 2].map((i) => (
              <circle key={i} data-anim="pull" r={R} fill="none" stroke={JADE} strokeWidth="0.8" opacity="0" />
            ))}
            <line ref={tetherRef} x1="0" y1="0" x2={target.x} y2={target.y} stroke={INK} strokeWidth="1.3" strokeDasharray="4 3" strokeLinecap="round" opacity="0" />
            <circle ref={shockRef} r="12" fill="none" stroke={tierColor} strokeWidth="2" opacity="0" />
          </g>

          {/* The capture ring: draws itself around the plane as it's reeled in */}
          <g ref={ringRef} opacity="0" pointerEvents="none">
            <circle r={RING} fill="none" stroke={SKY_200} strokeWidth="3" />
            <path ref={arcRef} d={arcPath(RING, 0, 360)} fill="none" stroke={JADE} strokeWidth="3.5" strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset="1" />
          </g>

          {/* The caught plane's contrail: a soft glow in its rarity colour with a crisp line inside */}
          <g pointerEvents="none">
            <path ref={contrailRef} data-anim="contrail" d="M0 0" fill="none" stroke={tierColor} strokeOpacity="0.3" strokeWidth={5 + size * 6} strokeLinecap="round" opacity="0" />
            <path data-anim="contrail" d="M0 0" fill="none" stroke={TIER_INK[plane.tier]} strokeWidth={1.3 + size * 1.2} strokeLinecap="round" opacity="0" />
          </g>

          <g ref={targetRef} transform={`translate(${target.x.toFixed(2)} ${target.y.toFixed(2)})`}>
            <rect ref={lockRingRef} x="-7" y="-7" width="14" height="14" rx="2" fill="none" stroke={JADE} strokeWidth="1.4" opacity="0" />
            <g ref={planeRef} data-anim="target">
              <path
                d={planePath(plane.typeCode)}
                transform={`rotate(${plane.trackDeg ?? 0}) translate(-6 -6) scale(0.5)`}
                fill={tierColor}
                style={{ filter: `drop-shadow(0 0 3px ${tierColor})` }}
              />
            </g>
            <g ref={bracketsRef} opacity="0" stroke={JADE} strokeWidth="1.6" fill="none" strokeLinecap="round">
              <path d="M-13 -7 V-13 H-7" />
              <path d="M7 -13 H13 V-7" />
              <path d="M13 7 V13 H7" />
              <path d="M-7 13 H-13 V7" />
            </g>
          </g>

          <text ref={xpFloatRef} y="8" textAnchor="middle" fill={INK} fontSize={xpFont} fontWeight="700" fontFamily="Barlow Semi Condensed" opacity="0" pointerEvents="none">
            +XP
          </text>

          {/* The bonus stamps, stacked up from a clear gap above the XP's digits, however big the XP is
              drawn (the user: "the spacing is off" on an A380). */}
          {bonuses.map((b, i) => (
            <g key={b.id} data-anim="bonus" data-bonus={b.id} opacity="0" pointerEvents="none" transform={`translate(0 ${(8 - xpFont * 0.74 - 15 - i * 20).toFixed(1)})`}>
              <rect x={-stampWidth(b.text) / 2} y="-8" width={stampWidth(b.text)} height="16" rx="3" fill={b.color} />
              <text y="4" textAnchor="middle" fill="#FFFFFF" fontSize="10" fontWeight="700" fontFamily="Barlow Semi Condensed" letterSpacing="0.8">
                {b.text}
              </text>
            </g>
          ))}

          <g ref={caughtStampRef} opacity="0" pointerEvents="none" transform="translate(0 56)">
            <rect x="-38" y="-13" width="76" height="26" rx="5" fill={plane.tier === 'legendary' ? '#FFF4D6' : '#FFFFFF'} stroke={ORNATE[plane.tier].corners ? TIER_INK[plane.tier] : INK} strokeWidth="2" />
            <text y="5" textAnchor="middle" fill={ORNATE[plane.tier].corners ? TIER_INK[plane.tier] : INK} fontSize="14" fontWeight="700" fontFamily="Barlow Semi Condensed" letterSpacing="0.5">
              Caught!
            </text>
          </g>

          <g ref={stampRef} opacity="0" pointerEvents="none">
            <rect x="-46" y="-13" width="92" height="26" rx="5" fill="#FFFFFF" stroke={DANGER} strokeWidth="2" />
            <text y="5" textAnchor="middle" fill={DANGER} fontSize="13" fontWeight="700" fontFamily="Barlow Semi Condensed">
              Lost contact
            </text>
          </g>

        </svg>
        </HapticArea>
        </div>

        {phase === 'reeling' || phase === 'won' ? (
          // Reeling in, then caught: one space under the scope, already the height Done needs, so the
          // dialog keeps still while the card flies and Done just fades into it once the card has turned
          // over (the user, 2026-12-13: the dialog grew with white space, and a scrollbar flashed).
          <div className="min-h-[80px] px-5 pb-5 pt-3">
            <span className="sr-only" aria-live="polite">{message}</span>
            {phase === 'won' && sync !== 'pending' && sync !== 'counted' && <p className="mb-3 text-sm" style={{ color: DANGER }}>{sync}</p>}
            {/* The bonuses are stamps in the scope now, so this space never grows; screen readers get them in words. */}
            {phase === 'won' && (
              <span className="sr-only">
                {perfect && `Perfect, ×${CLEAN_BONUS} XP. `}
                {perkNews.streak && `${perkNews.streak.n} perfect in a row in this game: +${Math.round(perkNews.streak.pct * 100)}%, +${perkNews.streak.xp} XP (already in this catch's XP). `}
                {reward.airportPct > 0 && `My Airport boost, +${reward.airportPct}% (already in this catch's XP). `}
                {challengeBonus && `Today's challenge done: ${challengeBonus.text}, +${challengeBonus.xp} XP. `}
                {perkNews.shrug && `You shrugged off ${perkNews.shrug.by}'s wobble, +${perkNews.shrug.xp} XP. `}
                {perkNews.callout && `You matched ${perkNews.callout.by}'s call-out, +${perkNews.callout.xp} XP. `}
                {perkNews.sniped && `${perkNews.sniped.by}, holding the Catches record, had sniped this catch and took ${perkNews.sniped.xp} XP of it. `}
                {perkNews.tip && `${perkNews.tip.to}, holding Top XP, got a +${perkNews.tip.xp} XP tip (you lose nothing).`}
              </span>
            )}
            {phase === 'won' && (
              <div className={`transition-[opacity,visibility] duration-300 ${revealed ? 'visible opacity-100' : 'invisible opacity-0'}`}>
                <Button variant="dark" size="lg" onClick={onClose} block>
                  Done
                </Button>
              </div>
            )}
          </div>
        ) : phase === 'lost' || phase === 'failed' ? (
          // The scope's stamp says "Lost contact"; this is just when you can retry, and the way out.
          <div className="px-5 pb-5 pt-3">
            <p className="text-sm text-ink-muted" aria-live="polite">
              {phase === 'lost' ? 'You can try again once it leaves your zones and comes back.' : message}
            </p>
            {phase === 'lost' && wobbleBy && (
              <p className="mt-1.5 text-sm" style={{ color: DANGER }}>
                You lost {wobbleBy}&rsquo;s wobble: &minus;{PERKS.wobbleLoss} XP to you, +{PERKS.wobbleLoss} to them.
              </p>
            )}
            <Button variant="dark" size="lg" onClick={onClose} block className="mt-3">
              Done
            </Button>
          </div>
        ) : (
          <div className="px-5 pb-5 pt-3">
            <div className="flex items-center justify-between text-sm text-ink-muted">
              {kind === 'radar' ? (
                <Tally label="Locks" count={rules.locks} filled={locks} color={JADE} />
              ) : (
                <span className="tabular font-display text-base font-semibold text-ink">{reward.xp} XP</span>
              )}
              <Tally label="Misses" count={missLimit} filled={misses} color={DANGER} />
            </div>
            {/* The perfect bonus you're still on for, struck through after a miss. */}
            <p className={`mt-1 text-right font-mono text-[11px] uppercase tracking-[0.06em] ${misses === 0 ? 'text-jade' : 'text-ink-faint line-through'}`}>
              No misses: ×{CLEAN_BONUS} XP
            </p>
            <p className="mt-2 min-h-[1.5rem] text-ink" aria-live="polite">
              {message}
            </p>
            {kind === 'radar' && (
              // Locks the moment your finger or mouse goes down, like the scope. It used to lock on
              // click, which fires as you let go: 80–150 ms late on a window that's 75–150 ms wide, so
              // taps that looked right came out "Late" (the user, 2026-12-14: "the radar lock doesnt
              // work"). Space and Enter go through the window's key handler; a click with no pointer
              // (a screen reader) still locks.
              <Button
                size="lg"
                icon={Crosshair}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.preventDefault();
                  onTap();
                }}
                onClick={(e) => {
                  if (e.detail === 0 && performance.now() - keyTapAt.current > 400) onTap();
                }}
                disabled={phase !== 'playing'}
                block
                className="mt-3 touch-manipulation select-none"
              >
                Lock on
                {/* Only where there's a keyboard to press it on */}
                <kbd className="ml-1 hidden rounded-md bg-ink/10 px-1.5 py-0.5 font-sans text-xs font-medium [@media(hover:hover)_and_(pointer:fine)]:inline">Space</kbd>
              </Button>
            )}
          </div>
        )}
      </div>
      <FlourishCard plane={plane} xp={earnedXp} />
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
