import gsap from 'gsap';
import { useEffect, useRef } from 'react';
import { DANGER, JADE } from '../../lib/format.ts';
import { darkenCanvas, isDarkTheme } from '../../lib/gameDark.ts';
import { gamePace } from '../../lib/gamePace.ts';
import { useReducedMotion } from '../../lib/motion.ts';
import type { MiniGameProps } from '../index.ts';
import { H, setLevel, W, type CanvasGameDef, type GameApi } from './kit.ts';

/**
 * Runs a canvas minigame (kit.ts) in the game panel: the scene scaled to fit, sharp on any screen,
 * pointer and keyboard input in scene units, the status line and progress meter under it, and the
 * host's onMiss / onWin. Wobbled games play at a higher level with their own twist (kit.ts) and run
 * faster through gamePace(), like every other game.
 */
export function CanvasGame<S>({ def, tier, wobbled, onMiss, onWin }: MiniGameProps & { def: CanvasGameDef<S> }) {
  const reduced = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const meterRef = useRef<HTMLDivElement>(null);
  const cb = useRef({ onMiss, onWin });
  cb.current = { onMiss, onWin };
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  /** The running game, for the input handlers. */
  const live = useRef<{ s: S; api: GameApi; done: boolean } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const box = boxRef.current!;
    const g = canvas.getContext('2d')!;
    // Dark theme: every colour the game draws goes through the dark palette (lib/gameDark.ts).
    if (isDarkTheme()) darkenCanvas(g);
    let scale = 1;
    // Fit the 320 x 220 scene in the panel, as big as it goes, drawn at the screen's pixel density.
    const fit = () => {
      const r = box.getBoundingClientRect();
      const k = Math.max(0.1, Math.min(r.width / W, r.height / H));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.style.width = `${W * k}px`;
      canvas.style.height = `${H * k}px`;
      canvas.width = Math.round(W * k * dpr);
      canvas.height = Math.round(H * k * dpr);
      scale = k * dpr;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);

    setLevel(tier, wobbled);
    let note: { text: string; bad: boolean; at: number } | null = null;
    let now = 0;
    const api: GameApi = {
      held: false,
      miss(why) {
        if (run.done) return;
        note = { text: why, bad: true, at: now };
        if (!reducedRef.current) gsap.fromTo(rootRef.current, { x: 0 }, { keyframes: { x: [-7, 6, -4, 2, 0] }, duration: 0.3, ease: 'none' });
        cb.current.onMiss();
      },
      fail(why) {
        if (run.done) return;
        for (let k = 0; k < 3; k++) api.miss(why);
        run.done = true;
      },
      win() {
        if (run.done) return;
        run.done = true;
        note = null;
        gsap.fromTo(meterRef.current, { opacity: 0.4 }, { opacity: 1, duration: 0.12, yoyo: true, repeat: 3 });
        cb.current.onWin();
      },
      note(text, bad = false) {
        note = { text, bad, at: now };
      },
    };
    const run = { s: def.init(), api, done: false };
    live.current = run;

    const tick = (_time: number, deltaMs: number) => {
      const dt = Math.min(0.05, deltaMs / 1000) * gamePace();
      now += dt;
      setLevel(tier, wobbled);
      if (!run.done) def.step(run.s, dt, api);
      g.setTransform(scale, 0, 0, scale, 0, 0);
      g.clearRect(0, 0, W, H);
      def.draw(g, run.s);
      const st = statusRef.current;
      if (st) {
        const n = !run.done && note && now - note.at < 1.3 ? note : null;
        const text = n ? n.text : def.status(run.s);
        if (st.textContent !== text) st.textContent = text;
        st.style.color = n ? (n.bad ? DANGER : JADE) : '';
      }
      if (meterRef.current) meterRef.current.style.transform = `scaleX(${Math.min(1, Math.max(0, def.progress(run.s)))})`;
    };
    gsap.ticker.add(tick);
    const root = rootRef.current;
    const meter = meterRef.current;
    return () => {
      gsap.ticker.remove(tick);
      ro.disconnect();
      gsap.killTweensOf([root, meter]);
      live.current = null;
    };
  }, [def, tier, wobbled]);

  /** A pointer or key press in scene units. */
  const at = (clientX: number, clientY: number) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: ((clientX - r.left) / r.width) * W, y: ((clientY - r.top) / r.height) * H };
  };
  const press = (x: number, y: number) => {
    const run = live.current;
    if (!run || run.done) return;
    run.api.held = true;
    def.down?.(run.s, x, y, run.api);
  };
  const release = (x: number, y: number) => {
    const run = live.current;
    if (!run || !run.api.held) return;
    run.api.held = false;
    if (!run.done) def.up?.(run.s, x, y, run.api);
  };

  // Keyboard: Space (or Enter) presses where the game says; number keys for games with spots.
  useEffect(() => {
    let keyDown = false;
    const down = (e: KeyboardEvent) => {
      if ((e.key === ' ' || e.key === 'Enter') && def.keyAt) {
        e.preventDefault();
        if (keyDown) return;
        keyDown = true;
        press(def.keyAt.x, def.keyAt.y);
      } else if (def.numberKeys && /^[1-9]$/.test(e.key)) {
        const p = def.numberKeys[Number(e.key) - 1];
        if (!p) return;
        e.preventDefault();
        press(p.x, p.y);
        release(p.x, p.y);
      }
    };
    const up = (e: KeyboardEvent) => {
      if ((e.key === ' ' || e.key === 'Enter') && def.keyAt && keyDown) {
        keyDown = false;
        release(def.keyAt.x, def.keyAt.y);
      }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
    // press/release only read refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [def]);

  return (
    <div ref={rootRef} className="flex size-full flex-col p-4">
      <div
        ref={boxRef}
        role="group"
        tabIndex={0}
        aria-label={def.label}
        className="relative flex min-h-0 flex-1 touch-none select-none items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const p = at(e.clientX, e.clientY);
          press(p.x, p.y);
        }}
        onPointerMove={(e) => {
          const run = live.current;
          if (!run || run.done) return;
          const p = at(e.clientX, e.clientY);
          def.move?.(run.s, p.x, p.y, run.api);
        }}
        onPointerUp={(e) => {
          const p = at(e.clientX, e.clientY);
          release(p.x, p.y);
        }}
        onPointerCancel={(e) => {
          const p = at(e.clientX, e.clientY);
          release(p.x, p.y);
        }}
      >
        <canvas ref={canvasRef} className="block rounded-md" aria-hidden />
      </div>
      <div className="mt-3">
        <div className="flex items-baseline justify-end">
          {/* Written by the game loop. */}
          <p ref={statusRef} className="tabular font-mono text-xs text-ink-muted" aria-live="polite" />
        </div>
        <div className="mt-1 h-2.5 overflow-hidden rounded-sm bg-cloud-200">
          <div ref={meterRef} className="h-full origin-left bg-jade-dark" style={{ transform: 'scaleX(0)' }} />
        </div>
      </div>
    </div>
  );
}
