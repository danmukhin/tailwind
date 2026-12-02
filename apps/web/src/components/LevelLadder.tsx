import { RANKS, REACH_BY_LEVEL_KM, rankFor, ZONES_BY_LEVEL } from '@tw/shared';
import { listText, unlocksAt } from '../lib/milestones.tsx';
import { ShoulderBoard } from './ShoulderBoard.tsx';
import { StateTag } from './StateTag.tsx';

/** The next level that adds a zone or more reach, and how far away it is. */
export function nextUnlock(xp: number) {
  const { level } = rankFor(xp);
  for (let l = level + 1; l <= RANKS.length; l++) {
    const moreZones = ZONES_BY_LEVEL[l - 1]! > ZONES_BY_LEVEL[level - 1]!;
    const moreReach = REACH_BY_LEVEL_KM[l - 1]! > REACH_BY_LEVEL_KM[level - 1]!;
    if (moreZones || moreReach) {
      return {
        level: l,
        title: RANKS[l - 1]!.title,
        xpNeeded: RANKS[l - 1]!.minXp - xp,
        zones: ZONES_BY_LEVEL[l - 1]!,
        reachKm: REACH_BY_LEVEL_KM[l - 1]!,
        moreZones,
        progress: Math.min(1, (xp - RANKS[level - 1]!.minXp) / (RANKS[l - 1]!.minXp - RANKS[level - 1]!.minXp)),
      };
    }
  }
  return null;
}

/** One line: what you unlock next and how much XP it takes, with a thin progress bar. */
export function NextUnlock({ xp }: { xp: number }) {
  const n = nextUnlock(xp);
  if (!n) return <p className="text-ink-muted">Every zone and the farthest reach are unlocked.</p>;
  return (
    <div>
      <p>
        <span className="tabular font-semibold">{n.xpNeeded.toLocaleString()} XP</span> to level {n.level}, {n.title}:{' '}
        {n.moreZones ? `${n.zones} zones, ` : ''}up to {n.reachKm} km from home.
      </p>
      <div className="mt-1.5 h-1 max-w-sm overflow-hidden rounded-sm bg-cloud-200">
        <div className="h-full bg-jade" style={{ width: `${Math.max(2, Math.round(n.progress * 100))}%` }} />
      </div>
    </div>
  );
}

/**
 * Every level with its shoulder board, what it unlocks, and exactly what it takes to get there. Uses the same XP that
 * decides your zones (server-verified).
 */
export function LevelLadder({ xp }: { xp: number }) {
  const { level } = rankFor(xp);
  return (
    <ol className="border-t border-cloud-200">
      {RANKS.map((r, i) => {
        const l = i + 1;
        const current = l === level;
        const reached = l <= level;
        const adds = unlocksAt(l);
        return (
          <li
            key={r.title}
            data-tour={current ? 'ladder-current' : l === level + 1 ? 'ladder-next' : undefined}
            className={`relative grid gap-x-6 gap-y-1 border-b border-cloud-200 py-3 pl-4 sm:grid-cols-[15rem_minmax(0,1fr)_auto] ${current ? 'bg-white/70' : ''}`}>
            {current && <span className="absolute inset-y-0 left-0 w-[3px] bg-jade" aria-hidden />}
            <div className={`flex items-center gap-3 ${reached ? '' : 'text-ink-faint'}`}>
              <ShoulderBoard level={l} width={22} outline={!reached} />
              <div className="min-w-0">
                <p className="font-display text-lg font-semibold leading-tight">
                  Level {l} <span className="font-normal">{r.title}</span>
                </p>
                <p className="tabular text-sm">{r.minXp.toLocaleString()} XP</p>
              </div>
            </div>
            <p className={`text-sm ${reached ? 'text-ink' : 'text-ink-muted'}`}>
              {l === 1 ? `Start: ${ZONES_BY_LEVEL[0]} detection zone, up to ${REACH_BY_LEVEL_KM[0]} km from home.` : adds.length ? `Unlocks ${listText(adds)}.` : 'A new rank title.'}
              <span className="block text-ink-faint">
                {ZONES_BY_LEVEL[i]} {ZONES_BY_LEVEL[i] === 1 ? 'zone' : 'zones'}, reach {REACH_BY_LEVEL_KM[i]} km
              </span>
            </p>
            <div className="sm:text-right">
              {current ? (
                <StateTag state="active">Your level</StateTag>
              ) : reached ? (
                <StateTag state="active">Unlocked</StateTag>
              ) : (
                <StateTag state="locked">Earn {(r.minXp - xp).toLocaleString()} more XP</StateTag>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
