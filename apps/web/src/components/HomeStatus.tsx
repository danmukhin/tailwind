import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useSpot } from '../lib/spot.tsx';

/** Where home comes from: your device location, or a spot you picked on the map. */
export function HomeStatus({ className = '', actions = true }: { className?: string; actions?: boolean }) {
  const { spot, status, locate, locError } = useSpot();
  const link = 'font-medium text-ink underline decoration-cloud-300 underline-offset-4 hover:decoration-ink';
  let text: ReactNode;
  if (status === 'locating' && !spot) text = 'Finding your location…';
  else if (spot?.source === 'gps') text = 'Using your current location';
  else if (spot?.source === 'map' && !actions) text = 'Home picked on the map';
  else if (!spot && !actions) text = 'No home set yet';
  else if (spot?.source === 'map') {
    text = (
      <>
        Home picked on the map.{' '}
        <button type="button" onClick={() => void locate()} className={link}>
          Use my location
        </button>
        {locError && <span className="mt-1 block text-sm text-ink">{locError}</span>}
      </>
    );
  } else {
    text = (
      <>
        {locError ?? 'Location is off.'}{' '}
        <button type="button" onClick={() => void locate()} className={link}>
          Try again
        </button>{' '}
        or{' '}
        <Link to="/map?home=pick" className={link}>
          pick your home on the map
        </Link>
      </>
    );
  }
  return (
    <p className={`flex items-center gap-2 text-ink-muted ${className}`}>
      <span className={`size-2 shrink-0 rounded-full ${spot ? 'bg-ink' : 'bg-cloud-300'}`} aria-hidden />
      <span>{text}</span>
    </p>
  );
}
