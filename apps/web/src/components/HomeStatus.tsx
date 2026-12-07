import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useSpot, WAITING_HINT } from '../lib/spot.tsx';
import { buttonClass } from './Button.tsx';

/** Where home comes from: your device location, or a spot you picked on the map. */
export function HomeStatus({ className = '', actions = true }: { className?: string; actions?: boolean }) {
  const { spot, status, slow, locate, locError } = useSpot();
  let text: ReactNode;
  let buttons: ReactNode = null;
  if (status === 'locating' && !spot) {
    text = (
      <>
        Finding your location…
        {slow && <span className="mt-1 block text-sm text-ink">{WAITING_HINT}</span>}
      </>
    );
    buttons = actions && (
      <Link to="/map?home=pick" className={buttonClass('secondary', 'sm')}>
        Pick home on the map
      </Link>
    );
  }
  else if (spot?.source === 'gps') text = 'Using your current location';
  else if (spot?.source === 'map' && !actions) text = 'Home picked on the map';
  else if (!spot && !actions) text = 'No home set yet';
  else if (spot?.source === 'map') {
    text = (
      <>
        Home picked on the map.
        {locError && <span className="mt-1 block text-sm text-ink">{locError}</span>}
      </>
    );
    buttons = (
      <button type="button" onClick={() => void locate()} className={buttonClass('secondary', 'sm')}>
        Use my location
      </button>
    );
  } else {
    text = locError ?? 'Location is off.';
    buttons = (
      <>
        <button type="button" onClick={() => void locate()} className={buttonClass('secondary', 'sm')}>
          Try again
        </button>
        <Link to="/map?home=pick" className={buttonClass('secondary', 'sm')}>
          Pick home on the map
        </Link>
      </>
    );
  }
  return (
    <div className={className}>
      <p className="flex items-center gap-2 text-ink-muted">
        <span className={`size-2 shrink-0 rounded-full ${spot ? 'bg-ink' : 'bg-cloud-300'}`} aria-hidden />
        <span>{text}</span>
      </p>
      {buttons && <div className="mt-2 flex flex-wrap gap-2 pl-4">{buttons}</div>}
    </div>
  );
}
