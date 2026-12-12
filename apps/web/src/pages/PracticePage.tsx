import { RARITY_TIERS, type RarityTier } from '@tw/shared';
import { RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Segmented } from '../components/Button.tsx';
import { GAME_COMPONENTS } from '../games/all.ts';
import { GAME_INFO, GAME_KINDS, gameSummary, type GameKind } from '../games/index.ts';
import { TIER_LABEL } from '../lib/format.ts';
import { primeAudio } from '../lib/catchSound.ts';
import { markGameSeen } from '../lib/gamesSeen.ts';
import { MAX_MISSES } from '../lib/radarLock.ts';

/**
 * Try the catch games without catching anything: pick a game and a rarity and play. Same rules as
 * a real catch (three misses and it's over), but nothing is saved and no XP changes.
 */
export function PracticePage() {
  const [kind, setKind] = useState<GameKind>('radar');
  const [tier, setTier] = useState<RarityTier>('common');
  const [run, setRun] = useState(0);
  const [misses, setMisses] = useState(0);
  const [result, setResult] = useState<'won' | 'lost' | null>(null);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [took, setTook] = useState(0);
  const Game = GAME_COMPONENTS[kind];
  // Practice shows the full directions, so the catch dialog can skip to the short cue for this game.
  useEffect(() => markGameSeen(kind), [kind]);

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
      <div className="page">
        <h1 className="text-5xl leading-none">Practice</h1>
        <p className="mt-3 max-w-xl text-ink-muted">
          The catch games, without catching anything. Each plane you catch uses one of these, picked by the
          plane. Three misses and it gets away. Nothing here is saved.
        </p>

        <div className="mt-10 grid gap-10 lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-14">
          {/* The games as a numbered list down the side; on a phone it sits under the game. */}
          <nav aria-label="Games" className="order-last lg:order-none">
            <p className="font-mono text-[11px] uppercase tracking-[0.07em] text-ink-muted">{GAME_KINDS.length} games</p>
            <div role="radiogroup" aria-label="Game" className="mt-2 border-t border-ink">
              {GAME_KINDS.map((k, i) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={k === kind}
                  onClick={() => choose(setKind)(k)}
                  className={`flex h-10 w-full select-none items-center gap-3 border-b border-cloud-200 px-3 text-left transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-jade ${
                    k === kind ? 'bg-ink text-white' : 'text-ink hover:bg-white'
                  }`}
                >
                  <span className={`tabular w-5 font-mono text-[11px] ${k === kind ? 'text-white/60' : 'text-ink-faint'}`}>{String(i + 1).padStart(2, '0')}</span>
                  <span className="truncate font-medium">{GAME_INFO[k].name}</span>
                </button>
              ))}
            </div>
          </nav>

          <section aria-label={GAME_INFO[kind].name} className="min-w-0">
            <h2 className="text-4xl leading-none">{GAME_INFO[kind].name}</h2>
            <p className="mt-2 max-w-lg">{GAME_INFO[kind].how}</p>

            <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
              <Segmented label="Rarity" size="sm" value={tier} onChange={choose(setTier)} options={RARITY_TIERS.map((t) => ({ value: t, label: TIER_LABEL[t] }))} />
              <span className="flex items-center gap-2 text-sm text-ink-muted">
                Misses
                <span className="flex gap-1">
                  {Array.from({ length: MAX_MISSES }, (_, i) => (
                    <span key={i} className={`size-3 rounded-sm border border-[#E5484D] ${i < misses ? 'bg-[#E5484D]' : ''}`} />
                  ))}
                </span>
              </span>
              {!result && (
                <Button variant="ghost" size="sm" icon={RotateCcw} onClick={restart} className="-ml-2">
                  Start over
                </Button>
              )}
            </div>
            <p className="mt-2 text-sm text-ink-muted">
              {TIER_LABEL[tier]}: {gameSummary(kind, tier)}
            </p>

            {/* Taps here wake the audio so the game sounds can play. */}
            <div onPointerDownCapture={primeAudio} onKeyDownCapture={primeAudio} className="relative mt-5 aspect-square w-full max-w-[440px] overflow-hidden rounded-xl bg-white">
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
                <Game key={run} tier={tier} onMiss={miss} onWin={won} />
              )}
            </div>
          </section>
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
