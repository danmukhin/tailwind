import { useGSAP } from '@gsap/react';
import { RANKS, unlocksAt, type Unlock } from '@tw/shared';
import gsap from 'gsap';
import { Award, CalendarCheck, Crosshair, Expand, Layers, Radar, Sparkles, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { levelUpSounds } from '../lib/catchSound.ts';
import { Button } from './Button.tsx';
import { ShoulderBoard } from './ShoulderBoard.tsx';

gsap.registerPlugin(useGSAP);

const BURST = 22;
const UNLOCK_ICON: Record<Unlock['kind'], typeof X> = {
  zone: Crosshair,
  reach: Expand,
  challenge: CalendarCheck,
  radar: Radar,
  mark: Award,
  finish: Sparkles,
  back: Layers,
};
const BURST_COLORS = ['#0F7A68', '#E0A410', '#2A8C95', '#55A69C', '#1E2A4A'];

/**
 * Reaching a new level, played like a minigame screen: your old shoulder board waits, you tap to
 * pin the new stripe on, it punches in with a burst, the level number rolls over and what you
 * unlocked drops in underneath. Shown after any catch screen has closed.
 */
export function LevelUpScreen({ from, to, onClose, onPlaceZone }: { from: number; to: number; onClose: () => void; onPlaceZone: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);
  const rank = RANKS[to - 1]!;
  const unlocked = Array.from({ length: Math.max(0, to - from) }, (_, k) => unlocksAt(from + k + 1)).flat();
  const zoneUnlocked = unlocked.some((u) => u.kind === 'zone');

  // Entrance: the panel drops in, the old board bobs, waiting for the tap.
  const { contextSafe } = useGSAP(
    () => {
      gsap.set('[data-anim=new]', { yPercent: 110 });
      levelUpSounds(to, RANKS.length)?.appear();
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
      tl.fromTo('[data-anim=backdrop]', { opacity: 0 }, { opacity: 1, duration: 0.2 })
        .fromTo('[data-anim=panel]', { y: 40, scale: 0.94 }, { y: 0, scale: 1, duration: 0.45, ease: 'back.out(1.6)' }, '<')
        .fromTo('[data-anim=kicker]', { y: -10, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3 }, '-=0.2');
      gsap.to('[data-anim=board]', { y: -6, duration: 0.6, ease: 'sine.inOut', yoyo: true, repeat: -1 });
      gsap.to('[data-anim=hint]', { scale: 1.06, duration: 0.5, ease: 'sine.inOut', yoyo: true, repeat: -1 });
    },
    { scope: rootRef },
  );

  const pin = contextSafe(() => {
    if (pinned) return;
    setPinned(true);
    levelUpSounds(to, RANKS.length)?.pin(unlocked.length);
    // The board is re-rendered with the new insignia on the next frame; punch it in.
    requestAnimationFrame(() => {
      gsap.killTweensOf('[data-anim=board]');
      gsap.killTweensOf('[data-anim=hint]');
      const tl = gsap.timeline();
      tl.fromTo('[data-anim=board]', { y: 0, scale: 1.6, rotate: -8 }, { scale: 1, rotate: 0, duration: 0.6, ease: 'elastic.out(1, 0.45)' })
        .fromTo('[data-anim=panel]', { x: 0 }, { keyframes: { x: [-9, 8, -5, 3, 0] }, duration: 0.3, ease: 'none' }, 0)
        .fromTo('[data-anim=ring]', { scale: 0.3, opacity: 0.9 }, { scale: 2.6, opacity: 0, duration: 0.7, ease: 'power2.out' }, 0)
        .fromTo(
          '[data-anim=bit]',
          { x: 0, y: 0, rotate: 0, scale: 1, opacity: 1 },
          {
            x: () => gsap.utils.random(-170, 170),
            y: () => gsap.utils.random(-150, 90),
            rotate: () => gsap.utils.random(-360, 360),
            scale: () => gsap.utils.random(0.5, 1.3),
            opacity: 0,
            duration: () => gsap.utils.random(0.7, 1.1),
            ease: 'power3.out',
          },
          0,
        )
        .fromTo('[data-anim=old]', { yPercent: 0 }, { yPercent: -110, duration: 0.35, ease: 'power3.in' }, 0.05)
        .fromTo('[data-anim=new]', { yPercent: 110 }, { yPercent: 0, duration: 0.5, ease: 'back.out(2)' }, 0.3)
        .fromTo('[data-anim=title]', { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35, ease: 'power3.out' }, 0.55)
        .fromTo('[data-anim=unlock]', { x: -16, opacity: 0 }, { x: 0, opacity: 1, duration: 0.3, stagger: 0.12, ease: 'back.out(2)' }, 0.75)
        .fromTo('[data-anim=actions]', { y: 10, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, ease: 'power3.out' }, '>-0.1');
    });
  });

  return createPortal(
    <div ref={rootRef} className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="dialog" aria-modal aria-label={`Level ${to}: ${rank.title}`}>
      <div data-anim="backdrop" className="absolute inset-0 bg-ink/40 dark:bg-black/65" onClick={pinned ? onClose : undefined} />

      <div data-anim="panel" className="relative w-full max-w-[400px] overflow-hidden rounded-xl bg-paper px-6 pb-6 pt-5 text-center">
        <Button variant="ghost" size="sm" icon={X} onClick={onClose} aria-label="Close" className="absolute right-3 top-3 !px-2" />

        <p data-anim="kicker" className="font-mono text-sm uppercase tracking-[0.12em] text-jade">
          Level up
        </p>

        {/* The level number rolls from the old one to the new one */}
        <div className="relative mx-auto mt-1 h-[88px] w-40 overflow-hidden font-display text-[88px] font-semibold leading-none">
          <span data-anim="old" className="absolute inset-0 flex justify-center text-ink-faint">
            {from}
          </span>
          <span data-anim="new" className="absolute inset-0 flex justify-center text-ink">
            {to}
          </span>
        </div>

        {/* The board: tap it (or the button) to pin the new insignia on */}
        <div className="relative mx-auto mt-4 flex h-[150px] items-center justify-center">
          <span data-anim="ring" className="pointer-events-none absolute size-24 rounded-full border-4 border-jade opacity-0" />
          {Array.from({ length: BURST }, (_, i) => (
            <span
              key={i}
              data-anim="bit"
              className="pointer-events-none absolute opacity-0"
              style={{ width: i % 3 ? 8 : 12, height: i % 3 ? 8 : 4, background: BURST_COLORS[i % BURST_COLORS.length] }}
            />
          ))}
          <button
            type="button"
            data-anim="board"
            onClick={pin}
            disabled={pinned}
            aria-label={pinned ? `${rank.title} shoulder board` : 'Pin on your new shoulder board'}
            className="relative cursor-pointer touch-manipulation disabled:cursor-default"
          >
            <ShoulderBoard level={pinned ? to : from} width={84} />
          </button>
        </div>

        {!pinned ? (
          <div className="mt-5">
            <span data-anim="hint" className="inline-block">
              <Button size="lg" onClick={pin}>
                Pin it on
              </Button>
            </span>
            <p className="mt-2 text-sm text-ink-muted">You earned a new rank. Tap to pin on your new stripes.</p>
          </div>
        ) : (
          <>
            <h2 data-anim="title" className="mt-5 font-display text-3xl font-semibold opacity-0">
              {rank.title}
            </h2>
            <ul className="mx-auto mt-3 max-w-[300px] space-y-2 text-left">
              {unlocked.length ? (
                unlocked.map((u) => {
                  const Icon = UNLOCK_ICON[u.kind];
                  return (
                    <li key={u.text} data-anim="unlock" className="flex items-center gap-3 border-t border-cloud-200 pt-2 opacity-0">
                      <Icon size={20} className="shrink-0 text-jade" aria-hidden />
                      <span>{u.text}</span>
                    </li>
                  );
                })
              ) : (
                <li data-anim="unlock" className="border-t border-cloud-200 pt-2 text-center text-ink-muted opacity-0">
                  Keep catching to unlock more.
                </li>
              )}
            </ul>
            <div data-anim="actions" className="mt-5 flex justify-center gap-2 opacity-0">
              {zoneUnlocked ? (
                <>
                  <Button onClick={onPlaceZone}>Place a zone</Button>
                  <Button variant="secondary" onClick={onClose}>
                    Later
                  </Button>
                </>
              ) : (
                <Button onClick={onClose}>Keep catching</Button>
              )}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
