import type { ReactNode } from 'react';

/**
 * The header's drop-downs (profile, Help, Alerts) are boarding passes: labelled mono fields above a
 * perforated tear line, what you can do below it, and a one-line footer like the gate line.
 */

/** The pass's top half: a grid of fields. */
export const PASS_TOP = 'grid grid-cols-2 gap-x-4 gap-y-3 rounded-t-[4px] border border-b-0 border-cloud-300 bg-white px-4 pb-4 pt-4';
/** The pass's bottom half, under the tear line. */
export const PASS_BOTTOM = 'rounded-b-[4px] border border-t-0 border-cloud-300 bg-white';
/** The footer line at the bottom of the pass. */
export const PASS_FOOT = 'tabular border-t border-cloud-200 px-4 py-3 font-mono text-[11px] uppercase tracking-[0.05em] text-ink-muted';

/** A labelled field on the pass, like PASSENGER or GATE on a boarding pass. */
export function PassField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">{label}</dt>
      <dd className="tabular truncate font-mono text-sm uppercase text-ink">{children}</dd>
    </div>
  );
}

/** The pass's tear line: a dashed perforation with a notch bitten out of each edge. */
export function Perforation() {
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
