import { CircleCheck, CircleDashed, CirclePause, Clock, Lock, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/**
 * The one way the app shows whether something is working. Always an icon and a word, never
 * color alone:
 *  - active:    on and working right now
 *  - pending:   switching on (e.g. a zone settling), or waiting on the server
 *  - inactive:  yours, but not working right now (e.g. a zone outside your coverage)
 *  - locked:    not yours yet; the requirement is always shown next to it
 *  - available: you can use or unlock it now
 */
export type FeatureState = 'active' | 'pending' | 'inactive' | 'locked' | 'available';

const LOOK: Record<FeatureState, { icon: LucideIcon; color: string; word: string }> = {
  active: { icon: CircleCheck, color: '#12734F', word: 'Active' },
  pending: { icon: Clock, color: '#8A5D00', word: 'Pending' },
  inactive: { icon: CirclePause, color: '#56617F', word: 'Inactive' },
  locked: { icon: Lock, color: '#8590AA', word: 'Locked' },
  available: { icon: CircleDashed, color: '#C2502F', word: 'Available' },
};

export function StateTag({ state, children, className = '' }: { state: FeatureState; children?: ReactNode; className?: string }) {
  const { icon: Icon, color, word } = LOOK[state];
  return (
    <span className={`inline-flex items-center gap-1 text-sm font-medium ${className}`} style={{ color }}>
      <Icon size={15} strokeWidth={2.25} aria-hidden />
      {children ?? word}
    </span>
  );
}
