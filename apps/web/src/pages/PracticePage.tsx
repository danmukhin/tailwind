import { RARITY_TIERS, type RarityTier } from '@tw/shared';
import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { Button, Segmented } from '../components/Button.tsx';
import { GAME_INFO, gameSummary, type GameKind } from '../games/index.ts';
import { SquawkGame } from '../games/SquawkGame.tsx';
import { TuneGame } from '../games/TuneGame.tsx';
import { WaypointsGame } from '../games/WaypointsGame.tsx';
import { TIER_LABEL } from '../lib/format.ts';
import { MAX_MISSES } from '../lib/radarLock.ts';

const PRACTICE: Exclude<GameKind, 'radar'>[] = ['tune', 'waypoints', 'squawk'];

/**
 * Try the catch games without catching anything: pick a game and a rarity and play. Same rules as
 * a real catch (three misses and it's over), but nothing is saved and no XP changes.
 */
export function PracticePage() {
  const [kind, setKind] = useState<Exclude<GameKind, 'radar'>>('tune');
  const [tier, setTier] = useState<RarityTier>('common');
  const [run, setRun] = useState(0);
  const [misses, setMisses] = useState(0);
  const [result, setResult] = useState<'won' | 'lost' | null>(null);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [took, setTook] = useState(0);

  const restart = () => {
    setRun((r) => r + 1);
    setMisses(0);
    setResult(null);
    setStartedAt(Date.now());
  };
  const choose = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    restart();
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-4 pb-24 pt-8 lg:px-8">
        <h1 className="text-5xl leading-none">Practice</h1>
        <p className="mt-3 max-w-xl text-ink-muted">
          The catch games, without catching anything. Each plane you catch uses one of these (or the radar lock), picked by the
          plane. Three misses and it gets away. Nothing here is saved.
        </p>

        <div className="mt-8 grid gap-4">
          <Segmented label="Game" value={kind} onChange={choose(setKind)} options={PRACTICE.map((k) => ({ value: k, label: GAME_INFO[k].name }))} />
          <Segmented label="Rarity" size="sm" value={tier} onChange={choose(setTier)} options={RARITY_TIERS.map((t) => ({ value: t, label: TIER_LABEL[t] }))} />
        </div>

        <div className="mt-6 grid gap-8 md:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
          <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-white">
            {result ? (
              <div className="flex size-full flex-col items-center justify-center gap-2 p-6 text-center">
                <p className="font-display text-4xl font-semibold">{result === 'won' ? 'Locked on' : 'It got away'}</p>
                <p className="text-ink-muted">
                  {result === 'won'
                    ? `${misses === 0 ? 'Clean, no misses' : `${misses} ${misses === 1 ? 'miss' : 'misses'}`}, ${(took / 1000).toFixed(1)} s.`
                    : `${MAX_MISSES} misses.`}
                </p>
                <Button icon={RotateCcw} onClick={restart} className="mt-3">
                  Play again
                </Button>
              </div>
            ) : (
              <>
                {kind === 'tune' && <TuneGame key={run} tier={tier} onMiss={miss} onWin={won} />}
                {kind === 'waypoints' && <WaypointsGame key={run} tier={tier} onMiss={miss} onWin={won} />}
                {kind === 'squawk' && <SquawkGame key={run} tier={tier} onMiss={miss} onWin={won} />}
              </>
            )}
          </div>

          <div>
            <h2 className="text-2xl">{GAME_INFO[kind].name}</h2>
            <p className="mt-1">{GAME_INFO[kind].how}</p>
            <p className="mt-2 text-ink-muted">
              {TIER_LABEL[tier]}: {gameSummary(kind, tier)}
            </p>
            <p className="mt-4 flex items-center gap-2 text-sm text-ink-muted">
              Misses
              <span className="flex gap-1">
                {Array.from({ length: MAX_MISSES }, (_, i) => (
                  <span key={i} className={`size-3 rounded-sm border border-[#E5484D] ${i < misses ? 'bg-[#E5484D]' : ''}`} />
                ))}
              </span>
            </p>
            {!result && (
              <Button variant="ghost" size="sm" icon={RotateCcw} onClick={restart} className="-ml-2 mt-3">
                Start over
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  function miss() {
    const n = misses + 1;
    setMisses(n);
    if (n >= MAX_MISSES) setResult('lost');
  }
  function won() {
    setTook(Date.now() - startedAt);
    setResult('won');
  }
}
