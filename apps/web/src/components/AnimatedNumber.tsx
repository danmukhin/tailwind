import gsap from 'gsap';
import { useEffect, useRef } from 'react';

/** Counts up from the previous value to the new one. Renders the final value without motion. */
export function AnimatedNumber({ value, duration = 1, className = '' }: { value: number; duration?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.textContent = value.toLocaleString();
      shown.current = value;
      return;
    }
    const counter = { v: shown.current };
    const tween = gsap.to(counter, {
      v: value,
      duration,
      ease: 'power2.out',
      onUpdate: () => {
        el.textContent = Math.round(counter.v).toLocaleString();
      },
      onComplete: () => {
        el.textContent = value.toLocaleString();
        shown.current = value;
      },
    });
    return () => {
      tween.kill();
      shown.current = Math.round(counter.v);
    };
  }, [value, duration]);

  return (
    <span ref={ref} className={`tabular ${className}`}>
      {value.toLocaleString()}
    </span>
  );
}
