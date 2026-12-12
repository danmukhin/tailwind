import { useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useChallenge } from '../lib/api.ts';
import { MENU_ITEM, MenuItemLabel, useHeaderMenu } from './menu.tsx';
import { PASS_BOTTOM, PASS_FOOT, PASS_TOP, PassField, Perforation } from './Pass.tsx';

const SIGN = 'font-mono text-[13px] uppercase tracking-[0.05em]';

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
 * The header's Today item: each pilot's daily challenge (one per day, picked from their pilot id and
 * the date, so it's different for everyone). It shows progress in the header; tapping it opens a
 * boarding pass with the goal, the reward and how long is left.
 */
export function TodayMenu() {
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
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Today's challenge: ${c.text}, ${c.done ? 'done' : `${c.have} of ${c.need}`}`}
        className={`flex h-10 items-center gap-1.5 rounded-[3px] px-1.5 ${SIGN} transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink ${
          open ? 'text-ink' : 'text-ink-muted hover:text-ink'
        }`}
      >
        Today
        {c.done ? (
          <Check className="size-4 text-jade" strokeWidth={2.5} aria-hidden />
        ) : (
          <span className="tabular text-ink">
            {c.have}/{c.need}
          </span>
        )}
      </button>

      {open && (
        <div {...menuProps} aria-label="Today's challenge" className="fixed inset-x-3 top-14 z-40 sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-[320px]">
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
            {!c.done && (
              <div className="border-t border-cloud-100">
                <Link to="/" role="menuitem" onClick={() => setOpen(false)} className={MENU_ITEM}>
                  <MenuItemLabel>Find a plane</MenuItemLabel>
                </Link>
              </div>
            )}
            <p className={PASS_FOOT}>{c.done ? `Next challenge in ${timeLeft(c.endsAt, now)}` : `Ends in ${timeLeft(c.endsAt, now)}`}</p>
          </div>
        </div>
      )}
    </div>
  );
}
