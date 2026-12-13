import { useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useChallenge } from '../lib/api.ts';

/** "6 h 42 m" until the challenge resets. */
function timeLeft(endsAt: string, now: number) {
  const mins = Math.max(0, Math.round((Date.parse(endsAt) - now) / 60_000));
  return mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} m` : `${mins} m`;
}

/**
 * Today's challenge, as the top of your profile menu (moved there 2026-12-13, the user: "put it in
 * the menu under your profile"; it was a header item, then a line on the Radar page). Each pilot gets
 * one daily challenge, picked from their pilot id and the date, so it's different for everyone: the
 * goal, a segmented progress bar, the reward and how long is left.
 */
export function TodayChallenge() {
  const { data: c } = useChallenge();
  const queryClient = useQueryClient();
  const [now, setNow] = useState(() => Date.now());

  // A new challenge at local midnight; the time left ticks while it's on screen.
  useEffect(() => {
    if (!c) return;
    const t = setTimeout(() => void queryClient.invalidateQueries({ queryKey: ['challenge'] }), Math.max(1000, Date.parse(c.endsAt) - Date.now() + 2000));
    return () => clearTimeout(t);
  }, [c, queryClient]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  if (!c) return null;

  return (
    <section aria-label="Today's challenge" className="border-b border-cloud-200 px-4 pb-3.5 pt-3">
      <p className="flex justify-between font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">
        <span>
          Today <span className="text-jade">+{c.reward} XP</span>
        </span>
        <span className="tabular">{c.done ? `Next in ${timeLeft(c.endsAt, now)}` : `Ends in ${timeLeft(c.endsAt, now)}`}</span>
      </p>
      <p className="mt-1 font-display text-lg font-semibold leading-tight text-ink">{c.text}</p>
      <div className="mt-2.5 flex items-center gap-3">
        {/* One segment per step, filled as you go */}
        <span className="flex flex-1 gap-[3px]" aria-hidden>
          {Array.from({ length: c.need }, (_, k) => (
            <span key={k} className={`h-1.5 flex-1 rounded-[1px] ${k < c.have ? 'bg-jade' : 'bg-cloud-200'}`} />
          ))}
        </span>
        {c.done ? (
          <span className="flex items-center gap-1 font-mono text-[12px] uppercase tracking-[0.05em] text-jade">
            <Check className="size-4" strokeWidth={2.5} aria-hidden />
            Done
          </span>
        ) : (
          <span className="tabular font-mono text-[13px] text-ink">
            {c.have}/{c.need}
          </span>
        )}
      </div>
    </section>
  );
}
