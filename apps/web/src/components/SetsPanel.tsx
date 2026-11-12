import { BOOSTS, COLLECTION_SETS, FEATURED_SET_XP } from '@tw/shared';
import { Check } from 'lucide-react';
import { useProgress } from '../lib/goals.tsx';
import { InfoTip } from './InfoTip.tsx';
import { StateTag } from './StateTag.tsx';

/**
 * Collection sets: groups of planes to catch for a reward. Each row shows what's in the set,
 * what you have, what it pays, and whether it's this week's featured set.
 */
export function SetsPanel() {
  const progress = useProgress().data;
  if (!progress) return null;
  const done = progress.sets.filter((s) => s.complete).length;
  const sets = [...COLLECTION_SETS].sort((a, b) => {
    const pa = progress.sets.find((p) => p.id === a.id)!;
    const pb = progress.sets.find((p) => p.id === b.id)!;
    // Featured first, then closest to done, finished ones last.
    const rank = (id: string, p: typeof pa) => (id === progress.events.featuredSetId ? -1 : p.complete ? 2 : 1 - p.have / p.need);
    return rank(a.id, pa) - rank(b.id, pb);
  });

  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="flex items-center gap-1 text-2xl">
          Sets <InfoTip topic="sets" />
        </h2>
        <p className="text-ink-muted">
          <span className="tabular font-semibold text-ink">{done}</span> of {COLLECTION_SETS.length} complete
        </p>
      </div>
      <ol className="mt-3 border-t border-cloud-200">
        {sets.map((set) => {
          const p = progress.sets.find((x) => x.id === set.id)!;
          const featured = set.id === progress.events.featuredSetId;
          return (
            <li key={set.id} className="grid gap-x-8 gap-y-2 border-b border-cloud-200 py-4 md:grid-cols-[15rem_minmax(0,1fr)_11rem]">
              <div>
                <p className="font-display text-lg font-semibold leading-tight">{set.name}</p>
                <p className="text-sm text-ink-muted">{set.description}</p>
                {featured && <p className="mt-1 text-sm font-medium text-ink">This week: its planes are worth ×{FEATURED_SET_XP} XP</p>}
              </div>
              <div>
                {set.by === 'foreign-airline' ? (
                  <p className="text-sm text-ink-muted">{p.members.length ? `Caught so far: ${p.members.map((m) => m.label).join(', ')}` : 'No airlines from outside the US yet.'}</p>
                ) : (
                  <ul className="flex flex-wrap gap-x-4 gap-y-1">
                    {p.members.map((m) => (
                      <li key={m.label} className={`flex items-center gap-1 text-sm ${m.caught ? 'font-medium text-ink' : 'text-ink-faint'}`}>
                        {m.caught ? <Check size={14} strokeWidth={2.75} aria-hidden /> : <span className="size-3.5 rounded-full border border-dashed border-cloud-300" aria-hidden />}
                        {m.label}
                        <span className="sr-only">{m.caught ? ', caught' : ', not caught yet'}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-2 h-1 max-w-xs overflow-hidden rounded-sm bg-cloud-200" aria-hidden>
                  <div className={`h-full ${p.complete ? 'bg-ink' : 'bg-coral'}`} style={{ width: `${Math.min(100, (p.have / p.need) * 100)}%` }} />
                </div>
              </div>
              <div className="md:text-right">
                {p.complete ? (
                  <StateTag state="active">Complete</StateTag>
                ) : (
                  <p className="tabular font-medium">
                    {p.have} of {p.need}
                  </p>
                )}
                <p className="text-sm text-ink-muted">
                  {p.complete ? 'Earned' : 'Reward'}: {set.reward.xp} XP and a {BOOSTS[set.reward.boost].name}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
