import type { LocalCatch } from '../lib/catches.ts';
import { ageYears, fmtDate, planePath, TIER_HEX, TIER_LABEL } from '../lib/format.ts';
import { longestStreak, records } from '../lib/stats.ts';

/**
 * Your bests: the two planes worth showing (rarest, oldest) with their photos, then the numbers
 * (best day, streak, favorite airline, biggest single catch, first catch).
 */
export function RecordsPanel({ catches }: { catches: LocalCatch[] }) {
  if (catches.length === 0) return <p className="text-ink-muted">Catch your first plane to start setting records.</p>;
  const r = records(catches);
  const longest = longestStreak(catches);

  return (
    <div>
      <div className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
        {r.rarest && (
          <Featured
            label="Rarest catch"
            c={r.rarest}
            detail={`${TIER_LABEL[r.rarest.tier]}, caught ${fmtDate(r.rarest.caughtAt)}`}
          />
        )}
        {r.oldest && (
          <Featured
            label="Oldest airframe"
            c={r.oldest}
            detail={`Built ${r.oldest.yearBuilt}, ${ageYears(r.oldest.yearBuilt!)} years old`}
          />
        )}
      </div>

      <dl className="mt-10 grid grid-cols-2 gap-x-10 gap-y-6 border-t border-cloud-200 pt-6 sm:grid-cols-3">
        {r.bestDay && <Big label="Best day" value={`${r.bestDay.xp} XP`} note={`${r.bestDay.catches} catches on ${fmtDate(new Date(r.bestDay.day).getTime())}`} />}
        <Big label="Longest streak" value={`${longest} ${longest === 1 ? 'day' : 'days'}`} />
        {r.biggest && <Big label="Biggest catch" value={`${r.biggest.xp} XP`} note={`${r.biggest.airlineName ?? r.biggest.airlineIcao} ${r.biggest.typeName}`} />}
        {r.favorite && (
          <Big
            label="Most caught airline"
            value={`${r.favorite.count}×`}
            note={`${r.favorite.name}, ${Math.round((r.favorite.count / catches.length) * 100)}% of your catches`}
          />
        )}
        {r.first && <Big label="First catch" value={fmtDate(r.first.caughtAt)} note={`${r.first.airlineName ?? r.first.airlineIcao} ${r.first.typeName}`} />}
      </dl>
    </div>
  );
}

function Featured({ label, c, detail }: { label: string; c: LocalCatch; detail: string }) {
  return (
    <figure className="flex gap-4">
      {c.photoUrl ? (
        <img src={c.photoUrl} alt="" className="aspect-[4/3] w-36 shrink-0 rounded-md object-cover" loading="lazy" />
      ) : (
        <div className="flex aspect-[4/3] w-36 shrink-0 items-center justify-center rounded-md bg-cloud-100">
          <svg viewBox="0 0 24 24" className="size-8 rotate-45" style={{ fill: TIER_HEX[c.tier] }} aria-hidden>
            <path d={planePath(c.typeCode)} />
          </svg>
        </div>
      )}
      <figcaption className="min-w-0 self-center">
        <p className="text-sm text-ink-muted">{label}</p>
        <p className="font-display text-xl font-semibold leading-tight">{c.typeName}</p>
        <p className="truncate">{c.airlineName ?? c.airlineIcao}</p>
        <p className="text-sm text-ink-faint">{detail}</p>
      </figcaption>
    </figure>
  );
}

function Big({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="tabular font-display text-2xl font-semibold leading-tight">{value}</dd>
      {note && <dd className="truncate text-sm text-ink-faint" title={note}>{note}</dd>}
    </div>
  );
}
