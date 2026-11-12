import gsap from 'gsap';
import { Delete } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { SQUAWK, type MiniGameProps } from './index.ts';

const newCode = (length: number) => Array.from({ length }, () => Math.floor(Math.random() * 8));

/**
 * Squawk. A transponder code (digits 0 to 7, like the real thing) shows for a moment; then key it
 * in. A wrong digit is a miss: the code flashes up again and you start over.
 */
export function SquawkGame({ tier, onMiss, onWin }: MiniGameProps) {
  const p = SQUAWK[tier];
  const [code] = useState(() => newCode(p.length));
  const [showing, setShowing] = useState(true);
  const [input, setInput] = useState<number[]>([]);
  const [showFor, setShowFor] = useState(p.showMs);
  const [shown, setShown] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLDivElement>(null);
  const done = useRef(false);

  // Show the code, with a bar running down, then hide it.
  useEffect(() => {
    if (!showing) return;
    const bar = timeRef.current;
    const tween = bar ? gsap.fromTo(bar, { scaleX: 1 }, { scaleX: 0, duration: showFor / 1000, ease: 'none', transformOrigin: 'left center' }) : null;
    const t = setTimeout(() => setShowing(false), showFor);
    return () => {
      clearTimeout(t);
      tween?.kill();
    };
  }, [showing, showFor, shown]);

  const press = (d: number) => {
    if (showing || done.current) return;
    const i = input.length;
    if (code[i] !== d) {
      gsap.fromTo(rootRef.current, { x: 0 }, { keyframes: { x: [-7, 6, -4, 2, 0] }, duration: 0.3, ease: 'none' });
      onMiss();
      setInput([]);
      setShowFor(Math.round(p.showMs * 0.8));
      setShown((n) => n + 1);
      setShowing(true);
      return;
    }
    const next = [...input, d];
    setInput(next);
    if (next.length === code.length) {
      done.current = true;
      onWin();
    }
  };

  const pressRef = useRef(press);
  pressRef.current = press;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-7]$/.test(e.key)) {
        e.preventDefault();
        pressRef.current(Number(e.key));
      } else if (e.key === 'Backspace') setInput((v) => v.slice(0, -1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div ref={rootRef} className="flex size-full flex-col p-4">
      <p className="text-xs font-medium text-ink-muted">{showing ? 'Remember this code' : 'Key it in'}</p>
      <div className="mt-1 flex justify-center gap-2" aria-live="polite">
        {code.map((digit, i) => (
          <span
            key={i}
            className={`tabular flex h-14 w-11 items-center justify-center rounded-md font-display text-4xl font-semibold ${
              showing ? 'bg-ink text-white' : input[i] != null ? 'bg-white text-ink ring-2 ring-inset ring-ink' : 'bg-cloud-100 text-ink-faint'
            }`}
          >
            {showing ? digit : (input[i] ?? '·')}
          </span>
        ))}
      </div>
      <div className="mx-auto mt-2 h-1 w-40 overflow-hidden rounded-sm bg-cloud-200" aria-hidden>
        <div ref={timeRef} className={`h-full origin-left bg-ink/40 ${showing ? '' : 'opacity-0'}`} />
      </div>

      <div className="mt-auto grid grid-cols-4 gap-2">
        {Array.from({ length: 8 }, (_, d) => (
          <button
            key={d}
            type="button"
            disabled={showing}
            onClick={() => press(d)}
            className="tabular h-12 rounded-md bg-white font-display text-2xl font-semibold ring-1 ring-inset ring-cloud-300 transition-colors hover:ring-ink active:bg-cloud-100 disabled:text-ink-faint disabled:hover:ring-cloud-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-dark"
          >
            {d}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setInput((v) => v.slice(0, -1))}
        disabled={showing || input.length === 0}
        className="mt-2 flex h-9 items-center justify-center gap-1 rounded-md text-sm font-medium text-ink-muted hover:text-ink disabled:opacity-40"
      >
        <Delete size={16} aria-hidden /> Undo digit
      </button>
    </div>
  );
}
