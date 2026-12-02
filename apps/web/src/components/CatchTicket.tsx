import type { RarityTier } from '@tw/shared';
import { ArrowRight, Check } from 'lucide-react';
import { Link } from 'react-router';
import { planePath, TIER_INK } from '../lib/format.ts';

/**
 * Catch, as a ticket: "Catch" in jade, then a torn-off stub in the plane's rarity colour with
 * the plane mark and the XP. The one Catch button across the app (plane card, traffic table,
 * Hangar rows); `sm` is the compact size for lists.
 */
export function CatchTicket({
  tier,
  typeCode,
  xp,
  onClick,
  size = 'lg',
  block = false,
  title,
}: {
  tier: RarityTier;
  typeCode: string | null;
  xp: number;
  onClick: () => void;
  size?: 'sm' | 'lg';
  block?: boolean;
  title?: string;
}) {
  const sm = size === 'sm';
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={`Catch for ${xp} XP`}
      className={`group inline-flex shrink-0 select-none overflow-hidden whitespace-nowrap rounded-lg font-display font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-cloud ${
        sm ? 'h-8 text-sm' : 'h-12 text-base'
      } ${block || !sm ? 'w-full' : ''}`}
    >
      <span
        className={`flex flex-1 items-center justify-center bg-jade transition-colors duration-100 group-hover:bg-jade-dark group-active:bg-jade-dark ${sm ? 'px-2.5' : ''}`}
      >
        Catch
      </span>
      <span
        className={`flex items-center border-l-2 border-dashed border-white/50 shrink-0 font-mono font-normal ${sm ? 'px-2' : 'gap-2 px-4'}`}
        style={{ backgroundColor: TIER_INK[tier] }}
      >
        {/* The plane mark only fits on the full-size ticket; in lists the stub's colour says the rarity */}
        {!sm && (
          <svg viewBox="0 0 24 24" className="size-3.5 rotate-45 fill-white" aria-hidden>
            <path d={planePath(typeCode)} />
          </svg>
        )}
        +{xp} XP
      </span>
    </button>
  );
}

/** Greyed tickets: the Catch shape, striped, for when a plane can't be caught. */
const GREYED = 'flex select-none overflow-hidden whitespace-nowrap rounded-lg font-display font-semibold ring-[1.5px] ring-inset ring-cloud-300';
const GREYED_LG = `${GREYED} h-12 w-full text-base`;
const STRIPES = { background: 'repeating-linear-gradient(135deg, #F3F6FC 0 6px, #FFFFFF 6px 12px)' };

/** Already caught today: the ticket greyed out, with the XP it earned on the stub. `sm` for lists. */
export function CaughtTicket({ xp, size = 'lg' }: { xp: number | null; size?: 'sm' | 'lg' }) {
  const sm = size === 'sm';
  return (
    <div className={`${sm ? `${GREYED} inline-flex h-8 text-sm` : GREYED_LG} text-ink-faint`} style={STRIPES}>
      <span className={`flex flex-1 items-center justify-center ${sm ? 'px-2.5' : ''}`}>{sm ? 'Caught' : 'Caught today'}</span>
      <span className={`flex items-center gap-1 border-l-2 border-dashed border-cloud-300 font-mono font-normal ${sm ? 'px-2' : 'gap-1.5 px-4'}`}>
        <Check size={sm ? 13 : 15} strokeWidth={2.75} aria-hidden />
        {xp != null ? `+${xp} XP` : 'Done'}
      </span>
    </div>
  );
}

/**
 * The same ticket for a plane outside your zones: greyed and striped where Catch would be, and the
 * stub is the way out, a jade "Move zone" that opens your zones on the map.
 */
export function OutOfRangeTicket() {
  return (
    <div className={GREYED_LG} style={STRIPES}>
      <span className="flex flex-1 items-center justify-center text-ink-faint">Outside your zones</span>
      <Link
        to="/map?zones=1"
        className="flex items-center gap-1.5 border-l-2 border-dashed border-white/70 bg-jade px-4 text-white transition-colors duration-100 hover:bg-jade-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink"
      >
        Move zone
        <ArrowRight size={16} strokeWidth={2.25} aria-hidden />
      </Link>
    </div>
  );
}
