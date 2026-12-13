import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';
import { AlertPreferences, Switch } from '../components/AlertBell.tsx';
import { buttonClass } from '../components/Button.tsx';
import { PilotNameForm } from '../components/PilotNameForm.tsx';
import { HomeSettings, PhotoEditor } from '../components/PilotParts.tsx';
import { setSoundOn, useSoundOn } from '../lib/catchSound.ts';
import { hapticsSupported, iosHaptics, setHapticsOn, useHapticsOn } from '../lib/haptics.ts';
import { useProfile } from '../lib/profile.ts';
import { useZones } from '../lib/zones.ts';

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
          <SoundSettings />
          <VibrationSettings />
          <DeviceSettings />
          <TutorialSettings />
        </div>
      </div>
    </div>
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
