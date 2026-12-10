import { AIRCRAFT_TYPES, CARD_SET_SIZE, cardNumber, TYPE_SPECS, type NearbyAircraft, type RarityTier } from '@tw/shared';
import { Award, Check, Flag, Hourglass, Layers, Puzzle, Sparkles, Trophy, type LucideIcon } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ageYears, planePath, TIER_HEX, TIER_INK } from '../lib/format.ts';
import { RIBBONS, type RibbonId } from '../lib/ribbons.ts';
import { NoPhoto } from './NoPhoto.tsx';
import { RarityMark } from './RarityMark.tsx';

/**
 * A plane as a trading card (decided 2026-12-09). Front: the photo across the top, whole and level,
 * then a navy panel with this flight's altitude, speed and age, the rarity, the model as big as the
 * panel's width allows, and the airline. Bookmark tabs hang from the top-right edge: how many of the
 * type are in your Hangar, then more for what's special about this plane (NEW TYPE, CAUGHT,
 * NEW AIRLINE…, from lib/ribbons.ts, each in its colour). Back: the type as a blueprint (top and side views with wingspan,
 * length and height, and a title block of specs). The frame is the rarity colour, with foil on rarer
 * cards that catches the light as the mouse moves; nothing moves on its own.
 */
interface PlaneCardProps {
  plane: NearbyAircraft;
  flipped: boolean;
  /** Planes of this type in your Hangar. */
  inHangar: number;
  /** What's special about this plane (lib/ribbons.ts), most important first: shown as bookmark tabs. */
  ribbons: RibbonId[];
  /** Small controls laid over the photo's bottom-right corner (the ride-along button). */
  photoAction?: ReactNode;
}

const MPH_PER_KT = 1.15078;
/** The card's face. */
export const CARD_NAVY = '#131D38';
const NAVY = CARD_NAVY;

/** The frame: each rarity's colour (rare takes its darker ink so the foil reads against it). */
export const FRAME: Record<RarityTier, string> = {
  common: TIER_HEX.common,
  uncommon: TIER_HEX.uncommon,
  rare: TIER_INK.rare,
  epic: TIER_HEX.epic,
  legendary: TIER_HEX.legendary,
};

/**
 * More foil the rarer the card: commons are plain, uncommons shimmer faintly on the frame, rares
 * have a full foil frame, epics are foil all over with glints, legendaries the same in gold.
 */
function Foil({ tier, layer }: { tier: RarityTier; layer: 'under' | 'over' }) {
  const under = tier === 'uncommon' || tier === 'rare';
  if (tier === 'common' || (layer === 'under') !== under) return null;
  const kind = tier === 'legendary' ? 'foil-gold' : 'foil-rainbow';
  const band = { uncommon: 0.33, rare: 0.9, epic: 0.57, legendary: 0.75 }[tier];
  return (
    <>
      <div aria-hidden className={`foil foil-band ${kind}`} style={{ opacity: band }} />
      <div aria-hidden className={`foil ${kind}`} style={{ opacity: band * 0.22 }} />
      {layer === 'over' && <div aria-hidden className="foil-sparkle" />}
    </>
  );
}

export function PlaneCard({ plane, flipped, inHangar, ribbons, photoAction }: PlaneCardProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);

  // The card leans toward the mouse and the foil's light follows it. Touch doesn't tilt: a finger
  // on the card is a swipe or a tap.
  const onPointerMove = (e: React.PointerEvent) => {
    const wrap = wrapRef.current;
    const tilt = tiltRef.current;
    if (e.pointerType !== 'mouse' || !wrap || !tilt) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = wrap.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    tilt.classList.add('is-live');
    tilt.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
    tilt.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
    tilt.style.transform = `rotateY(${((x - 0.5) * 16).toFixed(2)}deg) rotateX(${((0.5 - y) * 16).toFixed(2)}deg)`;
  };
  const onPointerLeave = () => {
    const tilt = tiltRef.current;
    if (!tilt) return;
    tilt.classList.remove('is-live');
    tilt.style.transform = '';
    tilt.style.removeProperty('--mx');
    tilt.style.removeProperty('--my');
  };

  return (
    <div ref={wrapRef} className="relative mx-auto w-full max-w-[340px] [perspective:1100px]" onPointerMove={onPointerMove} onPointerLeave={onPointerLeave}>
      <div ref={tiltRef} className="card-tilt">
        <div className={`card-flip relative aspect-[5/7] ${flipped ? 'is-flipped' : ''}`}>
          <CardFront plane={plane} inHangar={inHangar} ribbons={ribbons} photoAction={photoAction} hidden={flipped} />
          <CardBack plane={plane} hidden={!flipped} />
        </div>
      </div>
    </div>
  );
}

function CardFront({ plane, inHangar, ribbons, photoAction, hidden }: Omit<PlaneCardProps, 'flipped'> & { hidden: boolean }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  // Planespotters' image server can be slow: show the silhouette until the photo has arrived.
  const [photoLoaded, setPhotoLoaded] = useState(false);
  const photo = !photoFailed ? plane.photo : null;
  // The model without its maker ("737 MAX 8"): the rarity line above it says enough.
  const typeName = plane.typeCode ? (AIRCRAFT_TYPES[plane.typeCode]?.name ?? plane.typeName) : 'Model not broadcast';
  const nameRef = useFitText(typeName);

  return (
    <div className="card-face overflow-hidden rounded-[15px] shadow-float" style={{ background: FRAME[plane.tier] }} aria-hidden={hidden}>
      <Foil tier={plane.tier} layer="under" />
      <div className="absolute inset-[9px] flex flex-col overflow-hidden rounded-[9px]" style={{ background: NAVY }}>
        <div data-flip-photo className="relative aspect-[3/2] w-full shrink-0 overflow-hidden">
          {(!photo || !photoLoaded) && <NoPhoto tier={plane.tier} typeCode={plane.typeCode} />}
          {photo && (
            <img
              key={plane.hex}
              // A cached photo can finish before React listens for "load", so check on mount too.
              ref={(el) => {
                if (el?.complete && el.naturalWidth > 0) setPhotoLoaded(true);
              }}
              src={photo.url}
              alt={`${plane.airlineName ?? plane.airlineIcao} ${plane.typeName}`}
              draggable={false}
              className={`relative size-full select-none object-cover transition-opacity duration-300 ${photoLoaded ? 'opacity-100' : 'opacity-0'}`}
              onLoad={() => setPhotoLoaded(true)}
              onError={() => setPhotoFailed(true)}
            />
          )}
          {/* Planespotters asks for the photographer's name wherever a photo is shown. */}
          {photo?.credit && photoLoaded && (
            <span className="pointer-events-none absolute bottom-1.5 left-2 max-w-[60%] truncate text-[10px] text-white/90 [text-shadow:0_1px_2px_rgb(0_0_0/0.8)]">
              {photo.similar && 'Similar plane · '}© {photo.credit}
            </span>
          )}
          {photoAction && <div className="absolute bottom-2 right-2">{photoAction}</div>}
        </div>

        <div data-fit-panel className="flex min-h-0 flex-1 flex-col justify-between overflow-hidden px-4 pb-4 pt-3 text-white">
          <dl data-flip-text className="flex justify-between gap-2 border-b border-white/[0.12] pb-2.5">
            <Metric label="Altitude" value={plane.onGround ? 'GND' : plane.altitudeFt.toLocaleString()} unit={plane.onGround ? undefined : 'ft'} />
            <Metric label="Speed" value={plane.groundSpeedKt != null ? String(Math.round(plane.groundSpeedKt * MPH_PER_KT)) : '—'} unit={plane.groundSpeedKt != null ? 'mph' : undefined} />
            <Metric label="Age" value={plane.yearBuilt != null ? String(ageYears(plane.yearBuilt)) : '—'} unit={plane.yearBuilt != null ? 'yrs' : undefined} />
          </dl>
          <div data-flip-text className="min-w-0">
            <RarityMark tier={plane.tier} onDark className="!text-white font-mono !font-normal text-xs uppercase tracking-[0.08em]" />
            <h2 ref={nameRef} className="mt-1.5 whitespace-nowrap font-display text-[60px] font-bold leading-[0.88] tracking-[-0.015em]">
              {typeName}
            </h2>
            <p className="mt-1.5 truncate font-display text-xl font-semibold text-white/85">{plane.airlineName ?? plane.airlineIcao ?? 'Unknown airline'}</p>
          </div>
        </div>

        <Bookmarks typeCode={plane.typeCode} inHangar={inHangar} ribbons={ribbons} />
      </div>
      <Foil tier={plane.tier} layer="over" />
    </div>
  );
}

/** What each bookmark tab says: a big word or mark on top, a small label under it. */
const MARK: Record<RibbonId, { big: string | LucideIcon; small: string }> = {
  caught: { big: Check, small: 'CAUGHT' },
  badge: { big: Award, small: 'BADGE' },
  'new-type': { big: 'NEW', small: 'TYPE' },
  'new-airline': { big: 'NEW', small: 'AIRLINE' },
  'for-set': { big: Puzzle, small: 'FOR SET' },
  set: { big: Layers, small: 'SET' },
  record: { big: Trophy, small: 'RECORD' },
  vintage: { big: Hourglass, small: 'VINTAGE' },
  'brand-new': { big: Sparkles, small: 'BRAND NEW' },
  first: { big: Flag, small: 'FIRST' },
};

/**
 * Bookmark tabs hanging from the photo's top edge, from the right: your Hangar count for the type
 * (unless it's a new type, which gets its own red tab), then the plane's ribbons: three tabs at most.
 */
function Bookmarks({ typeCode, inHangar, ribbons }: { typeCode: string | null; inHangar: number; ribbons: RibbonId[] }) {
  // Three tabs at most, so they stay off most of the photo.
  const count = typeCode != null && inHangar > 0 && !ribbons.includes('new-type');
  const shown = ribbons.slice(0, count ? 2 : 3);
  if (!count && shown.length === 0) return null;
  return (
    <div className="absolute right-3.5 top-0 flex flex-row-reverse items-start gap-1 [filter:drop-shadow(0_2px_4px_rgb(0_0_0/0.35))]">
      {count && (
        <Tab color={NAVY} big={`×${inHangar}`} small="IN HANGAR" label={`${inHangar} of this type in your Hangar`} />
      )}
      {shown.map((id) => (
        <Tab key={id} color={RIBBONS[id].color} big={MARK[id].big} small={MARK[id].small} label={`${RIBBONS[id].label}: ${RIBBONS[id].meaning}`} />
      ))}
    </div>
  );
}

function Tab({ color, big: Big, small, label }: { color: string; big: string | LucideIcon; small: string; label: string }) {
  return (
    <div
      className="w-12 pb-[14px] pt-[9px] text-center text-white [clip-path:polygon(0_0,100%_0,100%_100%,50%_86%,0_100%)]"
      style={{ background: color }}
    >
      <span aria-hidden className="flex h-5 items-center justify-center font-mono text-xl leading-none">
        {typeof Big === 'string' ? Big : <Big size={18} strokeWidth={2.5} />}
      </span>
      <span aria-hidden className="mt-1 block px-0.5 font-mono text-[8px] leading-tight tracking-[0.06em]">
        {small}
      </span>
      <span className="sr-only">{label}</span>
    </div>
  );
}

function Metric({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="min-w-0">
      <dt className="font-mono text-[9px] uppercase tracking-[0.07em] text-white/50">{label}</dt>
      <dd className="mt-0.5 whitespace-nowrap">
        <span className="font-mono text-xl leading-none">{value}</span>
        {unit && <span className="ml-1 text-[10px] font-semibold uppercase text-white/60">{unit}</span>}
      </dd>
    </div>
  );
}

/**
 * Grows (or shrinks) a one-line heading until it fills its box's width, then backs off if that would
 * overflow the panel it sits in (marked data-fit-panel), so short names get as big as the card allows.
 */
function useFitText(text: string) {
  const ref = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const box = el?.parentElement;
    const panel = el?.closest<HTMLElement>('[data-fit-panel]');
    if (!el || !box) return;
    const fit = () => {
      el.style.fontSize = '100px';
      const w = box.clientWidth;
      const natural = el.scrollWidth;
      if (!(w > 0 && natural > 0)) return;
      let size = Math.floor((100 * w) / natural);
      el.style.fontSize = `${size}px`;
      while (panel && panel.scrollHeight > panel.clientHeight + 1 && size > 28) {
        size -= 2;
        el.style.fontSize = `${size}px`;
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    void document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [text]);
  return ref;
}

/** Side and front views for the blueprint: one simple drawing for every type, for now. */
const SIDE_VIEW = 'M2 13.2 C2 12 3.2 11.2 5 11.2 L18.5 11.2 L21.5 6.5 L23 6.5 L22.2 11.6 C22.2 12.8 21.4 13.6 20 13.6 L5 13.8 C3.2 13.8 2 13.6 2 13.2Z M9 13.4 L13.5 13.4 L12.5 15 L9.6 15Z';
const FRONT_VIEW =
  'M12 9.2 a2.6 2.6 0 1 1 0 5.2 a2.6 2.6 0 1 1 0-5.2Z M1 12.6 L9.5 11.6 L9.5 12.6 L1 13.3Z M23 12.6 L14.5 11.6 L14.5 12.6 L23 13.3Z M11.6 4 L12.4 4 L12.4 9.4 L11.6 9.4Z M6.6 13.2 a1.1 1.1 0 1 1 0 2.2 a1.1 1.1 0 1 1 0-2.2Z M17.4 13.2 a1.1 1.1 0 1 1 0 2.2 a1.1 1.1 0 1 1 0-2.2Z';

/** The back: the type as an engineering drawing, with its specs in a title block. */
function CardBack({ plane, hidden }: { plane: NearbyAircraft; hidden: boolean }) {
  const specs = plane.typeCode ? TYPE_SPECS[plane.typeCode] : undefined;
  const no = cardNumber(plane.typeCode);
  // Where the top view's wingtips actually are, so the wingspan line meets them.
  const topRef = useRef<SVGPathElement>(null);
  const [span, setSpan] = useState({ x1: 68, x2: 188 });
  useLayoutEffect(() => {
    const b = topRef.current?.getBBox();
    if (b && b.width > 0) setSpan({ x1: 58 + (b.x / 24) * 140, x2: 58 + ((b.x + b.width) / 24) * 140 });
  }, [plane.typeCode]);

  return (
    <div className="card-face card-back overflow-hidden rounded-[15px] shadow-float" style={{ background: FRAME[plane.tier] }} aria-hidden={hidden}>
      <Foil tier={plane.tier} layer="under" />
      <div className="blueprint absolute inset-[9px] flex flex-col rounded-[9px] px-3 pb-3 pt-3 text-white">
        {specs ? (
          <>
            <svg viewBox="0 0 256 200" className="w-full overflow-visible" aria-hidden>
              <defs>
                <marker id="bp-arrow" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                  <path d="M0 0 6 3 0 6z" fill="#fff" />
                </marker>
              </defs>
              <line x1={span.x1} y1="10" x2={span.x2} y2="10" stroke="#fff" strokeWidth=".8" markerStart="url(#bp-arrow)" markerEnd="url(#bp-arrow)" />
              <text x="128" y="6" textAnchor="middle" className="fill-white font-mono text-[9px] tracking-[0.06em]">
                WINGSPAN {specs.wingspanFt} FT
              </text>
              <svg x="58" y="14" width="140" height="120" viewBox="0 0 24 24">
                <path ref={topRef} d={planePath(plane.typeCode)} fill="none" stroke="#fff" strokeWidth=".22" />
              </svg>
              <svg x="20" y="138" width="150" height="62" viewBox="0 5 24 11">
                <path d={SIDE_VIEW} fill="none" stroke="#fff" strokeWidth=".22" />
              </svg>
              <line x1="33" y1="198" x2="163" y2="198" stroke="#fff" strokeWidth=".8" markerStart="url(#bp-arrow)" markerEnd="url(#bp-arrow)" />
              <text x="98" y="207" textAnchor="middle" className="fill-white font-mono text-[9px] tracking-[0.06em]">
                LENGTH {specs.lengthFt} FT
              </text>
              <svg x="180" y="146" width="66" height="44" viewBox="0 3 24 14">
                <path d={FRONT_VIEW} fill="none" stroke="#fff" strokeWidth=".3" />
              </svg>
              <text x="213" y="140" textAnchor="middle" className="fill-white font-mono text-[9px] tracking-[0.06em]">
                HEIGHT {specs.heightFt} FT
              </text>
            </svg>
            <dl className="mt-auto border border-white/70 font-mono text-[10px] uppercase">
              <TitleRow label="Type" value={plane.typeName} />
              <TitleRow label="Engines" value={specs.engines} />
              <TitleRow label="Seats" value={specs.seats} />
              <TitleRow label="Range · cruise" value={`${specs.rangeMi.toLocaleString()} mi · ${specs.cruiseMph} mph`} />
              {no != null && <TitleRow label="Card" value={`No. ${String(no).padStart(3, '0')}/${CARD_SET_SIZE}`} />}
            </dl>
          </>
        ) : (
          <div className="m-auto max-w-[80%] text-center">
            <p className="font-mono text-xs uppercase tracking-[0.08em] text-white/60">No blueprint on file</p>
            <p className="mt-2 text-sm text-white/85">
              {plane.typeCode ? `We don't have specs for the ${plane.typeName} yet.` : "This plane isn't broadcasting its model, so there's no drawing for it."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function TitleRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-2 border-t border-white/35 px-[7px] py-[3px] first:border-t-0">
      <dt className="shrink-0 text-white/60">{label}</dt>
      <dd className="truncate text-right">{value}</dd>
    </div>
  );
}
