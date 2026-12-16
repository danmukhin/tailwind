import { NavLink, useLocation } from 'react-router';
import { PLANE_PATH } from '../lib/format.ts';
import { HereMark } from './HereMark.tsx';
import { HEADER_PANEL_LEFT, useHeaderMenu } from './menu.tsx';

export const PAGES: { to: string; label: string; end?: boolean }[] = [
  { to: '/', label: 'Radar', end: true },
  { to: '/map', label: 'Map' },
  { to: '/hangar', label: 'Hangar' },
  // My Airport is hidden from the live site while it's being built (2026-12-13, the user: "remove the
  // airports tab while its in development"); it still shows on the dev server, and /airport still works.
  ...(import.meta.env.DEV ? [{ to: '/airport', label: 'Airport' }] : []),
  { to: '/leaderboard', label: 'Leaderboard' },
];

/** The page you're on, for the button: Settings and Practice aren't in the list but still get a name. */
function pageName(path: string) {
  if (path === '/settings') return 'Settings';
  if (path === '/practice') return 'Practice';
  if (path.startsWith('/airport')) return 'Airport';
  return PAGES.find((p) => (p.end ? path === p.to : path.startsWith(p.to)))?.label ?? 'Tailwind';
}

/**
 * Phones' navigation (replaced the bottom tab bar, 2026-12-13): the plane in the top-left corner and
 * the page you're on. Tap it, the plane turns, and the four pages drop down as a menu in the same
 * style as the other header menus, with big rows for thumbs.
 */
export function PageMenu() {
  const { open, setOpen, rootRef, buttonRef, menuProps } = useHeaderMenu();
  const { pathname } = useLocation();

  return (
    <div ref={rootRef} className="relative flex items-stretch">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Pages: you're on ${pageName(pathname)}`}
        className="-ml-1 flex select-none items-center gap-2.5 rounded-[3px] px-1 font-mono text-[13px] uppercase tracking-[0.05em] text-ink transition-transform duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink active:scale-95"
      >
        <svg
          viewBox="0 0 24 24"
          className={`size-6 fill-ink transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1.2)] motion-reduce:transition-none ${open ? 'rotate-[135deg]' : 'rotate-45'}`}
          aria-hidden
        >
          <path d={PLANE_PATH} />
        </svg>
        {pageName(pathname)}
      </button>

      {open && (
        <div {...menuProps} aria-label="Pages" className={`${HEADER_PANEL_LEFT} sm:w-[240px]`}>
          <ul className="rounded-[4px] border border-cloud-300 bg-paper py-1">
            {PAGES.map(({ to, label, end }, i) => (
              <li key={to} className={i > 0 ? 'border-t border-cloud-100' : ''}>
                <NavLink
                  to={to}
                  end={end}
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    `flex w-full items-center gap-2 px-4 py-4 font-mono text-[15px] uppercase tracking-[0.05em] transition-colors focus-visible:outline-none active:bg-cloud ${
                      isActive ? 'text-ink' : 'text-ink-muted'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <HereMark on={isActive} />
                      {label}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
