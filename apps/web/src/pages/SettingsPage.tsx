import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';
import { AlertPreferences, Switch } from '../components/AlertBell.tsx';
import { buttonClass, Segmented } from '../components/Button.tsx';
import { PilotNameForm } from '../components/PilotNameForm.tsx';
import { HomeSettings, PhotoEditor } from '../components/PilotParts.tsx';
import { setSoundOn, useSoundOn } from '../lib/catchSound.ts';
import { hapticsSupported, iosHaptics, setHapticsOn, useHapticsOn } from '../lib/haptics.ts';
import { useProfile } from '../lib/profile.ts';
import { useZones } from '../lib/zones.ts';
import { RADAR_SKINS, radarSkinUnlocked } from '@tw/shared';
import { Lock } from 'lucide-react';
import { usePilot } from '../lib/catches.ts';
import { RADAR_SKIN_NAME, scopePalette, setRadarSkin, useRadarSkin } from '../lib/radarSkin.ts';
import { setTheme, useDarkTheme, useThemeChoice, type ThemeChoice } from '../lib/theme.ts';

/** Your name, photo, home, notifications, sound and tutorials. Reached from the Hangar and the profile menu. */
export function SettingsPage() {
  const profile = useProfile().data;
  const zones = useZones().data;

  return (
    <div className="h-full overflow-y-auto">
      <div className="page">
        <Link to="/hangar" className={buttonClass('ghost', 'sm', '-ml-3')}>
          <ArrowLeft size={16} strokeWidth={2} aria-hidden /> Hangar
        </Link>
        <h1 className="mt-3 text-5xl leading-none">Settings</h1>
        <div className="mt-10 grid max-w-2xl gap-10">
          <section>
            <p className="font-display text-lg font-semibold tracking-tight">Photo</p>
            <p className="mb-3 text-sm text-ink-muted">Shown on your pilot’s licence and on the leaderboard.</p>
            <PhotoEditor src={profile?.avatar ?? null} />
          </section>
          <div data-tour="settings-name">
            <PilotNameForm />
          </div>
          <div data-tour="settings-home">
            <HomeSettings homeChangeAt={zones?.homeChangeAt ?? null} />
          </div>
          <div data-tour="settings-alerts">
            <AlertPreferences />
          </div>
          <ThemeSettings />
          <RadarSkinSettings />
          <SoundSettings />
          <VibrationSettings />
          <DeviceSettings />
          <TutorialSettings />
        </div>
      </div>
    </div>
  );
}

/** Light or dark theme, or follow the device (lib/theme.ts). */
function ThemeSettings() {
  const choice = useThemeChoice();
  return (
    <section>
      <p className="font-display text-lg font-semibold tracking-tight">Theme</p>
      <p className="mb-3 text-sm text-ink-muted">Light, dark, or whatever this device is set to. Kept on this device.</p>
      <Segmented<ThemeChoice>
        label="Theme"
        value={choice}
        onChange={setTheme}
        options={[
          { value: 'system', label: 'Device' },
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
        ]}
      />
    </section>
  );
}

/** Radar skins, unlocked by level (levels.ts): a little scope for each, locked ones show their level. */
function RadarSkinSettings() {
  const { level } = usePilot();
  const current = useRadarSkin();
  const dark = useDarkTheme();
  return (
    <section>
      <p className="font-display text-lg font-semibold tracking-tight">Radar</p>
      <p className="mb-3 text-sm text-ink-muted">How the radar on the Radar page looks. More skins unlock as you rank up.</p>
      <div role="radiogroup" aria-label="Radar skin" className="flex flex-wrap gap-5">
        {RADAR_SKINS.map(([at, skin]) => {
          const open = radarSkinUnlocked(skin, level);
          const on = current === skin;
          const p = scopePalette(skin, dark);
          return (
            <button
              key={skin}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={!open}
              onClick={() => setRadarSkin(skin)}
              aria-label={open ? RADAR_SKIN_NAME[skin] : `${RADAR_SKIN_NAME[skin]}, unlocks at level ${at}`}
              className="group flex w-[76px] flex-col items-center gap-2 rounded-[3px] focus-visible:outline-none disabled:cursor-not-allowed"
            >
              <span className={`relative block size-16 rounded-full ${on ? 'ring-2 ring-ink ring-offset-2 ring-offset-cloud' : 'group-hover:ring-1 group-hover:ring-ink-faint group-hover:ring-offset-2 group-hover:ring-offset-cloud'} group-focus-visible:ring-2 group-focus-visible:ring-jade-dark group-focus-visible:ring-offset-2`}>
                <svg viewBox="-34 -34 68 68" className={`size-full ${open ? '' : 'opacity-40 grayscale'}`} aria-hidden>
                  <circle r="32" fill={p.bg} stroke={p.line} strokeWidth="1.2" />
                  <circle r="21" fill="none" stroke={p.line} strokeWidth="1" />
                  <circle r="10.5" fill="none" stroke={p.line} strokeWidth="1" />
                  <path d="M0 0 L0 -32 A32 32 0 0 0 -22.6 -22.6 Z" fill={p.accent} fillOpacity="0.35" />
                  <line x1="0" y1="0" x2="0" y2="-32" stroke={p.accent} strokeWidth="1.2" />
                  <circle cx="13" cy="9" r="7" fill={p.accent} fillOpacity="0.15" stroke={p.accent} strokeWidth="1" />
                  <circle r="2" fill={p.ink} />
                </svg>
                {!open && <Lock size={16} strokeWidth={2.25} className="absolute inset-0 m-auto text-ink" aria-hidden />}
              </span>
              <span className="text-center text-sm leading-tight">
                {RADAR_SKIN_NAME[skin]}
                {!open && <span className="block font-mono text-[10px] uppercase tracking-wide text-ink-faint">Level {at}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Catch sounds on or off (also the speaker button in the catch window). */
function SoundSettings() {
  const on = useSoundOn();
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <p className="font-display text-lg font-semibold">Sounds</p>
        <p className="text-sm text-ink-muted">Sound effects in the catch games, and pings, a whoosh and a chime when you catch a plane.</p>
      </div>
      <Switch checked={on} onChange={setSoundOn} label="Sounds" />
    </div>
  );
}

/** Vibration in the catch games and when you catch a plane (phones). */
function VibrationSettings() {
  const on = useHapticsOn();
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <p className="font-display text-lg font-semibold">Vibration</p>
        <p className="text-sm text-ink-muted">
          {iosHaptics
            ? 'A light tick when you tap in the catch games (iPhone allows only that). Needs System Haptics on in iOS Settings > Sounds & Haptics.'
            : hapticsSupported
            ? 'Little buzzes in the catch games, and a thump when you catch a plane. Works with sound off.'
            : 'Little buzzes in the catch games and when you catch a plane, on phones. This device can’t vibrate.'}
        </p>
      </div>
      <Switch checked={on} onChange={setHapticsOn} label="Vibration" />
    </div>
  );
}

/** Playing on more than one device: same pilot, same catches. */
function DeviceSettings() {
  return (
    <section>
      <h2 className="text-2xl">Other devices</h2>
      <p className="mt-1 text-ink-muted">
        To play as you on your phone, choose Play on your phone in the profile menu and scan the code. Got a code from another device? Enter it here.
      </p>
      <Link to="/link" className={buttonClass('secondary', 'md', 'mt-3')}>
        Enter a code
      </Link>
    </section>
  );
}

/** The first-visit welcome, again. */
function TutorialSettings() {
  return (
    <section>
      <h2 className="text-2xl">Welcome guide</h2>
      <p className="mt-1 text-ink-muted">The short intro from your first visit: planes, zones, a practice catch and collecting.</p>
      <Link to="/welcome" className={buttonClass('secondary', 'md', 'mt-3')}>
        Replay the welcome
      </Link>
    </section>
  );
}
