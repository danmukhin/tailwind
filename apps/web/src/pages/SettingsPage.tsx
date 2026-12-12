import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';
import { AlertPreferences } from '../components/AlertBell.tsx';
import { buttonClass } from '../components/Button.tsx';
import { PilotNameForm } from '../components/PilotNameForm.tsx';
import { HomeSettings, PhotoEditor } from '../components/PilotParts.tsx';
import { useProfile } from '../lib/profile.ts';
import { useZones } from '../lib/zones.ts';

/** Your name, photo, home, notifications and tutorials. Reached from the Hangar and the profile menu. */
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
          <TutorialSettings />
        </div>
      </div>
    </div>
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
