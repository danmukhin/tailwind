import { RARITY_TIERS, TIER_XP } from '@tw/shared';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Button, buttonClass } from '../components/Button.tsx';
import { RarityMark } from '../components/RarityMark.tsx';
import { RadarGame } from '../games/RadarGame.tsx';
import { holdSelection, noContextMenu } from '../lib/gameTouch.ts';
import { useDarkGame } from '../lib/gameDark.ts';
import { GAME_INFO } from '../games/index.ts';
import { INK, JADE, PLANE_PATH, SCOPE_BG, SCOPE_LINE } from '../lib/format.ts';
import { markWelcomed } from '../lib/welcome.ts';

type Step = { title: string; body: string };

const STEPS: Step[] = [
  { title: 'Planes are flying over you', body: 'Tailwind shows every airliner near you, live, on a radar and a map.' },
  {
    title: 'Your zones catch them',
    body: 'Zones are circles you place on the map. When a plane flies inside one, you can catch it. You get more zones as you level up.',
  },
  { title: 'Catch it with a quick game', body: `Every catch is a few seconds of play. Try one: ${GAME_INFO.radar.how.toLowerCase()}` },
  { title: 'Collect them all', body: 'Each plane you catch becomes a card in your Hangar. Rarer planes are worth more XP, and XP climbs you up the leaderboard.' },
];

/**
 * First visit: four short steps (planes overhead, zones, a real practice catch, collecting), then
 * into the app. Shown once per browser (lib/welcome.ts); Skip works at any point.
 */
export function WelcomePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [i, setI] = useState(0);
  const darkGameRef = useDarkGame();
  const [caught, setCaught] = useState(false);
  const [run, setRun] = useState(0);
  const step = STEPS[i]!;
  const last = i === STEPS.length - 1;

  const finish = () => {
    markWelcomed();
    const next = params.get('next');
    navigate(next && next.startsWith('/') && !next.startsWith('/welcome') ? next : '/', { replace: true });
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-cloud">
      <header className="flex h-14 shrink-0 items-center justify-between px-4 lg:px-8">
        <span className="flex items-center gap-2 font-mono text-xl uppercase">
          <svg viewBox="0 0 24 24" className="size-6 rotate-45 fill-ink" aria-hidden>
            <path d={PLANE_PATH} />
          </svg>
          Tailwind
        </span>
        <span className="flex items-center gap-1">
          <Link to="/link" className={buttonClass('ghost', 'sm')}>
            I already play
          </Link>
          <Button variant="ghost" size="sm" onClick={finish}>
            Skip
          </Button>
        </span>
      </header>

      <main className="mx-auto flex w-full max-w-[520px] flex-1 flex-col px-5 pb-10 pt-4">
        <p className="font-mono text-xs uppercase tracking-[0.08em] text-ink-muted" aria-live="polite">
          {String(i + 1).padStart(2, '0')} / {String(STEPS.length).padStart(2, '0')}
        </p>
        <h1 className="mt-2 text-4xl leading-tight">{step.title}</h1>
        <p className="mt-2 text-lg leading-snug text-ink-muted">{step.body}</p>

        <div className="mt-8 flex flex-1 items-start justify-center">
          {i === 0 && <Scope zone={false} />}
          {i === 1 && <Scope zone />}
          {i === 2 && (
            <div
              ref={darkGameRef}
              onPointerDownCapture={(e) => {
                if (!caught) holdSelection(e);
              }}
              onContextMenu={noContextMenu}
              className={`game-surface relative aspect-square w-full max-w-[360px] overflow-hidden rounded-xl bg-paper ${caught ? '' : 'touch-none'}`}
            >
              {caught ? (
                <div className="flex size-full flex-col items-center justify-center gap-2 p-6 text-center">
                  <p className="font-display text-4xl font-semibold">Caught!</p>
                  <p className="text-ink-muted">That's all there is to it. Each plane gets its own game.</p>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="mt-2"
                    onClick={() => {
                      setCaught(false);
                      setRun((r) => r + 1);
                    }}
                  >
                    Play again
                  </Button>
                </div>
              ) : (
                // Misses don't count here: it's practice.
                <RadarGame key={run} tier="common" onMiss={() => {}} onWin={() => setCaught(true)} />
              )}
            </div>
          )}
          {i === 3 && (
            <ul className="w-full border-t border-ink">
              {RARITY_TIERS.map((t) => (
                <li key={t} className="flex items-center justify-between border-b border-cloud-200 py-3">
                  <RarityMark tier={t} />
                  <span className="tabular font-display text-lg font-semibold">{TIER_XP[t]} XP</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="mt-8 flex items-center justify-between gap-3">
          <Button variant="ghost" onClick={() => setI((n) => n - 1)} disabled={i === 0} className={i === 0 ? 'invisible' : ''}>
            Back
          </Button>
          <Button variant="dark" size="lg" onClick={last ? finish : () => setI((n) => n + 1)}>
            {last ? 'Start spotting' : i === 2 && !caught ? 'Skip the game' : 'Next'}
          </Button>
        </div>
      </main>
    </div>
  );
}

/** A small radar with planes drifting across. With `zone`, a jade zone and a plane inside it, ringed. */
function Scope({ zone }: { zone: boolean }) {
  const planes = [
    { d: 'M-120 -50 L120 20', dur: 11 },
    { d: 'M60 120 L-40 -120', dur: 13 },
    { d: 'M120 70 L-120 40', dur: 15 },
    { d: 'M-90 110 L70 -120', dur: 12 },
  ];
  return (
    <svg viewBox="-100 -100 200 200" className="w-full max-w-[360px]" aria-hidden>
      <defs>
        <clipPath id="welcome-scope">
          <circle r="96" />
        </clipPath>
      </defs>
      <circle r="96" fill={SCOPE_BG} stroke={SCOPE_LINE} strokeWidth="1" />
      {[32, 64].map((r) => (
        <circle key={r} r={r} fill="none" stroke={SCOPE_LINE} strokeWidth="0.6" />
      ))}
      <circle r="2.6" fill={INK} />
      <g clipPath="url(#welcome-scope)">
        {zone && (
          <g transform="translate(36 -26)">
            <circle r="34" fill={JADE} fillOpacity="0.12" stroke={JADE} strokeWidth="1.6" />
            <text y="-39" textAnchor="middle" fontSize="8" fontWeight="600" fill={INK} fontFamily="Barlow Semi Condensed">
              Your zone
            </text>
            {/* The plane inside it: catchable, with the radar's pulsing jade ring */}
            <circle r="5" fill="none" stroke={JADE} strokeWidth="1.2">
              <animate attributeName="r" values="5;14" dur="1.8s" repeatCount="indefinite" />
              <animate attributeName="opacity" values="0.9;0" dur="1.8s" repeatCount="indefinite" />
            </circle>
            <path d={PLANE_PATH} transform="rotate(60) translate(-5 -5) scale(0.42)" fill={INK} />
          </g>
        )}
        {planes.map((p, k) => (
          <g key={k} opacity={zone ? 0.35 : 1}>
            <path d={PLANE_PATH} transform="rotate(90) translate(-4.5 -4.5) scale(0.375)" fill={INK}>
              <animateMotion path={p.d} dur={`${p.dur}s`} begin={`-${k * 3}s`} repeatCount="indefinite" rotate="auto" />
            </path>
          </g>
        ))}
      </g>
    </svg>
  );
}
