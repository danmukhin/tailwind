import { PLANE_PATH } from '../lib/format.ts';

/**
 * The small jade plane that points at where you are or are going, like a wayfinding arrow
 * (current tab, hovered menu item). When off it stays invisible but keeps its space, so text
 * doesn't shift. `up` points it up (over a label) instead of right (before one).
 */
export function HereMark({ on, up = false, className = '' }: { on: boolean; up?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`size-3 shrink-0 fill-jade ${up ? '' : 'rotate-90'} ${on ? '' : 'invisible'} ${className}`} aria-hidden>
      <path d={PLANE_PATH} />
    </svg>
  );
}
