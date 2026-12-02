/**
 * Flight data in the departure-board font (Departure Mono), as plain text: airport codes, counts,
 * altitudes, speeds, ages and distances. A unit, if any, follows in small capitals ("38,000 FT").
 * Never for reading text; that stays in Barlow.
 */
const SIZES = {
  sm: 'text-sm',
  md: 'text-xl',
  lg: 'text-4xl',
  xl: 'text-6xl',
} as const;

export function FlightData({
  text,
  unit,
  size = 'md',
  tone = 'ink',
  className = '',
}: {
  text: string;
  unit?: string;
  size?: keyof typeof SIZES;
  /** Jade for the one figure that matters most on a page, like how many planes you can catch. */
  tone?: 'ink' | 'jade';
  className?: string;
}) {
  return (
    <span className={`inline-flex items-baseline gap-1.5 whitespace-nowrap font-mono leading-none ${SIZES[size]} ${tone === 'jade' ? 'text-jade' : ''} ${className}`}>
      {text}
      {unit && <span className="font-sans text-xs font-semibold uppercase text-ink-muted">{unit}</span>}
    </span>
  );
}
