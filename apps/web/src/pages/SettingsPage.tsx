import { ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { AlertPreferences } from '../components/AlertBell.tsx';
import { Button, buttonClass } from '../components/Button.tsx';
import { PilotNameForm } from '../components/PilotNameForm.tsx';
import { HomeSettings, PhotoEditor } from '../components/PilotParts.tsx';
import { useProfile } from '../lib/profile.ts';
import { usePageTour, useTour } from '../lib/tour.tsx';
import { SETTINGS_TOUR } from '../lib/tours.ts';
import { useZones } from '../lib/zones.ts';

/** Your name, photo, home, notifications and tutorials. Reached from the Hangar and the profile menu. */
export function SettingsPage() {
  const profile = useProfile().data;
  const zones = useZones().data;
  usePageTour('settings', SETTINGS_TOUR);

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

/** Bring back every page's walkthrough. */
function TutorialSettings() {
  const { resetAll, replay } = useTour();
  const [done, setDone] = useState(false);
  return (
    <section data-tour="settings-tutorials">
      <h2 className="text-2xl">Tutorials</h2>
      <p className="mt-1 text-ink-muted">Each page has a short walkthrough the first time you open it. The ? button at the top replays the one for the page you're on.</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          onClick={() => {
            resetAll();
            setDone(true);
          }}
        >
          Show all tutorials again
        </Button>
        <Button variant="ghost" onClick={replay}>
          Replay this one
        </Button>
        {done && (
          <span role="status" className="text-sm text-ink-muted">
            Done. They'll appear as you visit each page.
          </span>
        )}
      </div>
    </section>
  );
}
