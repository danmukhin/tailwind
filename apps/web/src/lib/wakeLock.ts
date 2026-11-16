import { useEffect, useState } from 'react';

export type WakeState = 'on' | 'unsupported' | 'denied' | 'pending';

/**
 * Keep the screen on while the component is mounted (Screen Wake Lock API). Browsers drop the
 * lock whenever the tab is hidden, so it's requested again each time the page becomes visible.
 * Needs a secure page (https or localhost); otherwise reports 'unsupported'.
 */
export function useWakeLock(): WakeState {
  const [state, setState] = useState<WakeState>('pending');

  useEffect(() => {
    if (!('wakeLock' in navigator) || !window.isSecureContext) {
      setState('unsupported');
      return;
    }
    let lock: WakeLockSentinel | null = null;
    let stopped = false;

    const request = async () => {
      if (document.visibilityState !== 'visible' || stopped || (lock && !lock.released)) return;
      try {
        lock = await navigator.wakeLock.request('screen');
        if (stopped) {
          void lock.release();
          return;
        }
        setState('on');
        lock.addEventListener('release', () => {
          if (!stopped) setState('pending');
        });
      } catch {
        // Battery saver, a permissions policy, or no user gesture yet on some browsers.
        setState('denied');
      }
    };
    const onVisible = () => void request();

    void request();
    document.addEventListener('visibilitychange', onVisible);
    // Some browsers only grant the lock after the user has touched the page.
    document.addEventListener('pointerdown', onVisible);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisible);
      document.removeEventListener('pointerdown', onVisible);
      void lock?.release();
    };
  }, []);

  return state;
}
