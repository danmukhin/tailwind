import { RANKS, reachForLevel, unlocksAt, zonesForLevel } from '@tw/shared';
import { useState } from 'react';
import { usePilot } from '../lib/catches.ts';
import { usePilotName } from '../lib/pilot.ts';
import { nextUnlock } from './LevelLadder.tsx';
import { CARD_NAVY } from './PlaneCard.tsx';
import { ShoulderBoard } from './ShoulderBoard.tsx';
import { bigSize } from './SmallCard.tsx';

/**
 * You, as a trading card (decided 2026-12-10): the Hangar's pilot card, kept apart from the plane
 * carousel. Front, in the planes' "big numbers" style on navy: your level on top, your shoulder board
 * where a plane's photo would be with a bar to the next rank, your name, rank and XP, then your
 * zones, reach and what the next rank unlocks. Click or tap it (or Enter) to turn it over: your rank
 * and the next six, the XP each takes and what it unlocks (30 ranks don't fit on a card).
 */
export function PilotCard() {
  const { xp, level, rank, next, progress, xpToNext } = usePilot();
  const name = usePilotName();
  const unlock = nextUnlock(xp);
  const [flipped, setFlipped] = useState(false);
  const top = `LV ${level}`;
  const xpText = xp.toLocaleString();

  return (
    <button
      type="button"
      onClick={() => setFlipped((f) => !f)}
      aria-pressed={flipped}
      aria-label={`Your pilot card: ${rank.title}, level ${level}, ${xpText} XP. ${flipped ? 'Turn back over' : 'Turn over for every rank'}`}
      className="group block w-full rounded-[15px] text-left [perspective:1100px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-jade-dark focus-visible:ring-offset-2 focus-visible:ring-offset-cloud"
    >
      <div className={`theme-light card-flip relative aspect-[5/7] ${flipped ? 'is-flipped' : ''}`}>
        {/* Front */}
        <div className="card-face flex flex-col overflow-hidden rounded-[15px] text-white shadow-float [container-type:inline-size]" style={{ background: CARD_NAVY }} aria-hidden={flipped}>
          <p aria-hidden className="whitespace-nowrap px-3.5 pt-3.5 font-display font-bold leading-[0.8] tracking-[-0.02em]" style={{ fontSize: bigSize(top, 86, 30) }}>
            {top}
          </p>
          <div className="mt-[2.5cqw] flex aspect-[3/2] w-full shrink-0 flex-col items-center justify-center gap-[4cqw] bg-cloud-100">
            <ShoulderBoard level={level} width={46} />
            <span className="block h-[3px] w-[62%] bg-ink/15">
              <span className="block h-full bg-jade" style={{ width: `${Math.round(progress * 100)}%` }} />
            </span>
            <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-muted">
              {next ? `${xpToNext.toLocaleString()} XP to ${next.title}` : 'Top rank'}
            </span>
          </div>
          <div className="flex items-end gap-3 px-4 pt-[2.5cqw]">
            <div className="min-w-0 flex-1 pb-[2px]">
              <p className="truncate font-mono text-[10px] uppercase tracking-[0.08em]">{name}</p>
              <p className="mt-1 truncate font-display text-[17px] font-semibold leading-tight text-white/90">{rank.title}</p>
            </div>
            <p aria-hidden className="shrink-0 whitespace-nowrap font-display font-bold leading-[0.8] tracking-[-0.01em]" style={{ fontSize: bigSize(xpText, 50, 16) }}>
              {xpText}
              <span className="ml-0.5 font-mono text-[10px] font-normal tracking-normal">XP</span>
            </p>
          </div>
          <dl className="mt-auto flex items-end justify-between gap-2 px-4 pb-3.5 pt-2.5">
            <Fig label="Zones" value={String(zonesForLevel(level))} />
            <Fig label="Reach" value={String(reachForLevel(level))} unit="km" />
            <Fig label="Next unlock" value={unlock ? (unlock.moreZones ? `${unlock.zones} zones` : String(unlock.reachKm)) : '—'} unit={unlock && !unlock.moreZones ? 'km' : undefined} />
          </dl>
        </div>

        {/* Back: the whole ladder */}
        <div className="card-face card-back flex flex-col overflow-hidden rounded-[15px] bg-[#1D2A50] px-3.5 pb-3 pt-3.5 text-white shadow-float" aria-hidden={!flipped}>
          {/* 30 ranks don't fit on a card: yours and the next six, each with what it unlocks */}
          <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-white/80">
            Next ranks <span className="text-white/50">· {level} of {RANKS.length}</span>
          </p>
          <ol className="mt-2 font-mono text-[9.5px] uppercase leading-none tracking-[0.03em]">
            {RANKS.slice(Math.max(0, Math.min(level - 1, RANKS.length - 7)), Math.max(0, Math.min(level - 1, RANKS.length - 7)) + 7).map((r) => {
              const l = RANKS.indexOf(r) + 1;
              const tags = unlocksAt(l).map((u) => u.tag);
              return (
                <li key={r.title} className={`border-t border-white/20 py-[5px] ${l > level ? 'text-white/55' : 'text-white'}`}>
                  <span className="flex justify-between gap-2">
                    <span className="min-w-0 truncate">
                      {l === level && '▸ '}
                      {r.title}
                    </span>
                    <span className="shrink-0">{r.minXp.toLocaleString()} XP</span>
                  </span>
                  {l > level && tags.length > 0 && <span className="mt-[3px] block truncate text-[8.5px] text-jade-soft">{tags.join(' · ')}</span>}
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </button>
  );
}

function Fig({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="min-w-0">
      <dt className="whitespace-nowrap font-mono text-[9px] uppercase leading-none tracking-[0.07em] text-white/80">{label}</dt>
      <dd className="mt-1.5 whitespace-nowrap font-mono text-[15px] leading-none">
        {value}
        {unit && <span className="ml-0.5 text-[10px] uppercase text-white/70">{unit}</span>}
      </dd>
    </div>
  );
}
