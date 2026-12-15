import { RANKS } from '@tw/shared';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';
import { buttonClass } from '../components/Button.tsx';
import { RankClimb } from '../components/LevelLadder.tsx';
import { usePilot } from '../lib/catches.ts';

/**
 * Every rank and what it unlocks (2026-12-14, the user: "can you figure out a way where i can see
 * what each level unlocks somewhere in the game"). Reached from the profile menu and the Hangar's
 * pilot card. The ladder opens on the next rank, with its unlocks spelled out.
 */
export function RanksPage() {
  const { xp, level } = usePilot();
  return (
    <div className="h-full overflow-y-auto">
      <div className="page">
        <Link to="/hangar" className={buttonClass('ghost', 'sm', '-ml-3')}>
          <ArrowLeft size={16} strokeWidth={2} aria-hidden /> Hangar
        </Link>
        <h1 className="mt-3 text-5xl leading-none">Ranks</h1>
        <p className="mt-3 max-w-xl text-ink-muted">
          Level {level} of {RANKS.length}, {xp.toLocaleString()} XP. Every rank unlocks something: more zones, more reach,
          bigger daily challenges, radar skins, wings by your name on the leaderboard, and new card edges and backs. Tap a rank
          to see it all.
        </p>
        <div className="mt-8 max-w-2xl">
          <RankClimb xp={xp} />
        </div>
      </div>
    </div>
  );
}
