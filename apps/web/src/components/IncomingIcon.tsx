import type { CSSProperties } from 'react';

/**
 * The alerts icon, "Calling in" (picked 2026-12-13 from six custom options, replacing a bell): a
 * beacon sending signal out both ways, like a radio call. `live`: the beacon goes jade and pulses (a
 * rare plane is on its way). `enabled` false: no beacon, just the waves (alerts are off). Takes
 * `size` and `style` like a lucide icon, so the alert toasts can use it too.
 */
export function IncomingIcon({
  enabled = true,
  live = false,
  size,
  className = '',
  style,
}: {
  enabled?: boolean;
  live?: boolean;
  size?: number;
  strokeWidth?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} style={style} aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
        <path data-wave d="M8.3 8.3a5.2 5.2 0 0 0 0 7.4M15.7 8.3a5.2 5.2 0 0 1 0 7.4" />
        <path data-wave d="M5.2 5.2a9.6 9.6 0 0 0 0 13.6M18.8 5.2a9.6 9.6 0 0 1 0 13.6" />
      </g>
      {enabled && <circle cx="12" cy="12" r="2.3" fill="currentColor" className={live ? 'text-jade motion-safe:animate-pulse' : ''} />}
    </svg>
  );
}
