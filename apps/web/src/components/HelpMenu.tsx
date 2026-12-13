import { RARITY_TIERS, TIER_XP } from '@tw/shared';
import { GAME_KINDS } from '../games/index.ts';
import { useLayoutEffect, useState } from 'react';
import { Link } from 'react-router';
import { focusFirst, MENU_ITEM, MenuItemLabel, useHeaderMenu } from './menu.tsx';
import { PASS_BOTTOM, PASS_FOOT, PASS_TOP, PassField, Perforation } from './Pass.tsx';
import { RarityMark } from './RarityMark.tsx';

const SIGN = 'font-mono text-[13px] uppercase tracking-[0.05em]';

/**
 * Header Help, as a boarding pass like the profile menu: below the tear line, the welcome guide again,
 * practice catches and how rarity works (shown in place: each tier's XP and how hard its game is).
 */
export function HelpMenu() {
  const { open, setOpen, rootRef, buttonRef, menuProps } = useHeaderMenu();
  const [view, setView] = useState<'list' | 'rarity'>('list');

  // Opening always starts at the list; switching views keeps the keyboard inside the menu.
  useLayoutEffect(() => {
    if (!open) setView('list');
  }, [open]);
  useLayoutEffect(() => {
    if (open) focusFirst(rootRef.current);
  }, [view, open, rootRef]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        data-tour="header-help"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`flex h-10 items-center rounded-[3px] px-1.5 ${SIGN} transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink ${
          open ? 'text-ink' : 'text-ink-muted hover:text-ink'
        }`}
      >
        Help
      </button>

      {open && (
        <div {...menuProps} aria-label="Help" className="absolute right-0 top-12 z-40 w-[min(92vw,320px)]">
          <dl className={PASS_TOP}>
            <PassField label="Guide">Welcome</PassField>
            <PassField label="Steps">4</PassField>
          </dl>
          <Perforation />
          <div className={PASS_BOTTOM}>
            {view === 'list' ? (
              <ul className="py-1">
                <li>
                  <Link to="/welcome" role="menuitem" onClick={() => setOpen(false)} className={MENU_ITEM}>
                    <MenuItemLabel>Replay the welcome</MenuItemLabel>
                  </Link>
                </li>
                <li className="border-t border-cloud-100">
                  <Link to="/practice" role="menuitem" onClick={() => setOpen(false)} className={MENU_ITEM}>
                    <MenuItemLabel>Practice catches</MenuItemLabel>
                  </Link>
                </li>
                <li className="border-t border-cloud-100">
                  <button type="button" role="menuitem" onClick={() => setView('rarity')} className={MENU_ITEM}>
                    <MenuItemLabel>How rarity works</MenuItemLabel>
                  </button>
                </li>
              </ul>
            ) : (
              <div>
                <p className="px-4 pb-1 pt-3 text-sm leading-snug text-ink-muted">
                  Tailwind counts every airliner over your area. The less often a type and airline fly by, the rarer
                  the plane, the more XP it's worth and the harder it is to catch. A plane that's rare elsewhere but
                  flies over your area every day counts as more common there.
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
                  Each plane plays one of {GAME_KINDS.length} quick games, and rarer planes make it harder. Win and the plane is
                  yours; three misses and it gets away.
                </p>
                <div className="border-t border-cloud-100">
                  <button type="button" role="menuitem" onClick={() => setView('list')} className={MENU_ITEM}>
                    <MenuItemLabel>Back</MenuItemLabel>
                  </button>
                </div>
              </div>
            )}
            <p className={PASS_FOOT}>Practice any game at any rarity</p>
          </div>
        </div>
      )}
    </div>
  );
}
