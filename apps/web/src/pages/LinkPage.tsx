import type { LinkResponse } from '@tw/shared';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Button, buttonClass } from '../components/Button.tsx';
import { useCatches } from '../lib/catches.ts';
import { PLANE_PATH } from '../lib/format.ts';
import { becomePilot, usePilotName } from '../lib/pilot.ts';
import { markWelcomed } from '../lib/welcome.ts';

/**
 * Sign this device in as a pilot who already plays somewhere else. The code comes from "Play on
 * your phone" in the profile menu there (scanning its QR lands here with the code filled in).
 */
export function LinkPage() {
  const [params] = useSearchParams();
  const [code, setCode] = useState(params.get('code') ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const here = useCatches().length;
  const name = usePilotName();

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/pilots/link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = (await res.json().catch(() => ({}))) as LinkResponse & { error?: string };
      if (!res.ok) throw new Error(data.error ?? 'That code didn’t work.');
      becomePilot(data.pilotId, data.displayName);
      markWelcomed();
      // A fresh start as that pilot: everything (hangar, zones, home) loads for them.
      window.location.replace('/hangar');
    } catch (err) {
      setError(err instanceof TypeError ? 'Couldn’t reach Tailwind. Check your connection.' : (err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-cloud">
      <header className="flex h-14 shrink-0 items-center px-4 lg:px-8">
        <span className="flex items-center gap-2 font-mono text-xl uppercase">
          <svg viewBox="0 0 24 24" className="size-6 rotate-45 fill-ink" aria-hidden>
            <path d={PLANE_PATH} />
          </svg>
          Tailwind
        </span>
      </header>

      <main className="mx-auto w-full max-w-[440px] px-5 pb-10 pt-6">
        <h1 className="text-4xl leading-tight">Play here as you</h1>
        <p className="mt-2 text-ink-muted">
          Already playing on another device? There, open your profile menu and choose <span className="text-ink">Play on your phone</span>. Enter the code it shows.
        </p>

        <form onSubmit={onSubmit} className="mt-6">
          <label htmlFor="link-code" className="font-display text-lg font-semibold tracking-tight">
            Code
          </label>
          <input
            id="link-code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="K7P-4QX"
            autoComplete="one-time-code"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={9}
            className="tabular mt-2 h-14 w-full rounded-lg bg-white px-4 font-mono text-2xl tracking-[0.12em] outline-none ring-1 ring-inset ring-cloud-300 placeholder:text-ink-faint/50 focus:ring-2 focus:ring-ink"
          />
          {here > 0 && (
            <p className="mt-3 text-sm text-ink-muted">
              This device already plays as {name} ({here.toLocaleString()} {here === 1 ? 'catch' : 'catches'}). Continuing switches it to the pilot from your other device.
            </p>
          )}
          {error && (
            <p className="mt-3 text-sm text-tier-epic-ink" aria-live="polite">
              {error}
            </p>
          )}
          <div className="mt-6 flex items-center justify-between gap-3">
            <Link to="/" className={buttonClass('ghost')}>
              Cancel
            </Link>
            <Button type="submit" variant="dark" size="lg" loading={busy} disabled={code.replace(/[^A-Z0-9]/gi, '').length !== 6}>
              Continue
            </Button>
          </div>
        </form>
      </main>
    </div>
  );
}
