import { catchChance, CLEAN_LOCK_CHANCE_BONUS, RARITY_TIERS, TIER_XP } from '@tw/shared';
import { useLayoutEffect, useState } from 'react';
import { Link } from 'react-router';
import { readStatus, useTour } from '../lib/tour.tsx';
import { TOUR_LABEL, TOUR_PAGES } from '../lib/tours.ts';
import { focusFirst, MENU_ITEM, MenuItemLabel, useHeaderMenu } from './menu.tsx';
import { PASS_BOTTOM, PASS_FOOT, PASS_TOP, PassField, Perforation } from './Pass.tsx';
import { RarityMark } from './RarityMark.tsx';

const SIGN = 'font-mono text-[13px] uppercase tracking-[0.05em]';

/**
 * Header Help, as a boarding pass like the profile menu: the page you're on and its tour above the
 * tear line; below it, the tour, practice catches and how rarity works (shown in place: each tier's
 * XP and catch chance); at the foot, how many page tours you've seen.
 */
export function HelpMenu() {
  const { current, replay } = useTour();
  const { open, setOpen, rootRef, buttonRef, menuProps } = useHeaderMenu();
  const [view, setView] = useState<'list' | 'rarity'>('list');

  // Opening always starts at the list; switching views keeps the keyboard inside the menu.
  useLayoutEffect(() => {
    if (!open) setView('list');
  }, [open]);
  useLayoutEffect(() => {
    if (open) focusFirst(rootRef.current);
  }, [view, open, rootRef]);

  const status = open ? readStatus() : {};
  const seen = TOUR_PAGES.filter((id) => status[id]).length;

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
            <PassField label="Page">{current ? TOUR_LABEL[current.id] : '—'}</PassField>
            <PassField label="Tour">
              {current ? `${current.steps.length} steps${status[current.id] ? ', seen' : ''}` : 'None'}
            </PassField>
          </dl>
          <Perforation />
          <div className={PASS_BOTTOM}>
            {view === 'list' ? (
              <ul className="py-1">
                <li>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!current}
                    onClick={() => {
                      setOpen(false);
                      replay();
                    }}
                    className={MENU_ITEM}
                  >
                    <MenuItemLabel>Tour this page</MenuItemLabel>
                  </button>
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
                  the plane, the more XP it's worth and the harder it is to catch.
                </p>
                <table className="mx-4 my-2 w-[calc(100%-2rem)] text-sm">
                  <thead>
                    <tr className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">
                      <th className="py-1.5 text-left font-normal">Rarity</th>
                      <th className="py-1.5 text-right font-normal">XP</th>
                      <th className="py-1.5 text-right font-normal">Catch</th>
                    </tr>
                  </thead>
                  <tbody>
                    {RARITY_TIERS.map((t) => (
                      <tr key={t} className="border-t border-cloud-100">
                        <td className="py-1.5">
                          <RarityMark tier={t} />
                        </td>
                        <td className="tabular py-1.5 text-right font-mono">{TIER_XP[t]}</td>
                        <td className="tabular py-1.5 text-right font-mono">{Math.round(catchChance(t, 0) * 100)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {/* The same chance the plane card shows: a lock with no misses. */}
                <p className="px-4 pb-3 text-xs leading-snug text-ink-faint">
                  Catch chance with a clean lock-on. A miss takes off {Math.round(CLEAN_LOCK_CHANCE_BONUS * 100)}%.
                </p>
                <div className="border-t border-cloud-100">
                  <button type="button" role="menuitem" onClick={() => setView('list')} className={MENU_ITEM}>
                    <MenuItemLabel>Back</MenuItemLabel>
                  </button>
                </div>
              </div>
            )}
            <p className={PASS_FOOT}>
              <span className="text-jade">
                {seen} of {TOUR_PAGES.length}
              </span>{' '}
              page tours seen
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
