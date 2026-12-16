import { useQueryClient } from '@tanstack/react-query';
import type { ChallengeState } from '@tw/shared';
import { Check, Shuffle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useChallenge } from '../lib/api.ts';
import { rerollChallenge } from '../lib/pilot.ts';
import { Button } from './Button.tsx';

/** "6 h 42 m" until the challenge resets. */
function timeLeft(endsAt: string, now: number) {
  const mins = Math.max(0, Math.round((Date.parse(endsAt) - now) / 60_000));
  return mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} m` : `${mins} m`;
}

/**
 * Today's challenges, as the top of your profile menu (moved there 2026-12-13, the user: "put it in
 * the menu under your profile"). Each pilot gets one daily challenge, picked from their pilot id and
 * the date; from level 29 a second one (levels.ts). Each shows the goal, a segmented progress bar and
 * the reward. From level 18 a Reroll button swaps one that isn't done yet, once a day.
 */
export function TodayChallenge() {
  const { data } = useChallenge();
  const queryClient = useQueryClient();
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  // New challenges at local midnight; the time left ticks while it's on screen.
  useEffect(() => {
    if (!data) return;
    const t = setTimeout(() => void queryClient.invalidateQueries({ queryKey: ['challenge'] }), Math.max(1000, Date.parse(data.endsAt) - Date.now() + 2000));
    return () => clearTimeout(t);
  }, [data, queryClient]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  if (!data?.challenges?.length) return null;
  const allDone = data.challenges.every((c) => c.done);

  const reroll = async (slot: number) => {
    setBusy(true);
    setNote(null);
    const r = await rerollChallenge(slot);
    setBusy(false);
    if (r.error) setNote(r.error);
    else if (r.paidXp) setNote(`Today's catches already finish it: +${r.paidXp} XP.`);
    void queryClient.invalidateQueries({ queryKey: ['challenge'] });
    if (r.paidXp) void queryClient.invalidateQueries({ queryKey: ['profile'] });
  };

  return (
    <section aria-label="Today's challenges" className="border-b border-cloud-200 px-4 pb-3.5 pt-3">
      <p className="flex justify-between font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">
        <span>{data.challenges.length > 1 ? 'Today, two challenges' : 'Today'}</span>
        <span className="tabular">{allDone ? `Next in ${timeLeft(data.endsAt, now)}` : `Ends in ${timeLeft(data.endsAt, now)}`}</span>
      </p>
      {data.challenges.map((c) => (
        <Challenge key={c.slot} c={c} canReroll={data.canReroll && !c.done} busy={busy} onReroll={() => void reroll(c.slot)} />
      ))}
      {note && (
        <p role="status" className="mt-2 text-sm text-ink-muted">
          {note}
        </p>
      )}
    </section>
  );
}

function Challenge({ c, canReroll, busy, onReroll }: { c: ChallengeState; canReroll: boolean; busy: boolean; onReroll: () => void }) {
  return (
    <div className="mt-1 border-cloud-200 [&+&]:mt-3 [&+&]:border-t [&+&]:pt-3">
      <div className="flex items-start justify-between gap-3">
        <p className="font-display text-lg font-semibold leading-tight text-ink">{c.text}</p>
        <span className="shrink-0 pt-0.5 font-mono text-[11px] uppercase tracking-[0.05em] text-jade">+{c.reward} XP</span>
      </div>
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
      {canReroll && (
        <Button variant="secondary" size="sm" icon={Shuffle} onClick={onReroll} disabled={busy} className="mt-2.5" aria-label={`Reroll: swap "${c.text}" for another challenge, once a day`}>
          Reroll
        </Button>
      )}
    </div>
  );
}
