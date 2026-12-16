import { Crosshair, Gauge, Megaphone, Wind, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { usePerks } from '../lib/api.ts';
import { perksLeft } from './PerkLog.tsx';

/**
 * The header's perk counter (2026-12-16, the user picked "counter in the header"): how many wobbles,
 * snipes, call-outs and pressures you have left today, for the records you hold. Nothing shows without a record.
 * Words on a wide screen, an icon and a number on smaller ones. Opens the Leaderboard, where you use
 * them.
 */
export function PerksLeft() {
  const perks = usePerks();
  const left = perksLeft(perks.data);
  const shown = (
    [
      { n: left.wobble, one: 'wobble', many: 'wobbles', icon: Wind },
      { n: left.snipe, one: 'snipe', many: 'snipes', icon: Crosshair },
      { n: left.callout, one: 'call-out', many: 'call-outs', icon: Megaphone },
      { n: left.pressure, one: 'pressure', many: 'pressures', icon: Gauge },
    ] satisfies { n: number | null; one: string; many: string; icon: LucideIcon }[]
  ).filter((p): p is typeof p & { n: number } => p.n !== null);
  if (!shown.length) return null;
  const words = shown.map((p) => `${p.n} ${p.n === 1 ? p.one : p.many}`);

  return (
    <Link
      to="/leaderboard"
      aria-label={`Perks left today: ${words.join(', ')}`}
      title="Perks left today"
      className="tabular flex h-11 items-center gap-2.5 rounded-[3px] px-1.5 font-mono text-[12px] uppercase tracking-[0.05em] text-ink-muted transition-colors duration-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink sm:h-10"
    >
      {/* Smaller screens: an icon and a number each. */}
      {shown.map((p) => {
        const Icon = p.icon;
        return (
          <span key={p.one} className={`flex items-center gap-1 lg:hidden ${p.n === 0 ? 'text-ink-faint' : ''}`} aria-hidden>
            <Icon className="size-4" strokeWidth={2} />
            {p.n}
          </span>
        );
      })}
      {/* Wide screens: in words, like the rest of the header. */}
      <span className="hidden lg:inline" aria-hidden>
        {words.join(' · ')} left
      </span>
    </Link>
  );
}
