import { useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useChallenge } from '../lib/api.ts';
import { useHeaderMenu } from './menu.tsx';
import { PASS_BOTTOM, PASS_FOOT, PASS_TOP, PassField, Perforation } from './Pass.tsx';

/** "12 Dec" from "2026-12-12". */
function dayLabel(day: string) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
}

/** "6 h 42 m" until the challenge resets. */
function timeLeft(endsAt: string, now: number) {
  const mins = Math.max(0, Math.round((Date.parse(endsAt) - now) / 60_000));
  return mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} m` : `${mins} m`;
}

/**
 * Today's challenge, as one line under the Radar page's heading: each pilot's daily challenge (one per
 * day, picked from their pilot id and the date, so it's different for everyone). It was a header item
 * until the header was simplified (2026-12-13). Tapping the line opens a boarding pass with the goal,
 * the reward and how long is left.
 */
export function TodayChallenge({ className = '' }: { className?: string }) {
  const { open, setOpen, rootRef, buttonRef, menuProps } = useHeaderMenu();
  const { data: c } = useChallenge();
  const queryClient = useQueryClient();
  const [now, setNow] = useState(() => Date.now());

  // A new challenge at local midnight; the time left ticks while the pass is open.
  useEffect(() => {
    if (!c) return;
    const t = setTimeout(() => void queryClient.invalidateQueries({ queryKey: ['challenge'] }), Math.max(1000, Date.parse(c.endsAt) - Date.now() + 2000));
    return () => clearTimeout(t);
  }, [c, queryClient]);
  useEffect(() => {
    if (!open) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [open]);

  if (!c) return null;

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Today's challenge: ${c.text}, ${c.done ? 'done' : `${c.have} of ${c.need}`}`}
        className={`group -mx-1 block min-h-11 max-w-full rounded-[3px] px-1 py-2 text-left leading-snug focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink sm:min-h-0 sm:py-1 ${open ? 'text-jade-dark' : 'text-ink'}`}
      >
        {/* Reads as one sentence that wraps: the goal in plain type, the numbers in the board font */}
        <span className="mr-2 font-mono text-[12px] uppercase tracking-[0.05em] text-ink-faint">Today</span>
        <span className="text-[15px] transition-colors group-hover:text-jade-dark">{c.text}</span>
        <span className="ml-2 whitespace-nowrap font-mono text-[12px] uppercase tracking-[0.05em]">
          {c.done ? (
            <Check className="inline size-4 align-[-3px] text-jade" strokeWidth={2.5} aria-hidden />
          ) : (
            <span className="tabular text-ink-muted">
              {c.have}/{c.need}
            </span>
          )}
          <span className="ml-2 text-jade">+{c.reward} XP</span>
        </span>
      </button>

      {open && (
        <div {...menuProps} aria-label="Today's challenge" className="absolute left-0 top-full z-30 mt-1 w-[min(320px,calc(100vw-2rem))]">
          <dl className={PASS_TOP}>
            <PassField label="Challenge">{dayLabel(c.day)}</PassField>
            <PassField label="Reward">+{c.reward} XP</PassField>
          </dl>
          <Perforation />
          <div className={PASS_BOTTOM}>
            <div className="px-4 pb-3 pt-3">
              <p className="font-display text-xl font-semibold leading-tight text-ink">{c.text}</p>
              <div className="mt-3 flex items-center gap-3">
                {/* One segment per step, filled as you go */}
                <span className="flex flex-1 gap-[3px]" aria-hidden>
                  {Array.from({ length: c.need }, (_, k) => (
                    <span key={k} className={`h-1.5 flex-1 rounded-[1px] ${k < c.have ? 'bg-jade' : 'bg-cloud-200'}`} />
                  ))}
                </span>
                <span className="tabular font-mono text-[13px] text-ink">
                  {c.have}/{c.need}
                </span>
              </div>
              <p className="mt-2 text-sm leading-snug text-ink-muted">
                {c.done
                  ? `Done. +${c.reward} XP added to your total.`
                  : 'Counts every catch you make today. The bonus lands the moment you finish.'}
              </p>
            </div>
            <p className={PASS_FOOT}>{c.done ? `Next challenge in ${timeLeft(c.endsAt, now)}` : `Ends in ${timeLeft(c.endsAt, now)}`}</p>
          </div>
        </div>
      )}
    </div>
  );
}
