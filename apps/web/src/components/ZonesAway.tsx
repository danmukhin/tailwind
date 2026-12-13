import { useState } from 'react';
import { useZoneActions, useZones } from '../lib/zones.ts';
import { Button } from './Button.tsx';

/**
 * After you move (friends going home for break), zones placed back where you were sit outside your
 * new coverage and can't catch anything. This says so plainly and brings them home in one tap.
 */
export function ZonesAway({ className = '' }: { className?: string }) {
  const state = useZones().data;
  const { bringHome } = useZoneActions();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const away = state?.home ? state.zones.filter((z) => !z.inCoverage).length : 0;

  if (!away && !result) return null;
  if (!away && result) return <p className={`text-sm text-ink-muted ${className}`}>{result}</p>;

  const go = async () => {
    setBusy(true);
    try {
      const r = await bringHome();
      setResult(
        r.left > 0
          ? `Moved ${r.moved}. ${r.left} couldn't find a free spot nearby: move ${r.left === 1 ? 'it' : 'them'} on the map.`
          : `Moved ${r.moved === 1 ? 'it' : 'them'} home. ${r.moved === 1 ? 'It starts' : 'They start'} catching in 5 minutes.`,
      );
    } catch (err) {
      setResult(err instanceof Error ? err.message : 'Couldn’t move them. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`border-t border-cloud-200 pt-3 ${className}`}>
      <p className="font-semibold">
        {away === 1 ? 'One of your zones is' : `${away} of your zones are`} back where you used to be.
      </p>
      <p className="mt-0.5 text-sm text-ink-muted">{away === 1 ? 'It can’t' : 'They can’t'} catch anything from here until {away === 1 ? 'it moves' : 'they move'} near your new home.</p>
      {result && <p className="mt-1 text-sm text-ink-muted">{result}</p>}
      <Button size="sm" className="mt-3" onClick={go} disabled={busy}>
        {busy ? 'Moving…' : away === 1 ? 'Bring it home' : 'Bring them home'}
      </Button>
    </div>
  );
}
