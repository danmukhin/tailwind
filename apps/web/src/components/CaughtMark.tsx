import { Check } from 'lucide-react';

/** The colour that means "you caught this today", everywhere a plane is shown. */
export const CAUGHT = '#0C6354';

/** A small green tag: "✓ Caught today". */
export function CaughtTag({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-[3px] bg-caught px-1.5 py-0.5 text-xs font-semibold leading-none text-white ${className}`}>
      <Check size={12} strokeWidth={3} aria-hidden />
      Caught today
    </span>
  );
}

/** A tick in the corner of a plane photo or thumbnail. Put it inside a `relative` box. */
export function CaughtCorner({ large = false }: { large?: boolean }) {
  return (
    <span
      className={`absolute right-1 top-1 flex items-center justify-center rounded-[3px] bg-caught text-white ring-2 ring-white ${large ? 'gap-1 px-2 py-1 text-sm font-semibold' : 'size-5'}`}
      title="Caught today"
    >
      <Check size={large ? 15 : 13} strokeWidth={3} aria-hidden />
      {large ? 'Caught today' : <span className="sr-only">Caught today</span>}
    </span>
  );
}
