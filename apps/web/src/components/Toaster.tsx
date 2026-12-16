import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { X } from 'lucide-react';
import type { ComponentType, CSSProperties } from 'react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { JADE, themeColor } from '../lib/format.ts';
import { useReducedMotion } from '../lib/motion.ts';
import { Button } from './Button.tsx';

gsap.registerPlugin(useGSAP);

export interface ToastInput {
  /** Same id replaces/ignores a duplicate (e.g. one toast per plane). */
  id: string;
  title: string;
  body?: ReactNode;
  icon?: ComponentType<{ size?: number; strokeWidth?: number; className?: string; style?: CSSProperties }>;
  /** Accent color for the icon tile and countdown bar. */
  accent?: string;
  action?: { label: string; onClick: () => void };
  durationMs?: number;
}

interface Toast extends ToastInput {
  createdAt: number;
}

const ToastContext = createContext<{ show: (t: ToastInput) => void; dismiss: (id: string) => void } | null>(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}

const MAX_VISIBLE = 3;
/** Phones show only the newest toast, so they never stack up over the page (2026-12-13). */
const WIDE = '(min-width: 640px)';

function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const mq = window.matchMedia(WIDE);
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  // The welcome is a quiet, full-screen guide: no alerts of any kind while it's open.
  const quiet = useLocation().pathname === '/welcome';
  const quietRef = useRef(quiet);
  quietRef.current = quiet;
  useEffect(() => {
    if (quiet) setToasts([]);
  }, [quiet]);

  const dismiss = useCallback((id: string) => setToasts((all) => all.filter((t) => t.id !== id)), []);
  const show = useCallback((t: ToastInput) => {
    if (quietRef.current) return;
    setToasts((all) => (all.some((x) => x.id === t.id) ? all : [...all, { ...t, createdAt: Date.now() }].slice(-MAX_VISIBLE)));
  }, []);
  const value = useMemo(() => ({ show, dismiss }), [show, dismiss]);
  const wide = useWide();
  const visible = wide ? toasts : toasts.slice(-1);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        role="region"
        aria-label="Notifications"
        data-toaster
        className="pointer-events-none fixed inset-x-3 top-[calc(4rem+env(safe-area-inset-top))] z-40 flex flex-col items-end gap-2 sm:inset-x-auto sm:bottom-5 sm:right-5 sm:top-auto sm:w-[380px]"
      >
        {visible.map((t) => (
          <ToastCard key={t.id} toast={t} fromTop={!wide} onDismiss={() => dismiss(t.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/** Phones get toasts at the top, like the phone's own banners (2026-12-13), so they drop in from above. */
function ToastCard({ toast, onDismiss, fromTop }: { toast: Toast; onDismiss: () => void; fromTop: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const timer = useRef<gsap.core.Tween | null>(null);
  const Icon = toast.icon;
  const accent = themeColor(toast.accent ?? JADE);
  // Phones: a top banner covers the page's heading, so it leaves sooner.
  const duration = (toast.durationMs ?? 12_000) * (fromTop ? 0.7 : 1);
  const touchX = useRef<number | null>(null);
  const touchY = useRef<number | null>(null);

  const { contextSafe } = useGSAP(
    () => {
      // Slide up from below with a little overshoot, then run the countdown bar.
      if (!reduce) gsap.from(ref.current, { y: fromTop ? -28 : 40, opacity: 0, scale: 0.96, duration: fromTop ? 0.32 : 0.45, ease: 'back.out(1.6)' });
      timer.current = gsap.fromTo(
        barRef.current,
        { scaleX: 1 },
        { scaleX: 0, transformOrigin: 'left center', duration: duration / 1000, ease: 'none', onComplete: () => close() },
      );
    },
    { scope: ref },
  );

  const close = contextSafe(() => {
    timer.current?.kill();
    if (reduce) return onDismiss();
    gsap.to(ref.current, { ...(fromTop ? { y: -24 } : { x: 40 }), opacity: 0, height: 0, marginTop: 0, duration: 0.22, ease: 'power2.in', onComplete: onDismiss });
  });

  return (
    <div
      ref={ref}
      role="status"
      aria-live="polite"
      onMouseEnter={() => timer.current?.pause()}
      onMouseLeave={() => timer.current?.resume()}
      onFocus={() => timer.current?.pause()}
      onBlur={() => timer.current?.resume()}
      // Phones: swipe it sideways or up to dismiss.
      onTouchStart={(e) => {
        touchX.current = e.touches[0]?.clientX ?? null;
        touchY.current = e.touches[0]?.clientY ?? null;
      }}
      onTouchEnd={(e) => {
        const dx = (e.changedTouches[0]?.clientX ?? 0) - (touchX.current ?? 0);
        const dy = (e.changedTouches[0]?.clientY ?? 0) - (touchY.current ?? 0);
        if (touchX.current != null && (Math.abs(dx) > 60 || (fromTop && dy < -30))) close();
        touchX.current = null;
      }}
      className="pointer-events-auto relative w-full overflow-hidden rounded-card bg-paper shadow-float"
    >
      <div className="flex gap-2.5 px-3 py-2.5 sm:gap-3 sm:p-4">
        {Icon && <Icon size={20} strokeWidth={2} className="mt-0.5 shrink-0" style={{ color: accent }} aria-hidden />}
        <div className="min-w-0 flex-1">
          <p className="font-display text-base font-semibold leading-snug sm:text-lg">{toast.title}</p>
          {toast.body && <div className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-ink-muted sm:line-clamp-none sm:leading-normal sm:text-sm">{toast.body}</div>}
          {toast.action && (
            <Button
              size="sm"
              className="mt-2 !h-7 sm:mt-3 sm:!h-8"
              onClick={() => {
                toast.action!.onClick();
                close();
              }}
            >
              {toast.action.label}
            </Button>
          )}
        </div>
        <Button variant="ghost" size="sm" icon={X} onClick={close} aria-label="Dismiss" className="!h-7 !px-1.5" />
      </div>
      <div ref={barRef} className="absolute inset-x-0 bottom-0 h-0.5" style={{ backgroundColor: accent }} aria-hidden />
    </div>
  );
}
