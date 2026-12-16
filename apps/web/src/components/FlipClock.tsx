import { useEffect, useState, type AnimationEventHandler } from 'react';

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Minutes and seconds on split-flap cards; each digit flips over when it changes. `null` shows dashes.
 * `word` (four letters) flips the cards to a word instead, like a departure board's status: the
 * countdown shows HERE when the plane reaches your zone rather than sitting at 00:00 (2026-12-13).
 */
export function FlipClock({ seconds, label, word }: { seconds: number | null; label: string; word?: string }) {
  const s = seconds == null ? null : Math.max(0, Math.round(seconds));
  const text = word
    ? `${word.slice(0, 2)}:${word.slice(2, 4)}`.toUpperCase()
    : s == null
      ? '--:--'
      : `${String(Math.min(99, Math.floor(s / 60))).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  return (
    <div role="timer" aria-label={label} className="flex items-center gap-1.5">
      {text.split('').map((ch, i) =>
        ch === ':' ? (
          // No colon while the cards spell a word (the cards keep their keys, so they still flip).
          !word && (
            <span key={i} className="px-0.5 font-mono text-4xl text-jade-night dark:text-jade-light" aria-hidden>
              :
            </span>
          )
        ) : (
          <FlipDigit key={i} value={ch} />
        ),
      )}
    </div>
  );
}

function FlipDigit({ value }: { value: string }) {
  const [prev, setPrev] = useState(value);
  const flipping = prev !== value && !reducedMotion();
  // Settle on the new digit even if the animation never runs (tab hidden, motion reduced).
  useEffect(() => {
    if (prev === value) return;
    const t = setTimeout(() => setPrev(value), 600);
    return () => clearTimeout(t);
  }, [prev, value]);

  return (
    <span className="relative inline-block h-[68px] w-[50px] font-mono text-4xl text-white [perspective:320px]" aria-hidden>
      <Half top value={value} />
      <Half value={flipping ? prev : value} />
      {flipping && (
        <>
          <Half key={`t${prev}${value}`} top value={prev} className="flip-top" />
          <Half key={`b${prev}${value}`} value={value} className="flip-bottom" onAnimationEnd={() => setPrev(value)} />
        </>
      )}
    </span>
  );
}

/** One half of a card: the full-height digit, clipped to its top or bottom half (1px gap between). */
function Half({
  top = false,
  value,
  className = '',
  onAnimationEnd,
}: {
  top?: boolean;
  value: string;
  className?: string;
  onAnimationEnd?: AnimationEventHandler;
}) {
  return (
    <span
      onAnimationEnd={onAnimationEnd}
      className={`absolute inset-x-0 h-[calc(50%-0.5px)] overflow-hidden bg-jade-night [backface-visibility:hidden] ${
        top ? 'top-0 origin-bottom rounded-t-md' : 'bottom-0 origin-top rounded-b-md'
      } ${className}`}
    >
      <span className={`absolute inset-x-0 flex h-[68px] items-center justify-center leading-none ${top ? 'top-0' : 'bottom-0'}`}>{value}</span>
    </span>
  );
}
