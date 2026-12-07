import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { usePilot } from '../lib/catches.ts';
import { useReducedMotion } from '../lib/motion.ts';
import { usePilotName } from '../lib/pilot.ts';
import { useZones } from '../lib/zones.ts';
import { HereMark } from './HereMark.tsx';
import { InviteDialog } from './InviteDialog.tsx';
import { nextUnlock } from './LevelLadder.tsx';
import { ShoulderBoard } from './ShoulderBoard.tsx';

gsap.registerPlugin(useGSAP);

/** A labelled field on the pass, like PASSENGER or GATE on a boarding pass. */
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">{label}</dt>
      <dd className="tabular truncate font-mono text-sm uppercase text-ink">{children}</dd>
    </div>
  );
}

/** The pass's tear line: a dashed perforation with a notch bitten out of each edge. */
function Perforation() {
  return (
    <div className="flex h-4 items-stretch" aria-hidden>
      <svg viewBox="0 0 8 16" className="h-4 w-2 shrink-0">
        <path d="M0 0H8V16H0A8 8 0 0 0 0 0Z" fill="#fff" />
        <path d="M0 16A8 8 0 0 0 0 0" fill="none" stroke="#C7D1EC" strokeWidth="1" />
      </svg>
      <div className="flex flex-1 items-center bg-white px-1.5">
        <div className="w-full border-t-[1.5px] border-dashed border-cloud-300" />
      </div>
      <svg viewBox="0 0 8 16" className="h-4 w-2 shrink-0">
        <path d="M8 0H0V16H8A8 8 0 0 1 8 0Z" fill="#fff" />
        <path d="M8 16A8 8 0 0 1 8 0" fill="none" stroke="#C7D1EC" strokeWidth="1" />
      </svg>
    </div>
  );
}

/** A destination on the pass: the sign font, with the jade plane pointing at it on hover or focus. */
const ITEM = 'group/item flex w-full items-center gap-2 px-4 py-3 text-left font-mono text-[13px] uppercase tracking-[0.05em] text-ink-muted transition-colors hover:text-ink focus-visible:text-ink focus-visible:outline-none';
function ItemLabel({ children }: { children: ReactNode }) {
  return (
    <>
      <HereMark on={false} className="group-hover/item:visible group-focus-visible/item:visible" />
      {children}
    </>
  );
}

/**
 * Header profile button (your shoulder board, rank and XP to the next one) and the menu it opens:
 * a boarding pass with your details above the tear line and where you can go below it. Hangar and
 * zones aren't on it: the top bar and the map already have them.
 */
export function ProfileMenu() {
  const pilot = usePilot();
  const name = usePilotName();
  const zones = useZones().data;
  const [open, setOpen] = useState(false);
  const [inviting, setInviting] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const reduce = useReducedMotion();
  const location = useLocation();
  const next = zones ? nextUnlock(zones.verifiedXp) : null;

  // Close on navigation, outside click or Escape (focus goes back to the button).
  useEffect(() => setOpen(false), [location.pathname, location.hash, location.search]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !rootRef.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    // Put focus on the first item so the keyboard can move through the menu.
    rootRef.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useGSAP(
    () => {
      if (open && !reduce) gsap.from('[data-menu]', { y: -6, opacity: 0, duration: 0.2, ease: 'power2.out' });
    },
    { scope: rootRef, dependencies: [open] },
  );

  // Arrow keys move between items.
  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...(rootRef.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  };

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
          data-menu
          role="menu"
          aria-label="Your profile"
          onKeyDown={onMenuKey}
          className="absolute right-0 top-12 z-40 w-[min(92vw,320px)]"
        >
          {/* Above the tear line: the parts of you the bar doesn't show */}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-t-[4px] border border-b-0 border-cloud-300 bg-white px-4 pb-4 pt-4">
            <Field label="Pilot">{name}</Field>
            <Field label="Level">{String(pilot.level).padStart(2, '0')}</Field>
            <Field label="Total XP">{pilot.xp.toLocaleString()}</Field>
            <Field label="Catches">{pilot.catches.length.toLocaleString()}</Field>
          </dl>
          <Perforation />
          {/* Below it: where you can go, then the next unlock like the gate line */}
          <div className="rounded-b-[4px] border border-t-0 border-cloud-300 bg-white">
            <ul className="py-1">
              <li>
                <Link to="/settings" role="menuitem" onClick={() => setOpen(false)} className={ITEM}>
                  <ItemLabel>Settings</ItemLabel>
                </Link>
              </li>
              <li className="border-t border-cloud-100">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    setInviting(true);
                  }}
                  className={ITEM}
                >
                  <ItemLabel>Invite friends</ItemLabel>
                </button>
              </li>
            </ul>
            {next && (
              <p className="tabular border-t border-cloud-200 px-4 py-3 font-mono text-[11px] uppercase tracking-[0.05em] text-ink-muted">
                {next.moreZones ? `Zone ${next.zones}` : `${next.reachKm} km reach`} in <span className="text-jade">{next.xpNeeded.toLocaleString()} XP</span>
              </p>
            )}
          </div>
        </div>
      )}
      {inviting && <InviteDialog onClose={() => setInviting(false)} />}
    </div>
  );
}
