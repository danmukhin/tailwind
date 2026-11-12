import { BOOSTS, COLLECTION_SETS, FEATURED_SET_XP } from '@tw/shared';
import { Check } from 'lucide-react';
import { useProgress } from '../lib/goals.tsx';

/**
 * Collection sets: small groups of planes to catch for a reward. Each one reads as a line:
 * name and progress, then what's in it (caught ones ticked), then what it pays.
 */
export function SetsPanel() {
  const progress = useProgress().data;
  if (!progress) return <p className="text-ink-muted">Loading your sets…</p>;
  const done = progress.sets.filter((s) => s.complete).length;
  const featured = progress.events.featuredSetId;
  // This week's set first, then closest to done; finished sets last.
  const sets = [...COLLECTION_SETS].sort((a, b) => order(a.id) - order(b.id));
  function order(id: string) {
    const p = progress!.sets.find((x) => x.id === id)!;
    return id === featured ? -1 : p.complete ? 2 : 1 - p.have / p.need;
  }

  return (
    <div>
      <p className="text-ink-muted">
        Catch every plane in a set for bonus XP and a boost.{' '}
        <span className="tabular font-medium text-ink">
          {done} of {COLLECTION_SETS.length}
        </span>{' '}
        done.
      </p>
      <ul className="mt-5 grid gap-x-12 border-t border-cloud-200 md:grid-cols-2">
        {sets.map((set) => {
          const p = progress.sets.find((x) => x.id === set.id)!;
          return (
            <li key={set.id} data-reveal className="border-b border-cloud-200 py-4">
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-display text-lg font-semibold leading-tight">
                  {set.name}
                  {set.id === featured && <span className="ml-2 font-sans text-sm font-medium text-coral-dark">×{FEATURED_SET_XP} XP this week</span>}
                </p>
                {p.complete ? (
                  <span className="inline-flex shrink-0 items-center gap-1 text-sm font-medium">
                    <Check size={15} strokeWidth={2.75} aria-hidden /> Done
                  </span>
                ) : (
                  <span className="tabular shrink-0 text-sm text-ink-muted">
                    {p.have} of {p.need}
                  </span>
                )}
              </div>

              {/* One pip per plane needed */}
              <div className="mt-2 flex gap-1" aria-hidden>
                {Array.from({ length: p.need }, (_, i) => (
                  <span key={i} className={`h-1.5 flex-1 rounded-sm ${i < p.have ? (p.complete ? 'bg-ink' : 'bg-coral') : 'bg-cloud-200'}`} />
                ))}
              </div>

              <p className="mt-2 text-sm leading-relaxed">
                {set.by === 'foreign-airline' ? (
                  <span className="text-ink-muted">{p.members.length ? `Any airline from outside the US. So far: ${p.members.map((m) => m.label).join(', ')}.` : 'Any five airlines from outside the US.'}</span>
                ) : (
                  p.members.map((m, i) => (
                    <span key={m.label} className={m.caught ? 'text-ink' : 'text-ink-faint'}>
                      {m.caught && <Check size={12} strokeWidth={3} className="mr-0.5 inline -translate-y-px" aria-label="caught" />}
                      {m.label}
                      {i < p.members.length - 1 && <span className="text-ink-faint">, </span>}
                    </span>
                  ))
                )}
                {set.need < set.members.length && set.by !== 'foreign-airline' && <span className="text-ink-faint"> (any {set.need})</span>}
              </p>
              <p className="mt-1 text-sm text-ink-muted">
                {p.complete ? 'Earned' : 'Pays'} {set.reward.xp} XP and a {BOOSTS[set.reward.boost].name}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
