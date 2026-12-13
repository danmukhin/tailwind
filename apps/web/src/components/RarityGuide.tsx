import { RARITY_TIERS, TIER_XP } from '@tw/shared';
import { GAME_KINDS } from '../games/index.ts';
import { RarityMark } from './RarityMark.tsx';

/** How rarity works, for the pilot menu: what makes a plane rare, each tier's XP and how hard its game is. */
export function RarityGuide() {
  return (
    <div>
      <p className="px-4 pb-1 pt-3 text-sm leading-snug text-ink-muted">
        Tailwind counts every airliner over your area. The less often a type and airline fly by, the rarer the plane, the
        more XP it's worth and the harder it is to catch. A plane that's rare elsewhere but flies over your area every day
        counts as more common there.
      </p>
      <table className="mx-4 my-2 w-[calc(100%-2rem)] text-sm">
        <thead>
          <tr className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">
            <th className="py-1.5 text-left font-normal">Rarity</th>
            <th className="py-1.5 text-right font-normal">XP</th>
            <th className="py-1.5 text-right font-normal">Difficulty</th>
          </tr>
        </thead>
        <tbody>
          {RARITY_TIERS.map((t, i) => (
            <tr key={t} className="border-t border-cloud-100">
              <td className="py-1.5">
                <RarityMark tier={t} />
              </td>
              <td className="tabular py-1.5 text-right font-mono">{TIER_XP[t]}</td>
              <td className="py-1.5">
                {/* One step harder per rarity, in every game */}
                <span className="flex justify-end gap-[3px]" aria-label={`Difficulty ${i + 1} of ${RARITY_TIERS.length}`}>
                  {RARITY_TIERS.map((_, k) => (
                    <span key={k} className={`h-2.5 w-[5px] rounded-[1px] ${k <= i ? 'bg-ink' : 'bg-cloud-200'}`} />
                  ))}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="px-4 pb-3 text-xs leading-snug text-ink-faint">
        Each plane plays one of {GAME_KINDS.length} quick games, and rarer planes make it harder. Win and the plane is yours;
        three misses and it gets away.
      </p>
    </div>
  );
}
