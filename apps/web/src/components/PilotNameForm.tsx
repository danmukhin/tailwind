import { useState, type FormEvent } from 'react';
import { savePilotName, usePilotName } from '../lib/pilot.ts';
import { Button } from './Button.tsx';

/** Change the name other pilots see on the leaderboard. */
export function PilotNameForm() {
  const name = usePilotName();
  const [draft, setDraft] = useState(name);
  const [status, setStatus] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setStatus('Saving…');
    const err = await savePilotName(draft);
    setStatus(err ?? 'Saved.');
  };

  return (
    <form onSubmit={onSubmit}>
      <label htmlFor="pilot-name" className="font-display text-lg font-semibold tracking-tight">
        Pilot name
      </label>
      <p className="text-sm text-ink-muted">Shown to other pilots on the leaderboard.</p>
      <div className="mt-2 flex max-w-sm gap-2">
        <input
          id="pilot-name"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={24}
          className="h-10 min-w-0 flex-1 rounded-lg bg-white px-3 outline-none ring-1 ring-inset ring-cloud-300 focus:ring-2 focus:ring-coral-dark"
        />
        <Button type="submit" variant="dark" loading={status === 'Saving…'} disabled={draft.trim() === name}>
          Save
        </Button>
      </div>
      {status && status !== 'Saving…' && (
        <p className="mt-2 text-sm text-ink-muted" aria-live="polite">
          {status}
        </p>
      )}
    </form>
  );
}
