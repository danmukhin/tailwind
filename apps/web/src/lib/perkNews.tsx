import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { PerkNewsResponse } from '@tw/shared';
import { Coins, Crosshair, Wind } from 'lucide-react';
import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { useToast } from '../components/Toaster.tsx';
import { DANGER, INK, JADE } from './format.ts';
import { pilotId } from './pilot.ts';

/**
 * Record-perk notifications (2026-12-14, the user: "you should get a notification when you get xp
 * from someone you sniped ... for the tip jar send a notification everytime you get xp from other
 * people ... dont add anything underneath leaderboard or record to keep track"). Every 15 s the app
 * asks for perk events since the last one it showed (a bonus_xp id kept per pilot in this browser)
 * and shows each as a toast. The first time, it starts from now. They all end up in the Perks tab
 * in Alerts too (2026-12-16, PerkLog.tsx), never under the Leaderboard.
 */
const CURSOR_KEY = 'tailwind.perkNews.v1';
type Item = PerkNewsResponse['items'][number];

const ICON = { tip: Coins, snipe: Crosshair, callout_held: Crosshair, callout_lost: Crosshair, wobble_won: Wind, wobble_lost: Wind, shrug: Wind, callout_won: Crosshair } as const;

/** One toast for one event. */
function single(i: Item) {
  switch (i.kind) {
    case 'tip':
      return { title: `Tip jar +${i.xp} XP`, body: `${i.who} caught a plane. They keep all of theirs.`, accent: JADE };
    case 'snipe':
      return { title: `Snipe hit +${i.xp} XP`, body: `${i.who} caught a plane, and half its XP is yours.`, accent: JADE };
    case 'callout_held':
      return { title: `Call-out paid +${i.xp} XP`, body: `${i.who} didn't match your call-out in time.`, accent: JADE };
    case 'callout_lost':
      return { title: `You missed ${i.who}'s call-out`, body: `Time ran out: −${-i.xp} XP.`, accent: DANGER };
    case 'wobble_won':
      return { title: `Wobble paid +${i.xp} XP`, body: `${i.who} lost the wobbled game.`, accent: JADE };
    case 'wobble_lost':
      return { title: `You lost ${i.who}'s wobble`, body: `The wobbled game got away: −${-i.xp} XP to you, +${-i.xp} to them.`, accent: DANGER };
    case 'shrug':
      return { title: `${i.who} beat your wobble`, body: `They won the wobbled game anyway: +${i.xp} XP to them.`, accent: INK };
    case 'callout_won':
      return { title: `${i.who} matched your call-out`, body: `+${i.xp} XP to them.`, accent: INK };
  }
}

/** A few words for one event, for the summary toast. */
function short(i: Item) {
  switch (i.kind) {
    case 'tip':
      return `tip +${i.xp} from ${i.who}`;
    case 'snipe':
      return `snipe +${i.xp} from ${i.who}`;
    case 'callout_held':
      return `call-out +${i.xp} from ${i.who}`;
    case 'callout_lost':
      return `missed ${i.who}'s call-out −${-i.xp}`;
    case 'wobble_won':
      return `wobble +${i.xp} from ${i.who}`;
    case 'wobble_lost':
      return `lost ${i.who}'s wobble −${-i.xp}`;
    case 'shrug':
      return `${i.who} beat your wobble`;
    case 'callout_won':
      return `${i.who} matched your call-out`;
  }
}

/**
 * Several at once (back after a while, or a busy minute): one toast that adds them up, since the
 * toaster keeps only the newest few (one on phones) and older ones would be lost.
 */
function summary(items: Item[]) {
  const mine = items.filter((i) => i.kind !== 'shrug' && i.kind !== 'callout_won');
  const xp = mine.reduce((n, i) => n + i.xp, 0);
  // Same kind and person counted: "tip +9 from dandan ×3".
  const parts = new Map<string, { text: string; n: number }>();
  for (const i of items) {
    const k = `${i.kind}:${i.who}`;
    const prev = parts.get(k);
    const sum = (prev ? items.filter((x) => `${x.kind}:${x.who}` === k) : [i]).reduce((n, x) => n + x.xp, 0);
    parts.set(k, { text: short({ ...i, xp: sum }), n: (prev?.n ?? 0) + 1 });
  }
  const body = [...parts.values()].map((p) => (p.n > 1 ? `${p.text} ×${p.n}` : p.text));
  return {
    title: mine.length ? `Record perks ${xp < 0 ? '−' : '+'}${Math.abs(xp)} XP` : 'Record perks',
    body: `${body.join(', ').replace(/^./, (c) => c.toUpperCase())}.`,
    accent: xp < 0 ? DANGER : JADE,
  };
}

/** Mount once (in App). */
export function usePerkNewsToasts() {
  const id = pilotId();
  const cursorKey = `${CURSOR_KEY}:${id}`;
  const { show } = useToast();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const news = useQuery({
    queryKey: ['perk-news', id],
    queryFn: async () => {
      let after: string | null = null;
      try {
        after = localStorage.getItem(cursorKey);
      } catch {
        // Storage blocked: start from now.
      }
      const res = await fetch(`/api/pilots/${id}/perk-news${after ? `?after=${after}` : ''}`);
      if (!res.ok) throw new Error(`perk-news → ${res.status}`);
      return (await res.json()) as PerkNewsResponse;
    },
    refetchInterval: 15_000,
  });

  useEffect(() => {
    const d = news.data;
    if (!d) return;
    try {
      localStorage.setItem(cursorKey, String(d.latest));
    } catch {
      // Storage blocked: may repeat after a reload.
    }
    if (!d.items.length) return;
    const one = d.items.length === 1 ? d.items[0]! : null;
    const t = one ? single(one) : summary(d.items);
    show({
      id: `perk-news-${d.items.at(-1)!.id}`,
      icon: one ? ICON[one.kind] : Coins,
      title: t.title,
      body: t.body,
      accent: t.accent,
      action: { label: 'See perks', onClick: () => navigate('/leaderboard') },
      durationMs: one ? 8000 : 10_000,
    });
    // Your XP moved: refresh what shows it.
    void qc.invalidateQueries({ queryKey: ['profile'] });
    void qc.invalidateQueries({ queryKey: ['leaderboard'] });
    void qc.invalidateQueries({ queryKey: ['perks'] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [news.data]);
}
