import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { usePilot } from '../lib/catches.ts';
import { useReducedMotion } from '../lib/motion.ts';
import { pilotId, usePilotName } from '../lib/pilot.ts';
import { useProfile } from '../lib/profile.ts';
import { useZones } from '../lib/zones.ts';
import { Avatar } from './Avatar.tsx';
import { nextUnlock } from './LevelLadder.tsx';

gsap.registerPlugin(useGSAP);

const LINKS: { to: string; label: string; note?: string }[] = [
  { to: '/hangar', label: 'Hangar', note: 'Your level, numbers and recent catches' },
  { to: '/hangar#progression', label: 'Levels and unlocks', note: 'What each level gives you' },
  { to: '/hangar#badges', label: 'Badges' },
  { to: '/hangar#collection', label: 'Collection' },
  { to: '/hangar#stats', label: 'Stats and logbook' },
  { to: '/map?zones=1', label: 'Detection zones', note: 'Place and move them on the map' },
  { to: '/hangar#boosts', label: 'Boosts', note: 'Use them and see how to earn more' },
  { to: '/practice', label: 'Practice catch games', note: 'Try every minigame, nothing is saved' },
  { to: '/leaderboard', label: 'Leaderboard' },
  { to: '/hangar#settings', label: 'Settings', note: 'Name, photo, home, alerts' },
];

/** Header profile button (your photo in the XP ring) and the menu it opens. */
export function ProfileMenu() {
  const pilot = usePilot();
  const name = usePilotName();
  const avatar = useProfile().data?.avatar ?? null;
  const zones = useZones().data;
  const [open, setOpen] = useState(false);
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
        className={`-mr-1 flex items-center gap-3 rounded-lg py-1 pl-2 pr-1 transition-colors hover:bg-cloud-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-dark ${open ? 'bg-cloud-100' : ''}`}
      >
        <span className="hidden text-right sm:block">
          <span className="block font-display text-[15px] font-semibold leading-tight">{pilot.rank.title}</span>
          <span className="tabular block text-xs leading-tight text-ink-faint">
            {pilot.next ? `${pilot.xpToNext.toLocaleString()} XP to ${pilot.next.title}` : 'Top rank'}
          </span>
        </span>
        <ProgressRing value={pilot.progress} avatar={avatar} />
      </button>

      {open && (
        <div
          data-menu
          role="menu"
          aria-label="Your profile"
          onKeyDown={onMenuKey}
          className="absolute right-0 top-12 z-40 w-[min(92vw,320px)] rounded-card bg-white p-2 shadow-float"
        >
          <div className="flex items-center gap-3 px-2 pb-3 pt-2">
            <Avatar src={avatar} seed={pilotId()} size={44} />
            <div className="min-w-0">
              <p className="truncate font-display text-lg font-semibold leading-tight">{name}</p>
              <p className="text-sm text-ink-muted">
                Level {pilot.level}, {pilot.xp.toLocaleString()} XP
              </p>
            </div>
          </div>
          {next && (
            <p className="mx-2 mb-2 border-l-2 border-coral pl-2 text-sm text-ink-muted">
              <span className="tabular font-medium text-ink">{next.xpNeeded.toLocaleString()} XP</span> to {next.moreZones ? `zone ${next.zones}` : `${next.reachKm} km reach`}
            </p>
          )}
          <ul className="border-t border-cloud-200 pt-1">
            {LINKS.map((l) => (
              <li key={l.to}>
                <Link
                  to={l.to}
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="block rounded-md px-2 py-2 hover:bg-cloud-100 focus-visible:bg-cloud-100 focus-visible:outline-none"
                >
                  <span className="block font-medium">{l.label}</span>
                  {l.note && <span className="block text-sm text-ink-muted">{l.note}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Your avatar inside a ring showing XP progress to the next rank. */
function ProgressRing({ value, avatar }: { value: number; avatar: string | null }) {
  const r = 16.5;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative flex size-10 items-center justify-center" aria-hidden>
      <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90">
        <circle cx="18" cy="18" r={r} fill="none" stroke="#DCE3F5" strokeWidth="3" />
        <circle
          cx="18"
          cy="18"
          r={r}
          fill="none"
          stroke="#FF8E72"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={`${c * value} ${c}`}
          style={{ transition: 'stroke-dasharray 0.9s cubic-bezier(0.2, 0.8, 0.2, 1)' }}
        />
      </svg>
      <Avatar src={avatar} seed={pilotId()} size={28} />
    </span>
  );
}
