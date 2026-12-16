import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { useEffect, useRef, useState } from 'react';
import { calloutText, markAlertsSeen, setAlertSettings, useAlertSettings, useCallouts, useIncoming, useSeenAlerts, type AlertSettings } from '../lib/alerts.tsx';
import { RARITY_TIERS } from '@tw/shared';
import { TIER_LABEL } from '../lib/format.ts';
import { IncomingIcon } from './IncomingIcon.tsx';
import { useReducedMotion } from '../lib/motion.ts';
import { Segmented } from './Button.tsx';
import { IncomingList } from './IncomingList.tsx';
import { HEADER_PANEL, MENU_ITEM, MenuItemLabel } from './menu.tsx';
import { PASS_BOTTOM, PASS_FOOT, PASS_TOP, PassField, Perforation } from './Pass.tsx';
import { PerksPass } from './PerkLog.tsx';

/** Under the tabs, the pass's top half loses its rounded top (the tabs sit on it). */
const PASS_TOP_UNDER_TABS = PASS_TOP.replace('rounded-t-[4px] ', '');

gsap.registerPlugin(useGSAP);

const MIN_TIER_OPTIONS: { value: AlertSettings['minTier']; label: string }[] = [
  { value: 'uncommon', label: 'Uncommon+' },
  { value: 'rare', label: 'Rare+' },
  { value: 'epic', label: 'Epic+' },
  { value: 'legendary', label: 'Legendary' },
];

/**
 * Header alerts: the app's plane sending out signal waves (it was the word "Alerts", then a bell,
 * until 2026-12-13), with the count of incoming rare planes, and a panel shaped like the profile menu's boarding
 * pass: your alert settings and what's incoming as fields, then the rarity picker and the planes on
 * their way, and turning alerts on or off.
 */
export function AlertBell() {
  const { enabled, minTier } = useAlertSettings();
  const incoming = useIncoming();
  const seen = useSeenAlerts();
  const alerts = incoming.data?.alerts ?? [];
  // Call-outs on you (record perks) are alerts too, even with rare-plane alerts off.
  const callouts = useCallouts();
  // The badge counts alerts you haven't looked at yet; opening the panel clears it.
  const count = (enabled ? alerts.filter((a) => !(a.hex in seen)).length : 0) + callouts.filter((c) => !(c.key in seen)).length;
  const seenKeys = () => [...alerts.map((a) => a.hex), ...callouts.map((c) => c.key)];
  const [open, setOpen] = useState(false);
  // Planes coming your way, or what your record perks did (2026-12-16, the user: "perk log in alerts").
  const [tab, setTab] = useState<'planes' | 'perks'>('planes');
  const rootRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  const rarest = [...RARITY_TIERS].reverse().find((t) => alerts.some((a) => a.tier === t));

  // While the panel is open, anything new in it counts as seen too.
  const alertKey = seenKeys().join('|');
  useEffect(() => {
    if (open && alertKey) markAlertsSeen(alertKey.split('|'));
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
      if (open && !reduce) gsap.from('[data-panel]', { y: -6, opacity: 0, duration: 0.2, ease: 'power2.out' });
    },
    { scope: rootRef, dependencies: [open] },
  );

  // The waves pulse when a new rare plane is on its way.
  const prev = useRef(count);
  useGSAP(
    () => {
      if (count > prev.current && !reduce) {
        gsap.fromTo('[data-wave]', { opacity: 0.15 }, { opacity: 1, duration: 0.22, stagger: 0.12, repeat: 2, yoyo: true, ease: 'power1.inOut' });
      }
      prev.current = count;
    },
    { scope: rootRef, dependencies: [count] },
  );

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => {
          if (!open) markAlertsSeen(seenKeys());
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        aria-label={enabled || count > 0 ? `Alerts, ${count} new` : 'Rare plane alerts, off'}
        className={`flex h-11 min-w-11 items-center justify-center gap-1 rounded-[3px] px-1.5 transition-[color,transform] duration-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink active:scale-95 sm:h-10 sm:min-w-10 ${open ? 'text-ink' : 'text-ink-muted'}`}
      >
        <IncomingIcon enabled={enabled} live={count > 0} className={`size-[22px] ${enabled ? '' : 'text-ink-faint'}`} />
        {/* The count in jade beside it (or OFF), in the departure-board font like the rest of the header */}
        {count > 0 ? (
          <span className="tabular font-mono text-[13px] text-jade">{count}</span>
        ) : (
          !enabled && <span className="font-mono text-[11px] uppercase tracking-[0.05em] text-ink-faint">off</span>
        )}
      </button>

      {open && (
        <div data-panel role="dialog" aria-label="Alerts" className={`${HEADER_PANEL} sm:w-[360px]`}>
          <div className="rounded-t-[4px] border border-b-0 border-cloud-300 bg-paper px-4 pt-3">
            <Segmented<'planes' | 'perks'>
              label="Show"
              size="sm"
              value={tab}
              onChange={setTab}
              options={[
                { value: 'planes', label: 'Planes' },
                { value: 'perks', label: 'Perks' },
              ]}
            />
          </div>
          {tab === 'perks' ? (
            <PerksPass passTop={PASS_TOP_UNDER_TABS} />
          ) : (
            <>
              <dl className={PASS_TOP_UNDER_TABS}>
                <PassField label="Alerts">{enabled ? 'On' : 'Off'}</PassField>
                <PassField label="Alert me for">{enabled ? MIN_TIER_OPTIONS.find((o) => o.value === minTier)?.label : '—'}</PassField>
                <PassField label="Incoming">{enabled ? alerts.length : '—'}</PassField>
                <PassField label="Rarest">{enabled && rarest ? TIER_LABEL[rarest] : '—'}</PassField>
              </dl>
              <Perforation />
              <div className={PASS_BOTTOM}>
                {/* Call-outs on you: a friend holding the Rarest record dared you (record perks). */}
                {callouts.length > 0 && (
                  <ul className="border-b border-cloud-100 px-4 pb-3 pt-2 text-sm">
                    {callouts.map((c) => (
                      <li key={c.key} className="py-1.5">
                        <span className="block font-mono text-[11px] uppercase tracking-[0.05em] text-ink-muted">Call-out · {c.by}</span>
                        {calloutText(c)}
                      </li>
                    ))}
                  </ul>
                )}
                {enabled && (
                  <div className="px-4 pb-3 pt-2">
                    <MinTierPicker />
                    <div className="mt-3">
                      <IncomingList compact onNavigate={() => setOpen(false)} />
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setAlertSettings({ enabled: !enabled })}
                  className={`${MENU_ITEM} ${enabled ? 'border-t border-cloud-100' : ''}`}
                >
                  <MenuItemLabel>{enabled ? 'Turn alerts off' : 'Turn alerts on'}</MenuItemLabel>
                </button>
                <p className={PASS_FOOT}>Shown while Tailwind is open</p>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Alerts on/off and the minimum rarity. Used in the bell panel and on your profile. */
export function AlertPreferences() {
  const { enabled } = useAlertSettings();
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
        <MinTierPicker />
      </div>
    </div>
  );
}

/** The lowest rarity you want alerts for. */
function MinTierPicker() {
  const { minTier } = useAlertSettings();
  return (
    <Segmented<AlertSettings['minTier']>
      label="Minimum rarity"
      size="sm"
      value={minTier}
      onChange={(v) => setAlertSettings({ minTier: v })}
      options={MIN_TIER_OPTIONS}
    />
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
      className="-mr-1 inline-flex h-10 shrink-0 items-center gap-2 rounded-lg px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
    >
      <span
        className={`flex h-6 w-11 items-center rounded-full p-0.5 transition-colors duration-150 ${checked ? 'bg-jade' : 'bg-cloud-300'}`}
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
