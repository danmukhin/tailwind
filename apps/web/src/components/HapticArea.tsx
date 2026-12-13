import { useEffect, type ReactNode } from 'react';
import { ensureHapticSwitch, HAPTIC_SWITCH_ID, iosHaptics, takeTapTick } from '../lib/haptics.ts';

/**
 * Wrap a play area so taps in it can vibrate an iPhone (see lib/haptics.ts). On iPhone it's a label
 * for the hidden haptic switch, laid out as if it weren't there (`display: contents`): a real tap in
 * it flips the switch, which ticks, unless the game didn't ask for a tick on that tap, when the flip
 * is cancelled. Taps on buttons inside don't reach the label. Everywhere else it's just the children.
 */
export function HapticArea({ children }: { children: ReactNode }) {
  useEffect(() => ensureHapticSwitch(), []);
  if (!iosHaptics) return <>{children}</>;
  return (
    <label
      htmlFor={HAPTIC_SWITCH_ID}
      data-haptic-area
      style={{ display: 'contents' }}
      onClick={(e) => {
        if (!takeTapTick()) e.preventDefault();
      }}
    >
      {children}
    </label>
  );
}
