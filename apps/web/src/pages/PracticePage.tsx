import { RARITY_TIERS, type RarityTier } from '@tw/shared';
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button, Segmented } from '../components/Button.tsx';
import { GAME_COMPONENTS } from '../games/all.ts';
import { GAME_INFO, GAME_KINDS, gameSummary, type GameKind } from '../games/index.ts';
import { TIER_LABEL } from '../lib/format.ts';
import { primeAudio } from '../lib/catchSound.ts';
import { markGameSeen } from '../lib/gamesSeen.ts';
import { MAX_MISSES } from '../lib/radarLock.ts';
import { armGameKeys } from '../lib/gameKeys.ts';
import { useDarkGame } from '../lib/gameDark.ts';
import { holdSelection, noContextMenu } from '../lib/gameTouch.ts';

/**
 * Try the catch games without catching anything: pick a game and a rarity and play. Same rules as
 * a real catch (three misses and it's over), but nothing is saved and no XP changes.
 */
export function PracticePage() {
  const [kind, setKind] = useState<GameKind>('radar');
  const darkGameRef = useDarkGame();
  const [tier, setTier] = useState<RarityTier>('common');
  const [run, setRun] = useState(0);
  const [misses, setMisses] = useState(0);
  const [result, setResult] = useState<'won' | 'lost' | null>(null);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [took, setTook] = useState(0);
  const Game = GAME_COMPONENTS[kind];
  // Practice shows the full directions, so the catch dialog can skip to the short cue for this game.
  useEffect(() => markGameSeen(kind), [kind]);

  // A Space held when a round ends can't press Start over or the game list (see gameKeys.ts).
  useEffect(() => {
    armGameKeys(result === null);
    return () => armGameKeys(false);
  }, [result]);

  const restart = () => {
    setRun((r) => r + 1);
    setMisses(0);
    setResult(null);
    setStartedAt(Date.now());
  };
  const step = (d: number) => {
    const i = GAME_KINDS.indexOf(kind);
    choose(setKind)(GAME_KINDS[(i + d + GAME_KINDS.length) % GAME_KINDS.length]!);
  };
  const choose = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    restart();
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="page">
        <h1 className="text-4xl leading-none sm:text-5xl">Practice</h1>
        <p className="mt-2 max-w-xl text-sm text-ink-muted sm:mt-3 sm:text-base">
          The catch games, without catching anything. Each plane you catch uses one of these, picked by the
          plane. Three misses and it gets away. Nothing here is saved.
        </p>

        <div className="mt-6 grid gap-10 sm:mt-10 lg:grid-cols-[230px_minmax(0,1fr)] lg:gap-14">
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
                    k === kind ? 'bg-ink text-paper dark:bg-[#5B5F6B] dark:text-white' : 'text-ink hover:bg-paper'
                  }`}
                >
                  <span className={`tabular w-5 font-mono text-[11px] ${k === kind ? 'text-paper/60 dark:text-white/60' : 'text-ink-faint'}`}>{String(i + 1).padStart(2, '0')}</span>
                  <span className="truncate font-medium">{GAME_INFO[k].name}</span>
                </button>
              ))}
            </div>
          </nav>

          {/* Phones (2026-12-13): the game is on screen straight away, under its name, the arrows to
              step through games and the rarity; the directions and misses come after it. */}
          <section aria-label={GAME_INFO[kind].name} className="flex min-w-0 flex-col">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-3xl leading-none sm:text-4xl">{GAME_INFO[kind].name}</h2>
              <div className="flex shrink-0 items-center gap-2 lg:hidden">
                <span className="tabular font-mono text-xs text-ink-muted">
                  {String(GAME_KINDS.indexOf(kind) + 1).padStart(2, '0')}/{GAME_KINDS.length}
                </span>
                <Button variant="secondary" size="md" icon={ChevronLeft} aria-label="Previous game" className="!px-2.5" onClick={() => step(-1)} />
                <Button variant="secondary" size="md" icon={ChevronRight} aria-label="Next game" className="!px-2.5" onClick={() => step(1)} />
              </div>
            </div>
            <p className="order-5 mt-3 max-w-lg sm:order-none sm:mt-2">{GAME_INFO[kind].how}</p>

            <div className="order-1 mt-4 sm:order-none sm:mt-5 sm:flex sm:flex-wrap sm:items-center sm:gap-x-6 sm:gap-y-3">
              <Segmented label="Rarity" size="sm" value={tier} onChange={choose(setTier)} options={RARITY_TIERS.map((t) => ({ value: t, label: TIER_LABEL[t] }))} />
              <span className="hidden items-center gap-2 text-sm text-ink-muted sm:flex">
                Misses
                <span className="flex gap-1">
                  {Array.from({ length: MAX_MISSES }, (_, i) => (
                    <span key={i} className={`size-3 rounded-sm border border-[#E5484D] ${i < misses ? 'bg-[#E5484D]' : ''}`} />
                  ))}
                </span>
              </span>
              {!result && (
                <Button variant="ghost" size="sm" icon={RotateCcw} onClick={restart} className="-ml-2 hidden sm:inline-flex">
                  Start over
                </Button>
              )}
            </div>
            <p className="order-6 mt-2 text-sm text-ink-muted sm:order-none">
              {TIER_LABEL[tier]}: {gameSummary(kind, tier)}
            </p>
            {/* Phones: misses and Start over on one row under the game */}
            <div className="order-3 mt-2 flex items-center justify-between sm:hidden">
              <span className="flex items-center gap-2 text-sm text-ink-muted">
                Misses
                <span className="flex gap-1">
                  {Array.from({ length: MAX_MISSES }, (_, i) => (
                    <span key={i} className={`size-3 rounded-sm border border-[#E5484D] ${i < misses ? 'bg-[#E5484D]' : ''}`} />
                  ))}
                </span>
              </span>
              {!result && (
                <Button variant="ghost" size="sm" icon={RotateCcw} onClick={restart} className="-mr-2">
                  Start over
                </Button>
              )}
            </div>

            {/* Taps here wake the audio so the game sounds can play. */}
            <div
              ref={darkGameRef}
              onPointerDownCapture={(e) => {
                primeAudio();
                if (!result) holdSelection(e);
              }}
              onKeyDownCapture={primeAudio}
              onContextMenu={noContextMenu}
              className={`game-surface relative order-2 mt-3 aspect-square w-full max-w-[440px] overflow-hidden rounded-xl bg-paper sm:order-none sm:mt-5 ${result ? '' : 'touch-none'}`}
            >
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
