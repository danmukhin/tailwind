import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { Bell, BellOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { markAlertsSeen, setAlertSettings, useAlertSettings, useIncoming, useSeenAlerts, type AlertSettings } from '../lib/alerts.tsx';
import { useReducedMotion } from '../lib/motion.ts';
import { Segmented } from './Button.tsx';
import { IncomingList } from './IncomingList.tsx';

gsap.registerPlugin(useGSAP);

/** Header bell: count of incoming rare planes, and a panel with alert settings. */
export function AlertBell() {
  const { enabled } = useAlertSettings();
  const incoming = useIncoming();
  const seen = useSeenAlerts();
  const alerts = incoming.data?.alerts ?? [];
  // The badge counts alerts you haven't looked at yet; opening the panel clears it.
  const count = enabled ? alerts.filter((a) => !(a.hex in seen)).length : 0;
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  // While the panel is open, anything new in it counts as seen too.
  const alertKey = alerts.map((a) => a.hex).join();
  useEffect(() => {
    if (open && alertKey) markAlertsSeen(alertKey.split(','));
  }, [open, alertKey]);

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
        onClick={() => {
          if (!open) markAlertsSeen(alerts.map((a) => a.hex));
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        aria-label={enabled ? `Rare plane alerts, ${count} incoming` : 'Rare plane alerts, off'}
        className="relative flex size-10 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-cloud-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-dark"
      >
        <span data-bell className="flex">
          <Icon size={20} strokeWidth={2} aria-hidden />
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
          className="absolute right-0 top-12 z-40 w-[min(92vw,360px)] rounded-card bg-white p-4 shadow-float"
        >
          <AlertPreferences />
          <div className={`mt-4 ${enabled ? '' : 'hidden'}`}>
            <IncomingList compact onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
}

/** Alerts on/off and the minimum rarity. Used in the bell panel and on your profile. */
export function AlertPreferences() {
  const { enabled, minTier } = useAlertSettings();
  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-display text-lg font-semibold">Rare plane alerts</p>
          <p className="text-sm text-ink-muted">A heads-up when a rare plane is about to fly through one of your zones.</p>
        </div>
        <Switch checked={enabled} onChange={(v) => setAlertSettings({ enabled: v })} label="Rare plane alerts" />
      </div>
      <div className={`mt-4 ${enabled ? '' : 'pointer-events-none opacity-40'}`} aria-disabled={!enabled}>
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
      </div>
    </div>
  );
}

/**
 * On/off switch. The track is a fixed 44×24 box with the knob laid out by flexbox (so it can't
 * drift with text alignment), inside a 40px-tall hit area that matches the buttons around it.
 */
export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="-mr-1 inline-flex h-10 shrink-0 items-center gap-2 rounded-lg px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-dark"
    >
      <span
        className={`flex h-6 w-11 items-center rounded-full p-0.5 transition-colors duration-150 ${checked ? 'bg-coral' : 'bg-cloud-300'}`}
        aria-hidden
      >
        <span
          className={`size-5 rounded-full bg-white shadow-[0_1px_2px_rgb(30_42_74/0.25)] transition-transform duration-150 ${checked ? 'translate-x-5' : 'translate-x-0'}`}
        />
      </span>
      <span className={`w-6 text-left text-sm font-medium ${checked ? 'text-ink' : 'text-ink-muted'}`} aria-hidden>
        {checked ? 'On' : 'Off'}
      </span>
    </button>
  );
}
