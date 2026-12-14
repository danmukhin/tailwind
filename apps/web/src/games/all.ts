import { createElement, useCallback, useEffect, useRef, type ComponentType } from 'react';
import { HapticArea } from '../components/HapticArea.tsx';
import { gameSfx, stopAllLoops } from '../lib/gameSound.ts';
import { CrosswindGame } from './CrosswindGame.tsx';
import { GlideGame } from './GlideGame.tsx';
import type { GameKind, MiniGameProps } from './index.ts';
import { FlareGame } from './FlareGame.tsx';
import { TaxiGame } from './TaxiGame.tsx';
import { BirdsGame } from './BirdsGame.tsx';
import { DeiceGame } from './DeiceGame.tsx';
import { BagsGame } from './BagsGame.tsx';
import { BridgeGame } from './BridgeGame.tsx';
import { RadarGame } from './RadarGame.tsx';
import { DodgeGame } from './DodgeGame.tsx';
import { TuneGame } from './TuneGame.tsx';
import { WaypointsGame } from './WaypointsGame.tsx';
import { TsaGame } from './TsaGame.tsx';
import { ClaimGame } from './ClaimGame.tsx';
import { BinsGame } from './BinsGame.tsx';
import { GateDashGame } from './GateDashGame.tsx';
import { StackGame } from './StackGame.tsx';
import { StampGame } from './StampGame.tsx';
import { LoopGame } from './LoopGame.tsx';
import { CateringGame } from './CateringGame.tsx';

/**
 * Every minigame's component. Kept apart from index.ts so the game files can import their types
 * from index.ts without a loop. (In a real catch, radar lock is drawn on the catch scope itself,
 * RadarLock.tsx; RadarGame is the stand-alone version Practice plays.)
 */
const GAMES: Record<GameKind, ComponentType<MiniGameProps>> = {
  radar: RadarGame,
  tune: TuneGame,
  waypoints: WaypointsGame,
  glide: GlideGame,
  crosswind: CrosswindGame,
  flare: FlareGame,
  taxi: TaxiGame,
  birds: BirdsGame,
  deice: DeiceGame,
  bags: BagsGame,
  bridge: BridgeGame,
  dodge: DodgeGame,
  tsa: TsaGame,
  claim: ClaimGame,
  bins: BinsGame,
  dash: GateDashGame,
  stack: StackGame,
  stamp: StampGame,
  loop: LoopGame,
  catering: CateringGame,
};

/**
 * Every game plays the same miss and win sounds, so the host's callbacks are wrapped here rather than
 * in each game. The wrapped callbacks keep one identity for the game's whole life, and leaving the game
 * stops any sound loop it left running.
 */
function withSounds(Game: ComponentType<MiniGameProps>): ComponentType<MiniGameProps> {
  function Sounded(props: MiniGameProps) {
    const latest = useRef(props);
    latest.current = props;
    const onMiss = useCallback(() => {
      gameSfx.miss();
      latest.current.onMiss();
    }, []);
    const onWin = useCallback(() => {
      gameSfx.win();
      latest.current.onWin();
    }, []);
    // However the game ends or closes, nothing it started keeps playing.
    useEffect(() => stopAllLoops, []);
    // Taps on the game can vibrate an iPhone.
    return createElement(HapticArea, null, createElement(Game, { ...props, onMiss, onWin }));
  }
  Sounded.displayName = `Sounded(${Game.displayName ?? Game.name})`;
  return Sounded;
}

export const GAME_COMPONENTS = Object.fromEntries(
  Object.entries(GAMES).map(([kind, Game]) => [kind, withSounds(Game)]),
) as Record<GameKind, ComponentType<MiniGameProps>>;
