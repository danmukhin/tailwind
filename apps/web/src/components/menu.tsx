import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { useReducedMotion } from '../lib/motion.ts';
import { HereMark } from './HereMark.tsx';

gsap.registerPlugin(useGSAP);

/**
 * The header's drop-down menus (Help, profile): open/close state, closing on navigation, an outside
 * click or Escape (focus goes back to the button), focus on the first item when it opens, arrow keys
 * between items, and a short drop-in. Spread `menuProps` on the panel and mark items `role="menuitem"`.
 */
export function useHeaderMenu() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const reduce = useReducedMotion();
  const location = useLocation();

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
    focusFirst(rootRef.current);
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

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...(rootRef.current?.querySelectorAll<HTMLElement>('[role=menuitem]:not([disabled])') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  };

  return { open, setOpen, rootRef, buttonRef, menuProps: { 'data-menu': true, role: 'menu', onKeyDown } as const };
}

/** Put focus on a menu's first usable item (when it opens, or when its contents change). */
export function focusFirst(root: HTMLElement | null) {
  root?.querySelector<HTMLElement>('[role=menuitem]:not([disabled])')?.focus();
}

/** A menu item: the sign font, with the jade plane pointing at it on hover or focus. */
/**
 * Where a header menu opens. Phones: the full width under the header (a menu anchored to its
 * button ran off the left edge, decided 2026-12-13), scrolling inside if it's taller than the
 * screen. Wider screens: under its button, right-aligned. Add the sm: width.
 */
const PANEL =
  'fixed inset-x-3 top-[calc(3.5rem+env(safe-area-inset-top))] z-40 max-h-[calc(100dvh-6rem-env(safe-area-inset-top))] overflow-y-auto overscroll-contain sm:absolute sm:inset-x-auto sm:top-12 sm:max-h-none sm:overflow-visible';
export const HEADER_PANEL = `${PANEL} sm:right-0`;
/** The same, for a menu at the left of the header (the pages menu): under its button, left-aligned
 * (it opened at the far right of a half-screen window, the user, 2026-12-14). */
export const HEADER_PANEL_LEFT = `${PANEL} sm:left-0`;

export const MENU_ITEM =
  'group/item flex w-full items-center gap-2 px-4 py-3 text-left font-mono text-[13px] uppercase tracking-[0.05em] text-ink-muted transition-colors hover:text-ink focus-visible:text-ink focus-visible:outline-none disabled:cursor-default disabled:opacity-50 disabled:hover:text-ink-muted';

export function MenuItemLabel({ children }: { children: ReactNode }) {
  return (
    <>
      <HereMark on={false} className="group-hover/item:visible group-focus-visible/item:visible group-disabled/item:!invisible" />
      {children}
    </>
  );
}
