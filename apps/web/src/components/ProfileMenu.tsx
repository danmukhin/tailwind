import { nextUnlockAfter, rankFor, RANKS } from '@tw/shared';
import { useLayoutEffect, useState } from 'react';
import { Link } from 'react-router';
import { usePilot } from '../lib/catches.ts';
import { usePilotName } from '../lib/pilot.ts';
import { useZones } from '../lib/zones.ts';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { InviteDialog } from './InviteDialog.tsx';
import { PhoneLinkDialog } from './PhoneLinkDialog.tsx';
import { focusFirst, HEADER_PANEL, MENU_ITEM, MenuItemLabel, useHeaderMenu } from './menu.tsx';
import { RarityGuide } from './RarityGuide.tsx';
import { TodayChallenge } from './TodayChallenge.tsx';
import { PASS_BOTTOM, PASS_FOOT, PASS_TOP, PassField as Field, Perforation } from './Pass.tsx';
import { ShoulderBoard } from './ShoulderBoard.tsx';

/**
 * Header profile button (your shoulder board, rank and XP to the next one) and the menu it opens:
 * a boarding pass with your details above the tear line and where you can go below it. Hangar and
 * zones aren't on it: the top bar and the map already have them. Help lives here too (practice, how
 * rarity works, the welcome again), since the header was simplified to a bell and this badge
 * (2026-12-13).
 */
export function ProfileMenu() {
  const pilot = usePilot();
  const name = usePilotName();
  const zones = useZones().data;
  const [inviting, setInviting] = useState(false);
  const [linking, setLinking] = useState(false);
  const { open, setOpen, rootRef, buttonRef, menuProps } = useHeaderMenu();
  // The next rank that unlocks something, of any kind ("Test Pilot in 851 XP: rare 30 min"), by server XP.
  const unlock = zones ? nextUnlockAfter(rankFor(zones.verifiedXp).level) : null;
  const next = zones && unlock ? { title: RANKS[unlock.level - 1]!.title, tags: unlock.unlocks.map((u) => u.tag).join(' · '), xpNeeded: RANKS[unlock.level - 1]!.minXp - zones.verifiedXp } : null;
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
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Your profile: ${pilot.rank.title}, ${pilot.xp.toLocaleString()} XP`}
        className="group -mr-1 flex items-center gap-2.5 rounded-[3px] py-1 pl-1.5 pr-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
      >
        <ShoulderBoard level={pilot.level} width={18} />
        <span className="hidden text-left font-mono uppercase tracking-[0.05em] sm:block">
          <span className={`block text-[13px] leading-tight transition-colors ${open ? 'text-jade-dark' : 'text-ink group-hover:text-jade-dark'}`}>{pilot.rank.title}</span>
          <span className="tabular block text-[11px] leading-tight text-ink-faint">
            {pilot.next ? `${pilot.xpToNext.toLocaleString()} XP to ${pilot.next.title}` : 'Top rank'}
          </span>
        </span>
      </button>

      {open && (
        <div
          {...menuProps}
          aria-label="Your profile"
          className={`${HEADER_PANEL} sm:w-[320px]`}
        >
          <ErrorBoundary compact>
          {/* Above the tear line: the parts of you the bar doesn't show */}
          <dl className={PASS_TOP}>
            <Field label="Pilot">{name}</Field>
            <Field label="Level">{String(pilot.level).padStart(2, '0')}</Field>
            <Field label="Total XP">{pilot.xp.toLocaleString()}</Field>
            <Field label="Catches">{pilot.catches.length.toLocaleString()}</Field>
          </dl>
          <Perforation />
          {/* Below it: where you can go, then the next unlock like the gate line */}
          <div className={PASS_BOTTOM}>
            {view === 'rarity' ? (
              <div>
                <RarityGuide />
                <div className="border-t border-cloud-100">
                  <button type="button" role="menuitem" onClick={() => setView('list')} className={MENU_ITEM}>
                    <MenuItemLabel>Back</MenuItemLabel>
                  </button>
                </div>
              </div>
            ) : (
              <>
                <TodayChallenge />
                {/* Three groups, most used first: playing, other people and devices, then the
                    once-in-a-while things (reordered 2026-12-13). */}
                <ul className="py-1">
                  <li>
                    <Link to="/ranks" role="menuitem" onClick={() => setOpen(false)} className={MENU_ITEM}>
                      <MenuItemLabel>Ranks and unlocks</MenuItemLabel>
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
                <ul className="border-t border-cloud-200 py-1">
                  <li>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpen(false);
                        setInviting(true);
                      }}
                      className={MENU_ITEM}
                    >
                      <MenuItemLabel>Invite friends</MenuItemLabel>
                    </button>
                  </li>
                  <li className="border-t border-cloud-100">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpen(false);
                        setLinking(true);
                      }}
                      className={MENU_ITEM}
                    >
                      <MenuItemLabel>Play on your phone</MenuItemLabel>
                    </button>
                  </li>
                </ul>
                <ul className="border-t border-cloud-200 py-1">
                  <li>
                    <Link to="/settings" role="menuitem" onClick={() => setOpen(false)} className={MENU_ITEM}>
                      <MenuItemLabel>Settings</MenuItemLabel>
                    </Link>
                  </li>
                  <li className="border-t border-cloud-100">
                    <Link to="/welcome" role="menuitem" onClick={() => setOpen(false)} className={MENU_ITEM}>
                      <MenuItemLabel>Replay the welcome</MenuItemLabel>
                    </Link>
                  </li>
                </ul>
              </>
            )}
            {next && (
              <p className={PASS_FOOT}>
                {next.title} in <span className="text-jade">{next.xpNeeded.toLocaleString()} XP</span>: {next.tags}
              </p>
            )}
          </div>
          </ErrorBoundary>
        </div>
      )}
      {inviting && <InviteDialog onClose={() => setInviting(false)} />}
      {linking && <PhoneLinkDialog onClose={() => setLinking(false)} />}
    </div>
  );
}
