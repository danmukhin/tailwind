import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { Bell, BellOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { setAlertSettings, useAlertSettings, useIncoming, type AlertSettings } from '../lib/alerts.tsx';
import { useReducedMotion } from '../lib/motion.ts';
import { useSpot } from '../lib/spot.tsx';
import { Segmented } from './Button.tsx';
import { IncomingList } from './IncomingList.tsx';

gsap.registerPlugin(useGSAP);

/** Header bell: count of incoming rare planes, and a panel with alert settings. */
export function AlertBell() {
  const { enabled, minTier } = useAlertSettings();
  const incoming = useIncoming();
  const { spot } = useSpot();
  const count = enabled ? (incoming.data?.alerts.length ?? 0) : 0;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !rootRef.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useGSAP(
    () => {
      if (open && !reduce) gsap.from('[data-panel]', { y: -8, opacity: 0, scale: 0.97, transformOrigin: 'top right', duration: 0.25, ease: 'power2.out' });
    },
    { scope: rootRef, dependencies: [open] },
  );

  // Wiggle the bell when the count goes up.
  const prev = useRef(count);
  useGSAP(
    () => {
      if (count > prev.current && !reduce) {
        gsap.fromTo('[data-bell]', { rotation: 0 }, { keyframes: { rotation: [-18, 14, -10, 6, 0] }, duration: 0.6, transformOrigin: '50% 10%' });
      }
      prev.current = count;
    },
    { scope: rootRef, dependencies: [count] },
  );

  const Icon = enabled ? Bell : BellOff;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={enabled ? `Rare plane alerts, ${count} incoming` : 'Rare plane alerts, off'}
        className="relative flex size-10 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-cloud-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-dark"
      >
        <span data-bell className="flex">
          <Icon size={20} strokeWidth={2.25} aria-hidden />
        </span>
        {count > 0 && (
          <span className="tabular absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-coral px-1 text-[11px] font-bold text-ink ring-2 ring-white">
            {count}
          </span>
        )}
      </button>

      {open && (
        <div
          data-panel
          role="dialog"
          aria-label="Rare plane alerts"
          className="absolute right-0 top-12 z-40 w-[min(92vw,360px)] rounded-card bg-white p-4 shadow-soft ring-1 ring-cloud-200"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-display text-lg font-semibold">Rare plane alerts</p>
              <p className="text-sm text-ink-muted">Get a heads-up when one is about to pass within 15 km of {spot.label}.</p>
            </div>
            <Switch checked={enabled} onChange={(v) => setAlertSettings({ enabled: v })} label="Alerts" />
          </div>

          <div className={`mt-4 ${enabled ? '' : 'pointer-events-none opacity-40'}`}>
            <p className="mb-2 text-sm font-medium">Alert me for</p>
            <Segmented<AlertSettings['minTier']>
              label="Minimum rarity"
              size="sm"
              value={minTier}
              onChange={(v) => setAlertSettings({ minTier: v })}
              options={[
                { value: 'uncommon', label: 'Uncommon+' },
                { value: 'rare', label: 'Rare+' },
                { value: 'epic', label: 'Epic+' },
                { value: 'legendary', label: 'Legendary' },
              ]}
            />
            <div className="mt-4">
              <IncomingList compact onNavigate={() => setOpen(false)} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-dark ${
        checked ? 'bg-coral' : 'bg-cloud-200'
      }`}
    >
      <span
        className={`absolute top-1 size-5 rounded-full bg-white shadow-soft transition-transform duration-200 ${checked ? 'translate-x-6' : 'translate-x-1'}`}
        aria-hidden
      />
    </button>
  );
}
