import type { ComponentType } from 'react';
import { CrosswindGame } from './CrosswindGame.tsx';
import { GlideGame } from './GlideGame.tsx';
import type { GameKind, MiniGameProps } from './index.ts';
import { FlareGame } from './FlareGame.tsx';
import { ParkGame } from './ParkGame.tsx';
import { TaxiGame } from './TaxiGame.tsx';
import { BirdsGame } from './BirdsGame.tsx';
import { DeiceGame } from './DeiceGame.tsx';
import { BagsGame } from './BagsGame.tsx';
import { RefuelGame } from './RefuelGame.tsx';
import { BridgeGame } from './BridgeGame.tsx';
import { RadarGame } from './RadarGame.tsx';
import { DodgeGame } from './DodgeGame.tsx';
import { TuneGame } from './TuneGame.tsx';
import { WaypointsGame } from './WaypointsGame.tsx';
import { TsaGame } from './TsaGame.tsx';
import { ClaimGame } from './ClaimGame.tsx';

/**
 * Every minigame's component. Kept apart from index.ts so the game files can import their types
 * from index.ts without a loop. (In a real catch, radar lock is drawn on the catch scope itself,
 * RadarLock.tsx; RadarGame is the stand-alone version Practice plays.)
 */
export const GAME_COMPONENTS: Record<GameKind, ComponentType<MiniGameProps>> = {
  radar: RadarGame,
  tune: TuneGame,
  waypoints: WaypointsGame,
  glide: GlideGame,
  crosswind: CrosswindGame,
  flare: FlareGame,
  park: ParkGame,
  taxi: TaxiGame,
  birds: BirdsGame,
  deice: DeiceGame,
  bags: BagsGame,
  refuel: RefuelGame,
  bridge: BridgeGame,
  dodge: DodgeGame,
  tsa: TsaGame,
  claim: ClaimGame,
};
