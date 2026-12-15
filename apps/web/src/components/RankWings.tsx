import { RANKS, rankMarkFor } from '@tw/shared';

const METAL = {
  bronze: ['#E7B07A', '#9A5B2A'],
  silver: ['#F2F5F8', '#8C97A6'],
  gold: ['#FFE48A', '#B9860F'],
} as const;

/**
 * Pilot's wings by a name on the leaderboard, earned by level (levels.ts `rankMarkFor`: bronze from
 * 14, silver from 22, gold at Tailwind Legend). Nothing below level 14.
 */
export function RankWings({ level, size = 16 }: { level: number; size?: number }) {
  const mark = rankMarkFor(level);
  if (mark === 'none') return null;
  const [light, dark] = METAL[mark];
  const id = `wings-${mark}`;
  return (
    <svg
      viewBox="0 0 32 14"
      width={size * (32 / 14)}
      height={size}
      role="img"
      aria-label={`${mark[0]!.toUpperCase()}${mark.slice(1)} wings, ${RANKS[level - 1]?.title ?? ''}`}
      className="inline-block shrink-0 align-[-0.12em]"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={light} />
          <stop offset="1" stopColor={dark} />
        </linearGradient>
      </defs>
      {/* Two swept wings of three feathers each, and a shield in the middle */}
      <g fill={`url(#${id})`} stroke={dark} strokeWidth="0.6" strokeLinejoin="round">
        <path d="M13 4 C9 2 4 1.5 0.5 2.5 C3.5 3.6 6 4.4 8 5.2 C5.5 5.4 3.5 6 2 7 C5 7 7.5 7.2 9.5 7.8 C8 8.4 6.8 9.2 6 10.2 C8.8 9.8 11 9.6 13 9.8 Z" />
        <path d="M19 4 C23 2 28 1.5 31.5 2.5 C28.5 3.6 26 4.4 24 5.2 C26.5 5.4 28.5 6 30 7 C27 7 24.5 7.2 22.5 7.8 C24 8.4 25.2 9.2 26 10.2 C23.2 9.8 21 9.6 19 9.8 Z" />
        <path d="M13 3 H19 V8 C19 10.5 17.5 12 16 13 C14.5 12 13 10.5 13 8 Z" />
      </g>
    </svg>
  );
}
