import { canRerollChallenge, cardFinishFor, challengeBonusFor, challengesFor, insigniaFor, RADAR_SKINS, RANKS, REACH_BY_LEVEL_KM, rankFor, rankMarkFor, unlocksAt, ZONES_BY_LEVEL } from '@tw/shared';
import { useState } from 'react';
import { ShoulderBoard } from './ShoulderBoard.tsx';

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

/** What reaching a level adds, as short tags: "ZONE 6", "410 KM", "RARE 45 MIN", "GOLD EDGE". */
function levelTags(l: number): string[] {
  if (l === 1) return [`${ZONES_BY_LEVEL[0]} ZONE`, `${REACH_BY_LEVEL_KM[0]} KM`];
  const tags = unlocksAt(l).map((u) => u.tag);
  return tags.length ? tags : ['NEW TITLE'];
}

const EDGE_NAME = { none: 'Plain', silver: 'Silver edge', gold: 'Gold edge', prism: 'Prism edge', legend: 'Black and gold' } as const;
const BACK_NAME = { plain: 'plain back', logbook: 'logbook back', gold: 'gold back' } as const;

/**
 * Every rank as a stop on a climb: a thin line with each rank's shoulder board on it, jade up to
 * where you are. Ranks behind you are small and quiet, yours is large, and the ones ahead show what
 * they unlock as tags; the next one in full ink with the XP still to go. Tap a rank to open it in
 * place (the ones below move down) and see what it gives you. Uses the same XP that decides your
 * zones (server-verified).
 */
export function RankClimb({ xp }: { xp: number }) {
  const { level } = rankFor(xp);
  // Opens on the next rank, so what's coming is spelled out straight away.
  // (until you tap another; worked out each render, as your XP may arrive after the first one).
  const [picked, setOpen] = useState<number | null | undefined>(undefined);
  const open = picked === undefined ? (level < RANKS.length ? level + 1 : null) : picked;
  return (
    <ol>
      {RANKS.map((r, i) => {
        const l = i + 1;
        const current = l === level;
        const past = l < level;
        const next = l === level + 1;
        const isOpen = open === l;
        const panelId = `rank-${l}-details`;
        return (
          <li key={r.title} data-tour={current ? 'ladder-current' : next ? 'ladder-next' : undefined} aria-current={current ? 'step' : undefined}>
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => setOpen(isOpen ? null : l)}
              className={`relative grid w-full grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-x-4 rounded-[3px] text-left transition-colors hover:bg-cloud-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-jade ${
                current ? 'py-2.5' : 'py-1'
              } ${isOpen ? 'bg-paper hover:bg-paper' : ''}`}
            >
              {/* The line: the half above each stop is jade once you've reached it, the half below once you've passed it */}
              {l > 1 && <span className={`absolute left-[15px] top-0 h-1/2 w-0.5 ${l <= level ? 'bg-jade' : 'bg-cloud-300'}`} aria-hidden />}
              {(l < RANKS.length || isOpen) && <span className={`absolute bottom-0 left-[15px] h-1/2 w-0.5 ${l < level ? 'bg-jade' : 'bg-cloud-300'}`} aria-hidden />}
              <span className="relative flex justify-center">
                <span className={`py-0.5 ${isOpen ? 'bg-paper' : 'bg-cloud'}`}>
                  <ShoulderBoard level={l} width={current ? 28 : past ? 16 : 18} outline={!past && !current} />
                </span>
              </span>
              <span className="min-w-0">
                {current ? (
                  <>
                    <span className="font-display text-2xl font-semibold leading-none">{r.title}</span>
                    <span className="ml-2 font-mono text-xs text-jade">YOU</span>
                  </>
                ) : (
                  <span className={past ? 'text-sm text-ink-muted' : next ? 'font-semibold' : ''}>{r.title}</span>
                )}
                {!past && !current && (
                  <span className="ml-2 inline-flex flex-wrap gap-1 align-middle">
                    {levelTags(l).map((t) => (
                      <span key={t} className={`rounded-[3px] px-1.5 py-px font-mono text-xs ${next ? 'bg-jade-soft text-jade-dark' : 'bg-cloud-100 text-ink-muted'}`}>
                        {t}
                      </span>
                    ))}
                  </span>
                )}
              </span>
              <span className={`pr-2 font-mono text-xs ${next ? 'text-jade' : 'text-ink-faint'}`}>
                {next ? `${(r.minXp - xp).toLocaleString()} XP TO GO` : past || current ? '' : `${r.minXp.toLocaleString()} XP`}
              </span>
            </button>

            {/* The details: opens in place, pushing the ranks below down */}
            <div
              id={panelId}
              role="region"
              aria-label={`${r.title}: what it gives you`}
              className={`grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none ${isOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
            >
              <div className="relative overflow-hidden" inert={!isOpen}>
                {l < RANKS.length && <span className={`absolute inset-y-0 left-[15px] w-0.5 ${l < level ? 'bg-jade' : 'bg-cloud-300'}`} aria-hidden />}
                <RankDetails level={l} xp={xp} you={level} />
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** What a rank gives you, in plain lines: zones, reach, its board, and where you stand with it. */
function RankDetails({ level: l, xp, you }: { level: number; xp: number; you: number }) {
  const r = RANKS[l - 1]!;
  const zones = ZONES_BY_LEVEL[l - 1]!;
  const reach = REACH_BY_LEVEL_KM[l - 1]!;
  const prevZones = l > 1 ? ZONES_BY_LEVEL[l - 2]! : null;
  const prevReach = l > 1 ? REACH_BY_LEVEL_KM[l - 2]! : null;
  const { stripes, stars, gold } = insigniaFor(l);
  const finish = cardFinishFor(l);
  const fresh = unlocksAt(l).map((u) => u.text);
  const lines: [string, string][] = [
    ...(fresh.length ? [['New at this rank', fresh.join('. ')] as [string, string]] : []),
    ['Detection zones', prevZones != null && zones > prevZones ? `${zones}, one more than ${RANKS[l - 2]!.title}` : `${zones}`],
    ['Zone reach', `Up to ${reach} km from home${prevReach != null && reach > prevReach ? ` (was ${prevReach} km)` : ''}`],
    ['Shoulder board', `${gold ? 'Gold: ' : ''}${stripes} ${stripes === 1 ? 'stripe' : 'stripes'}${stars ? `, ${stars} ${stars === 1 ? 'star' : 'stars'}` : ''}`],
    ['Daily challenge', [`${challengesFor(l) > 1 ? 'Two a day' : 'One a day'}`, challengeBonusFor(l) > 1 ? `+${Math.round((challengeBonusFor(l) - 1) * 100)}% XP` : '', canRerollChallenge(l) ? 'one reroll' : ''].filter(Boolean).join(', ')],
    ['Radar skins', RADAR_SKINS.filter(([at]) => l >= at).map(([, , name]) => name).join(', ')],
    ['Leaderboard', rankMarkFor(l) === 'none' ? 'Your name' : `${rankMarkFor(l)[0]!.toUpperCase()}${rankMarkFor(l).slice(1)} wings by your name`],
    ['Your cards', `${EDGE_NAME[finish.edge]}, ${BACK_NAME[finish.back]}${finish.fullShine ? ', full shine' : ''}`],
  ];
  const status = l < you ? 'You reached this rank.' : l === you ? 'Your rank now.' : `Starts at ${r.minXp.toLocaleString()} XP: ${(r.minXp - xp).toLocaleString()} XP to go.`;
  return (
    <div className="bg-paper pb-4 pl-12 pr-3 pt-1">
      <dl className="grid gap-y-1.5 text-sm sm:grid-cols-[9rem_minmax(0,1fr)]">
        {lines.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="font-mono text-xs uppercase text-ink-faint sm:pt-0.5">{k}</dt>
            <dd className="text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      <p className={`mt-3 font-mono text-xs uppercase ${l > you ? 'text-jade' : 'text-ink-muted'}`}>{status}</p>
    </div>
  );
}
