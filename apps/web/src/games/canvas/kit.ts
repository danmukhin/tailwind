import type { RarityTier } from '@tw/shared';
import { gameSfx } from '../../lib/gameSound.ts';

/**
 * Shared bits for the canvas minigames (2026-12-14: Overhead bins, Gate dash, Stack the cans, Stamp it,
 * Loop the loop and Catering lift, built from the playable sketches the user picked). Each game draws
 * a 320 x 220 scene; CanvasGame.tsx scales it to the panel and runs it.
 */
export const W = 320;
export const H = 220;

export const C = {
  ink: '#131D38',
  ink2: '#1E2A4A',
  jade: '#0F7A68',
  red: '#E5484D',
  rule: '#DCE3F5',
  cloud: '#F3F6FC',
  muted: '#56617F',
  faint: '#8590AA',
  gold: '#E0A410',
  yellow: '#E8B931',
  sky: '#EAF2FB',
  grass: '#DDEFE3',
} as const;

/**
 * How hard: 0 for common up to 1 for legendary. Set by the host before the game starts (one game
 * plays at a time), read by the games through L().
 */
let level = 0;
let wobble = false;
const LEVEL: Record<RarityTier, number> = { common: 0, uncommon: 0.25, rare: 0.5, epic: 0.75, legendary: 1 };
/**
 * Record perk "Wobble": two rarities harder (0.5), and past legendary at most one step on (1.25; L()
 * carries on from rare to legendary), like the other games (lib/gamePace.ts). Each canvas game adds
 * its own twist where it reads wobbling().
 */
const levelOf = (tier: RarityTier, wobbled?: boolean) => (wobbled ? Math.min(1.25, LEVEL[tier] + 0.5) : LEVEL[tier]);
export const setLevel = (tier: RarityTier, wobbled?: boolean) => {
  level = levelOf(tier, wobbled);
  wobble = !!wobbled;
};
export const lv = () => level;
/** The running game is wobbled: the game's own twist goes on top of the higher level. */
export const wobbling = () => wobble;
/** Work something out at a given rarity (summaries), leaving the running game's level alone. */
export function atTier<T>(tier: RarityTier, fn: () => T, wobbled?: boolean): T {
  const was = level;
  const wasWobble = wobble;
  level = levelOf(tier, wobbled);
  wobble = !!wobbled;
  try {
    return fn();
  } finally {
    level = was;
    wobble = wasWobble;
  }
}
/** A value by rarity: `common`, `rare` and `legendary`, with uncommon and epic in between. */
export const L = (common: number, rare: number, legendary: number) =>
  level <= 0.5 ? common + (rare - common) * level * 2 : rare + (legendary - rare) * (level - 0.5) * 2;
/** The same, rounded (counts). */
export const Li = (common: number, rare: number, legendary: number) => Math.round(L(common, rare, legendary));

export const rnd = (a: number, b: number) => a + Math.random() * (b - a);
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** A side-view airliner, about 80 units long at scale 1, centred, nose to the left. */
const SIDE_PATH = 'M-40 2 C-40 -2 -36 -4 -30 -4 L22 -4 L32 -18 L37 -18 L34 -3 C34 1 31 4 26 4 L-30 5 C-36 5 -40 4 -40 2Z M-8 3 L8 3 L5 9 L-6 9Z';
let sidePath: Path2D | null = null;
export function side(g: CanvasRenderingContext2D, x: number, y: number, s = 1, rot = 0, col: string = C.ink) {
  sidePath ??= new Path2D(SIDE_PATH);
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.scale(s, s);
  g.fillStyle = col;
  g.fill(sidePath);
  g.restore();
}

export function text(g: CanvasRenderingContext2D, t: string, x: number, y: number, size = 9, col: string = C.muted, align: CanvasTextAlign = 'left') {
  g.font = `${size}px "Departure Mono", ui-monospace, monospace`;
  g.fillStyle = col;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  g.fillText(t, x, y);
}

/** Sounds, through the app's game sounds (they follow the Catch sounds switch). */
export const sfx = {
  hit: (step = 0) => gameSfx.hit(step),
  tap: (pitch = 1) => gameSfx.tap(pitch),
  thud: (weight = 0.5) => gameSfx.thud(weight),
  beep: (freq = 880, length = 0.06, level = 0.06) => gameSfx.beep(freq, length, level),
  whoosh: (length = 0.3, level = 0.12) => gameSfx.whoosh(length, level),
};

/** What a game can do while it runs. */
export interface GameApi {
  /** The pointer (or Space) is down. */
  held: boolean;
  /** A mistake, with a few words for the status line. The host counts them. */
  miss(why: string): void;
  /** Lost outright (Gate dash's gate closing): the plane gets away. */
  fail(why: string): void;
  /** Won. */
  win(): void;
  /** A few words on the status line (green, or red when `bad`). */
  note(text: string, bad?: boolean): void;
}

/** A canvas minigame. `S` is its state, made fresh by init() for every play. */
export interface CanvasGameDef<S> {
  init(): S;
  step(s: S, dt: number, api: GameApi): void;
  draw(g: CanvasRenderingContext2D, s: S): void;
  down?(s: S, x: number, y: number, api: GameApi): void;
  move?(s: S, x: number, y: number, api: GameApi): void;
  up?(s: S, x: number, y: number, api: GameApi): void;
  /** The status line when there's no note, like "Stacked 2 / 6". */
  status(s: S): string;
  /** 0 to 1, for the meter under the game. */
  progress(s: S): number;
  /** Where Space presses (for games you tap anywhere). Leave out for games that need a spot. */
  keyAt?: { x: number; y: number };
  /** Number keys 1–9 press here (Overhead bins: one key per bin). */
  numberKeys?: { x: number; y: number }[];
  /** What the game is, for screen readers. */
  label: string;
}
