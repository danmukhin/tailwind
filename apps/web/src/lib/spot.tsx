import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

/** Where the user is "spotting" from: their GPS location or a preset spot (remote mode). */
export interface Spot {
  id: string;
  label: string;
  lat: number;
  lon: number;
  isRemote: boolean;
}

export const PRESET_SPOTS: Spot[] = [
  { id: 'washu', label: 'WashU', lat: 38.6488, lon: -90.3108, isRemote: true },
  { id: 'stl', label: 'STL Airport', lat: 38.7487, lon: -90.37, isRemote: true },
];

interface SpotContextValue {
  spot: Spot;
  setSpot: (spot: Spot) => void;
  locate: () => void;
  locating: boolean;
  locateError: string | null;
}

const SpotContext = createContext<SpotContextValue | null>(null);

export function SpotProvider({ children }: { children: ReactNode }) {
  const [spot, setSpot] = useState<Spot>(PRESET_SPOTS[0]!);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);

  const locate = useCallback(() => {
    if (!navigator.geolocation) {
      setLocateError('Location is not available in this browser.');
      return;
    }
    setLocating(true);
    setLocateError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setSpot({
          id: 'gps',
          label: 'My location',
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          isRemote: false,
        });
        setLocating(false);
      },
      (err) => {
        setLocateError(err.code === err.PERMISSION_DENIED ? 'Location permission denied.' : err.message);
        setLocating(false);
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
  }, []);

  const value = useMemo(
    () => ({ spot, setSpot, locate, locating, locateError }),
    [spot, locate, locating, locateError],
  );
  return <SpotContext.Provider value={value}>{children}</SpotContext.Provider>;
}

export function useSpot() {
  const ctx = useContext(SpotContext);
  if (!ctx) throw new Error('useSpot must be used inside SpotProvider');
  return ctx;
}
