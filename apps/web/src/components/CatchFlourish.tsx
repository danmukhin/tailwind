import { RARITY_TIERS, type NearbyAircraft, type RarityTier } from '@tw/shared';
import gsap from 'gsap';
import { planePath, TIER_HEX, TIER_INK, TIER_LABEL } from '../lib/format.ts';
import { CARD_NAVY } from './PlaneCard.tsx';
import { modelName, SmallCard } from './SmallCard.tsx';

/**
 * The catch gets more ornate the rarer the plane (2026-12-13, the user: "i want the animations to be
 * more ornate the more rare the plane its still not really eye catching", then picked "a combination
 * of the airshow and card" from an options page). When "Caught!" lands:
 *  - an airshow team flies over the dark screen trailing coloured smoke, and
 *  - the plane's card rises out of the scope and flips over: above the sheet on a phone, beside the
 *    dialog on a computer.
 * Each rarity adds to both. Commons get both too, kept small (one jet, white smoke), so every catch
 * shows the card and the airshow (the user, 2026-12-13: "i dont see the animation on desktop", after
 * catching mostly commons, then "make sure its a combination of the card and airshow thing").
 */
export const ORNATE: Record<RarityTier, { jets: number; corners: boolean; sheen: 0 | 1 | 2; glow: boolean; gold: boolean }> = {
  common: { jets: 1, corners: false, sheen: 0, glow: false, gold: false },
  uncommon: { jets: 2, corners: false, sheen: 0, glow: false, gold: false },
  rare: { jets: 3, corners: true, sheen: 1, glow: false, gold: false },
  epic: { jets: 5, corners: true, sheen: 2, glow: true, gold: false },
  legendary: { jets: 7, corners: true, sheen: 2, glow: true, gold: true },
};

/** Bright versions of the rarity colours for the dark room, where the card colours (epic's navy above all) vanish. */
export const GLOW: Record<RarityTier, string> = {
  common: '#D3DEE0',
  uncommon: '#74D9C9',
  rare: '#4FD0E0',
  epic: '#8FB4FF',
  legendary: '#FFC93C',
};

/** Smoke colours, one per jet in formation order (lead first). */
const SMOKE: Record<RarityTier, string[]> = {
  common: ['#FFFFFF'],
  uncommon: [GLOW.uncommon, GLOW.uncommon],
  rare: [GLOW.rare, GLOW.rare, GLOW.rare],
  epic: [GLOW.epic, '#FFFFFF', '#FFFFFF', GLOW.epic, GLOW.epic],
  legendary: ['#FFC93C', '#FFFFFF', '#FFFFFF', '#FF8A3D', '#FF8A3D', '#FFC93C', '#FFC93C'],
};
const SPARKLES = 44;
const GOLD_FRAME = 'linear-gradient(135deg,#FFE39A,#C8901A 35%,#FFF1C2 55%,#B87F10 80%,#FFE39A)';
/**
 * Suspense (the user, 2026-12-13: "make the animations slightly slower, or maybe keep them longer for
 * suspense depending on the rarity"): the card rises face down and hovers, trembling harder the rarer
 * it is, for this many seconds before it flips, and the airshow arrives as it turns over. SLOW
 * stretches the rest of the flourish.
 */
const SUSPENSE: Record<RarityTier, number> = { common: 0.35, uncommon: 0.6, rare: 0.95, epic: 1.35, legendary: 1.9 };
const SLOW: Record<RarityTier, number> = { common: 1.15, uncommon: 1.2, rare: 1.25, epic: 1.3, legendary: 1.4 };
/** The rarity's name over the card (the user, 2026-12-13: "i dont see the words common epic rare or legendary"): its height, phone / computer. */
const TITLE_H = { phone: 30, desktop: 42 };

/** Behind the dialog, across the dark room: the display team and its smoke, and sparkles. */
export function FlourishSky({ tier }: { tier: RarityTier }) {
  const o = ORNATE[tier];
  if (!o.jets) return null;
  return (
    <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full">
      <defs>
        <filter id="flourish-smoke" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="2.6" />
        </filter>
      </defs>
      {SMOKE[tier].map((color, i) => (
        <g key={i} data-anim="fl-jet-grp">
          <path data-anim="fl-smoke" d="M0 0" fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" opacity="0" filter="url(#flourish-smoke)" />
          <g data-anim="fl-jet" opacity="0">
            <path d={planePath(null)} fill="#FFFFFF" transform="translate(-12 -12)" />
          </g>
        </g>
      ))}
      {(o.glow || o.gold) &&
        Array.from({ length: SPARKLES }, (_, i) => (
          <circle key={i} data-anim="fl-sparkle" r="0" fill={i % 2 ? '#FFFFFF' : GLOW[tier]} opacity="0" style={{ filter: `drop-shadow(0 0 3px ${GLOW[tier]})` }} />
        ))}
    </svg>
  );
}

/** Over everything: the plane's card, which flies out of the scope and flips over. */
export function FlourishCard({ plane, xp }: { plane: NearbyAircraft; xp: number }) {
  const o = ORNATE[plane.tier];
  const glow = GLOW[plane.tier];
  const corner = o.gold ? '#B87F10' : '#FFFFFF';
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* Legendary: a ring of light turning behind the card. */}
      {o.gold && (
        <div
          data-anim="fl-halo"
          className="absolute left-0 top-0 rounded-full opacity-0"
          style={{
            background: `repeating-conic-gradient(${glow}55 0 6deg, transparent 6deg 18deg)`,
            maskImage: 'radial-gradient(circle, #000 20%, transparent 70%)',
            WebkitMaskImage: 'radial-gradient(circle, #000 20%, transparent 70%)',
          }}
        />
      )}
      {/* The rarity's name, stamped over the card once it has turned over. */}
      <div
        data-anim="fl-title"
        className="absolute left-0 top-0 whitespace-nowrap text-center font-display font-bold uppercase leading-none opacity-0"
        style={{
          letterSpacing: '0.14em',
          color: glow,
          ...(o.gold
            ? { backgroundImage: 'linear-gradient(180deg,#FFF4C9 10%,#FFC93C 55%,#E39A12 90%)', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }
            : {}),
          filter: o.glow ? `drop-shadow(0 0 10px ${glow})` : `drop-shadow(0 1px 6px rgba(0,0,0,.45))`,
        }}
      >
        {TIER_LABEL[plane.tier]}
      </div>
      {/* Hidden with visibility, never faded: opacity below 1 flattens the 3D, and the face turned
          away would show for a moment (the user saw the card's front flash before the dark back). */}
      <div data-anim="fl-card" className="invisible absolute left-0 top-0" style={{ transformStyle: 'preserve-3d' }}>
        {/* Front: the card itself, framed by rarity */}
        <div
          className="relative overflow-hidden rounded-[14px]"
          style={{
            padding: o.gold ? 5 : 3,
            background: o.gold ? GOLD_FRAME : TIER_HEX[plane.tier],
            backfaceVisibility: 'hidden',
            boxShadow: o.glow ? `0 0 18px ${glow}, 0 0 44px ${glow}88` : undefined,
          }}
        >
          <div inert>
            <SmallCard
              tier={plane.tier}
              photo={plane.photo}
              typeCode={plane.typeCode}
              callsign={plane.callsign}
              model={modelName(plane.typeCode, plane.typeName)}
              airline={plane.airlineName ?? plane.callsign}
              readout={`+${xp} XP`}
              inHangar={null}
              onPick={() => {}}
            />
          </div>
          {o.corners &&
            [0, 1, 2, 3].map((k) => (
              <svg key={k} className="absolute size-4" style={{ [k < 2 ? 'top' : 'bottom']: 7, [k % 2 ? 'right' : 'left']: 7 }} viewBox="0 0 14 14">
                <path d={['M1 13V1h12', 'M13 13V1H1', 'M1 1v12h12', 'M13 1v12H1'][k]} fill="none" stroke={corner} strokeWidth="2" />
              </svg>
            ))}
          {o.gold && (
            <div
              data-anim="fl-holo"
              className="absolute inset-0 opacity-0 mix-blend-color-dodge"
              style={{ background: 'linear-gradient(125deg,#ff5f6d55,#ffc37155,#8ef5a955,#5fd1ff55,#c38bff55,#ff5f6d55)', backgroundSize: '300% 300%' }}
            />
          )}
          {o.sheen > 0 && (
            <div
              data-anim="fl-sheen"
              className="absolute -inset-[40%] mix-blend-overlay"
              style={{ background: 'linear-gradient(105deg, transparent 40%, rgba(255,255,255,.85) 50%, transparent 60%)', transform: 'translateX(-120%)' }}
            />
          )}
        </div>
        {/* Back: what you see as it spins out */}
        <div className="absolute inset-0 flex items-center justify-center rounded-[14px]" style={{ background: CARD_NAVY, transform: 'rotateY(180deg)', backfaceVisibility: 'hidden', boxShadow: `inset 0 0 0 3px ${TIER_INK[plane.tier]}` }}>
          <svg viewBox="0 0 24 24" className="size-12 opacity-50">
            <path d={planePath(plane.typeCode)} fill="#FFFFFF" />
          </svg>
        </div>
      </div>
    </div>
  );
}

/** The card's size in a good spot: the biggest it gets, and big enough to read (it shrinks the scope to get this). */
const cardSizes = (W: number) => {
  const phone = W < 640;
  const big = phone ? Math.min(210, W * 0.58) : 220;
  return { phone, big, good: Math.min(big, 170), th: phone ? TITLE_H.phone : TITLE_H.desktop, gap: phone ? 4 : 8 };
};

/**
 * How much further down the dialog's top needs to be for the card to fit above it at a good size,
 * in pixels: 0 when it already fits, or when it goes beside the dialog. The catch dialog shrinks its
 * scope by this much first, so the card never covers the dialog (the user, 2026-12-14: "the card on
 * mobile is still covering the airline and stuff ... i want it to like shrink").
 */
export function flourishRoomWanted(panel: DOMRect): number {
  const W = window.innerWidth;
  const { phone, big, good, th, gap } = cardSizes(W);
  // Room beside the dialog for a card nearly that big: it goes there, and nothing needs to move.
  if (!phone && Math.min(big, panel.left - 32, ((window.innerHeight - 20 - th - gap) * 5) / 7) >= good * 0.85) return 0;
  return Math.max(0, 10 + th + gap + (good * 7) / 5 + 12 - panel.top);
}

/**
 * Play the flourish as "Caught!" lands. `panel` is the dialog's box and `scope` the radar's, in
 * screen pixels. Call it inside the dialog's GSAP context so everything stops when it closes.
 */
export function playFlourish(root: HTMLElement, panel: DOMRect, scope: DOMRect, tier: RarityTier, reduceMotion: boolean, onReveal?: () => void, onShown?: () => void) {
  const o = ORNATE[tier];
  const q = gsap.utils.selector(root);
  // Timing: k slows everything a little (more the rarer), suspense is the face-down hold, reveal is
  // when the card starts to turn over, and shift moves the after-effects back to match.
  const k = SLOW[tier];
  const suspense = SUSPENSE[tier];
  const reveal = 0.35 + 0.65 * k + suspense;
  const shift = reveal - 0.6;
  // The fanfare starts as the card begins to turn over (just before, for epic's drum roll to lead in).
  if (onReveal) gsap.delayedCall(reduceMotion ? 0 : Math.max(0, reveal - (tier === 'epic' ? 0.4 : 0.05)), onReveal);
  // Once the card is face up and its rarity has landed, the dialog shows its Done button.
  if (onShown) gsap.delayedCall(reduceMotion ? 0 : reveal + 0.75 * k + 0.15, onShown);
  const W = window.innerWidth;
  const H = window.innerHeight;
  // A phone shows the catch as a sheet along the bottom; anything wider, as a dialog in the middle.
  const phone = W < 640;
  const cx = scope.left + scope.width / 2;
  const cy = scope.top + scope.height / 2;

  // ── The card: where it comes to rest, and how big.
  const card = q('[data-anim=fl-card]')[0] as HTMLElement | undefined;
  const title = q('[data-anim=fl-title]')[0] as HTMLElement | undefined;
  let th = phone ? TITLE_H.phone : TITLE_H.desktop;
  // The gap between the rarity's name and the card.
  let titleGap = phone ? 4 : 8;
  if (card) {
    const { big } = cardSizes(W);
    // Above the dialog (or the sheet), in the dark room, as big as fits there, with the rarity's name on
    // a line over it (smaller when the room is short). Never over the dialog itself (the user,
    // 2026-12-14: "i dont like how in the mobile version the card covers up the white part"): the
    // dialog has already shrunk its scope to make room (flourishRoomWanted).
    const bottom = panel.top - 12;
    // How tall the card can be with its bottom edge at `bottom`, under a title `t` tall and `g` above it.
    const fits = (bottom: number, t: number, g: number) => bottom - 10 - t - g;
    const short = fits(bottom, th, titleGap) < 260;
    const aboveTh = short ? (phone ? 22 : 28) : th;
    const aboveGap = short ? 4 : titleGap;
    const aboveW = Math.min(big, (fits(bottom, aboveTh, aboveGap) * 5) / 7);
    // Beside the dialog, on the left, on anything wider than a phone held upright, when that makes a
    // bigger card (a computer; a phone on its side, where there's hardly any room above).
    const sideW = phone ? 0 : Math.min(big, panel.left - 32, ((H - 20 - th - titleGap) * 5) / 7);
    let cw: number;
    let x: number;
    let y: number;
    if (sideW >= aboveW) {
      cw = Math.round(sideW);
      x = panel.left - cw - Math.min(80, (panel.left - cw) / 2);
      y = Math.max(10 + th + titleGap, Math.min(H - 10 - (cw * 7) / 5, panel.top + panel.height / 2 - (cw * 7) / 5 / 2));
    } else {
      th = aboveTh;
      titleGap = aboveGap;
      cw = Math.round(Math.max(80, aboveW));
      x = W / 2 - cw / 2;
      y = Math.max(10 + th + titleGap, bottom - (cw * 7) / 5);
    }
    const ch = (cw * 7) / 5;
    card.style.width = `${cw}px`;
    if (title) {
      // Centred over the card, and never off the side of the screen (it was, on a half-screen window).
      const mid = x + cw / 2;
      const tw = Math.min(Math.max(cw + 140, 300), 2 * (mid - 4), 2 * (W - mid - 4));
      // Letter-spaced capitals take about 0.8em each: smaller type when the name wouldn't fit.
      const font = Math.min(th * 0.8, tw / (0.8 * Math.max(1, title.textContent?.length ?? 0)));
      Object.assign(title.style, { width: `${tw}px`, left: `${mid - tw / 2}px`, top: `${y - th - titleGap}px`, fontSize: `${Math.round(font)}px` });
    }
    const halo = q('[data-anim=fl-halo]')[0] as HTMLElement | undefined;
    if (halo) {
      const hs = cw * 2.4;
      Object.assign(halo.style, { width: `${hs}px`, height: `${hs}px`, left: `${x + cw / 2 - hs / 2}px`, top: `${y + ch / 2 - hs / 2}px` });
    }

    if (reduceMotion) {
      gsap.set(card, { x, y, visibility: 'visible', rotationY: 0 });
      if (title) gsap.set(title, { opacity: 1 });
      if (halo) gsap.set(halo, { opacity: 1 });
    } else {
      gsap.set(card, { x: cx - cw / 2, y: cy - ch / 2, scale: 0.3, rotationY: 180, visibility: 'hidden', transformPerspective: 900, transformOrigin: '50% 50%' });
      // Up out of the scope face down, a held breath (trembling more, the rarer), then it turns over.
      const amp = 1 + RARITY_TIERS.indexOf(tier);
      gsap
        .timeline({ delay: 0.35 })
        .set(card, { visibility: 'visible' })
        .to(card, { x, y, scale: 1, duration: 0.65 * k, ease: 'power3.out' }, 0)
        .to(card, {
          keyframes: { rotationZ: [0, -amp, amp, -amp * 1.4, amp * 1.4, -amp * 1.8, amp * 1.8, 0], scale: [1, 1.02, 1, 1.03, 1, 1.05, 1.02, 1] },
          duration: suspense,
          ease: 'none',
        })
        .to(card, { rotationY: 0, duration: 0.75 * k, ease: 'back.out(1.6)' });
      // The rarity's name stamps on as the card turns face up; the rarer, the harder it lands.
      if (title)
        gsap.fromTo(
          title,
          { opacity: 0, scale: o.gold ? 2.4 : o.glow ? 1.9 : 1.5, letterSpacing: '0.5em' },
          { opacity: 1, scale: 1, letterSpacing: '0.14em', duration: (o.glow ? 0.55 : 0.4) * k, delay: reveal + 0.3 * k, ease: o.glow ? 'back.out(2.2)' : 'power3.out' },
        );
      const sheen = q('[data-anim=fl-sheen]')[0];
      if (sheen) gsap.fromTo(sheen, { xPercent: -120 }, { xPercent: 120, duration: 1.1 * k, delay: 1.2 + shift, ease: 'power2.inOut', repeat: o.sheen > 1 ? -1 : 0, repeatDelay: 1.6 });
      if (o.gold) {
        const holo = q('[data-anim=fl-holo]');
        gsap.to(holo, { opacity: 1, duration: 0.6, delay: 1.2 + shift });
        gsap.to(holo, { backgroundPosition: '300% 300%', duration: 5, ease: 'none', repeat: -1 });
        gsap.to(card, { rotationY: 8, rotationX: -5, duration: 1.8, delay: 1.6 + shift, ease: 'sine.inOut', yoyo: true, repeat: -1 });
        if (halo) {
          gsap.to(halo, { opacity: 1, duration: 0.8 + suspense * 0.5, delay: 1 + shift - suspense * 0.5 });
          gsap.to(halo, { rotation: 360, duration: 40, ease: 'none', repeat: -1 });
        }
      }
      // Epic and legendary: twinkles round the card (and, legendary, over the sky the team flew through).
      const sparkles = q('[data-anim=fl-sparkle]');
      sparkles.forEach((s, i) => {
        const aroundCard = !o.gold || i % 2 === 0;
        const a = Math.random() * Math.PI * 2;
        const d = cw * (0.75 + Math.random() * 0.35);
        const sx = aroundCard ? x + cw / 2 + Math.cos(a) * d * 0.8 : Math.random() * W;
        const sy = aroundCard ? y + ch / 2 + Math.sin(a) * d : Math.random() * (phone ? panel.top : H * 0.8);
        gsap.set(s, { attr: { cx: sx, cy: sy, r: 1.2 + Math.random() * 1.8 }, opacity: 0 });
        gsap.to(s, { opacity: 1, duration: 0.25 + Math.random() * 0.3, delay: 1.1 + shift + Math.random() * 2.2, yoyo: true, repeat: 3 + Math.floor(Math.random() * 4), ease: 'sine.inOut' });
      });
    }
  }
  if (reduceMotion) return;

  // ── The display team: a smoke-trailing formation across the screen (over the room above the
  // sheet on a phone; the whole screen, behind the dialog, on a computer). Legendary loops the loop.
  const band = phone ? Math.max(120, panel.top) : H * 0.82;
  const lead =
    tier === 'legendary'
      ? `M-40 ${band - 30} C ${W * 0.25} ${band - 40}, ${W * 0.55} ${band - 20}, ${W * 0.62} ${band * 0.45} C ${W * 0.7} ${band * 0.05}, ${W * 0.3} ${band * 0.02}, ${W * 0.32} ${band * 0.4} C ${W * 0.34} ${band * 0.75}, ${W * 0.7} ${band * 0.7}, ${W + 50} ${band * 0.2}`
      : `M-40 ${band - 20} C ${W * 0.3} ${band - 30}, ${W * 0.6} ${band * 0.55}, ${W + 50} ${band * 0.15}`;
  const gap = phone ? 14 : 20;
  const jetScale = phone ? 0.85 : 1.25;
  const dur = (tier === 'legendary' ? 2.6 : 1.7) * (phone ? 1 : 1.15) * k;
  // The team arrives over the card just as it turns face up.
  const arrive = Math.max(0, reveal - 0.5);
  q('[data-anim=fl-jet-grp]').forEach((grp, i) => {
    const smoke = grp.querySelector<SVGPathElement>('[data-anim=fl-smoke]');
    const jet = grp.querySelector<SVGGElement>('[data-anim=fl-jet]');
    if (!smoke || !jet) return;
    // A V: wingmen behind and to either side of the lead. Epic's team fans out at the top of the climb.
    const side = i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2);
    const off = side * gap;
    const lag = Math.abs(side) * 0.06;
    const fan = tier === 'epic' ? side * (phone ? 26 : 40) : 0;
    smoke.setAttribute('d', lead);
    smoke.setAttribute('stroke-width', phone ? '7' : '11');
    const len = smoke.getTotalLength();
    gsap.set(smoke, { strokeDasharray: len, strokeDashoffset: len, opacity: 0.75 });
    grp.setAttribute('transform', `translate(0 ${off})`);
    const prog = { p: 0 };
    gsap.to(prog, {
      p: 1,
      duration: dur,
      delay: arrive + lag,
      ease: 'power1.inOut',
      // Hidden until it takes off, so it doesn't wait in a corner during the build-up.
      onStart: () => void gsap.set(jet, { opacity: 1 }),
      onUpdate() {
        const at = smoke.getPointAtLength(prog.p * len);
        const ahead = smoke.getPointAtLength(Math.min(len, prog.p * len + 1));
        const heading = (Math.atan2(ahead.y - at.y, ahead.x - at.x) * 180) / Math.PI;
        const fy = fan * Math.max(0, prog.p - 0.45) * 2.2;
        jet.setAttribute('transform', `translate(${at.x.toFixed(1)} ${(at.y + fy).toFixed(1)}) rotate(${(heading + 90).toFixed(1)}) scale(${jetScale})`);
        smoke.style.strokeDashoffset = String(len * (1 - prog.p));
        if (fan) grp.setAttribute('transform', `translate(0 ${(off + fy * 0.5).toFixed(1)})`);
      },
    });
    gsap.to(smoke, { opacity: 0, duration: 1.6 * k, delay: arrive + lag + dur + 0.4, ease: 'power1.in' });
  });
}
