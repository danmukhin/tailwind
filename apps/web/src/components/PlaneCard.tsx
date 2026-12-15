import { AIRCRAFT_TYPES, CARD_SET_SIZE, cardFinishFor, cardNumber, splitModel, TYPE_SPECS, type NearbyAircraft, type RarityTier } from '@tw/shared';
import { Check, Flag, Hourglass, Sparkles, Trophy, type LucideIcon } from 'lucide-react';
import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ageYears, planePath, TIER_HEX, TIER_INK } from '../lib/format.ts';
import { cockpitPosition, useNoseFix } from '../lib/noseSide.ts';
import { RIBBONS, type RibbonId } from '../lib/ribbons.ts';
import { NoPhoto } from './NoPhoto.tsx';
import { RarityMark } from './RarityMark.tsx';

/**
 * A plane as a trading card (decided 2026-12-09). Front: solid rarity colour with the model as big
 * numbers above and below the whole photo ("737" / "800"), the airline beside the lower number, the
 * card number and three figures along the bottom. Bookmark tabs hang from the top-right edge: how many of the type
 * are in your Hangar, then more for what's special about this plane (NEW TYPE, CAUGHT, NEW
 * AIRLINE…, from lib/ribbons.ts, each in its colour). Back: the type as a blueprint (top and side
 * views with wingspan, length and height, and a title block of specs). Foil all over, stronger the
 * rarer the card, catching the light as the mouse moves; nothing moves on its own.
 */
/** What a card needs to know about its plane: a live one, or a type in your Hangar. */
export type CardPlane = Pick<NearbyAircraft, 'hex' | 'tier' | 'typeCode' | 'typeName' | 'airlineName' | 'airlineIcao' | 'photo'>;

/** One of the three figures across the top of the card's panel. */
export interface CardMetric {
  label: string;
  value: string;
  unit?: string;
}

/** A live plane's figures: altitude, speed in mph, and the airframe's age. */
export function liveMetrics(plane: NearbyAircraft): CardMetric[] {
  return [
    { label: 'Altitude', value: plane.onGround ? 'GND' : plane.altitudeFt.toLocaleString(), unit: plane.onGround ? undefined : 'ft' },
    {
      label: 'Speed',
      value: plane.groundSpeedKt != null ? String(Math.round(plane.groundSpeedKt * MPH_PER_KT)) : '—',
      unit: plane.groundSpeedKt != null ? 'mph' : undefined,
    },
    { label: 'Age', value: plane.yearBuilt != null ? String(ageYears(plane.yearBuilt)) : '—', unit: plane.yearBuilt != null ? 'yrs' : undefined },
  ];
}

interface PlaneCardProps {
  plane: CardPlane;
  /** The three figures across the top of the panel (liveMetrics for a live plane). */
  metrics: CardMetric[];
  flipped: boolean;
  /** Planes of this type in your Hangar. */
  inHangar: number;
  /** What's special about this plane (lib/ribbons.ts), most important first: shown as bookmark tabs. */
  ribbons: RibbonId[];
  /** Small controls laid over the photo's bottom-right corner (the ride-along button). */
  photoAction?: ReactNode;
  /** Your level: higher levels give your cards a finish (levels.ts `cardFinishFor`). */
  level?: number;
}

const MPH_PER_KT = 1.15078;
/** Navy, for the Hangar tab and the small cards. */
export const CARD_NAVY = '#131D38';
const NAVY = CARD_NAVY;

/** Each rarity's colour for frames and rings elsewhere (rare takes its darker ink). */
export const FRAME: Record<RarityTier, string> = {
  common: TIER_HEX.common,
  uncommon: TIER_HEX.uncommon,
  rare: TIER_INK.rare,
  epic: TIER_HEX.epic,
  legendary: TIER_HEX.legendary,
};

// Memoised: the Hangar's carousel re-renders as it spins, and its cards' props don't change.
export const PlaneCard = memo(function PlaneCard({ plane, metrics, flipped, inHangar, ribbons, photoAction, level = 1 }: PlaneCardProps) {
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
          <CardFront plane={plane} metrics={metrics} inHangar={inHangar} ribbons={ribbons} photoAction={photoAction} level={level} hidden={flipped} />
          <CardBack plane={plane} level={level} hidden={!flipped} />
        </div>
      </div>
    </div>
  );
});

/** How strong the card's foil is: faint on commons, full on epics and legendaries (gold). */
const FOIL: Record<RarityTier, number> = { common: 0.4, uncommon: 0.6, rare: 0.8, epic: 1, legendary: 1 };

/**
 * The front, "big numbers" (decided 2026-12-10): solid rarity colour, and the model split in two as
 * the artwork ("737" above the photo, "800" below it, as big as the card's width allows). The photo
 * runs edge to edge across the middle in its own 3:2 shape, so the whole plane is on the card. The
 * rarity and airline beside the lower number, the card number and three figures along the bottom. Foil over the whole card, stronger the rarer it is.
 */
function CardFront({ plane, metrics, inHangar, ribbons, photoAction, level, hidden }: Omit<PlaneCardProps, 'flipped'> & { hidden: boolean }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  // Planespotters' image server can be slow: show the silhouette until the photo has arrived.
  const [photoLoaded, setPhotoLoaded] = useState(false);
  // A photo that fails gets one more try a few seconds later (the image server sometimes drops a
  // request when a page asks for many at once).
  const [attempt, setAttempt] = useState(0);
  // The same card shows plane after plane (flipping through the hand): start each one fresh, so one
  // broken photo doesn't hide the next plane's.
  const url = plane.photo?.url;
  const [shownUrl, setShownUrl] = useState(url);
  if (url !== shownUrl) {
    setShownUrl(url);
    setPhotoFailed(false);
    setPhotoLoaded(false);
    setAttempt(0);
  }
  useEffect(() => {
    if (attempt !== 1) return;
    const t = setTimeout(() => setAttempt(2), 3000);
    return () => clearTimeout(t);
  }, [attempt]);
  const photo = !photoFailed && attempt !== 1 ? plane.photo : null;
  const fix = useNoseFix(photo?.url);
  // The model without its maker ("737 MAX 8"): the rarity line above it says enough.
  const typeName = plane.typeCode ? (AIRCRAFT_TYPES[plane.typeCode]?.name ?? plane.typeName) : 'Model not broadcast';
  const [upper, lower] = plane.typeCode ? splitModel(typeName) : ['?', 'Unknown'];
  const tabs = bookmarkTabs(plane.typeCode, inHangar, ribbons);
  const tabCount = (tabs.count ? 1 : 0) + tabs.shown.length;
  // The lower number shares its row with the rarity and airline. The upper one keeps clear of the
  // bookmark tabs, and gives way when a narrow card runs out of height (fitted second, so it knows).
  const lowerRef = useFitWidth(lower, 0, (w) => ({ max: (w - 32) * 0.62, cap: w * 0.17 }));
  const upperRef = useFitWidth(upper, tabCount, (w) => ({ max: w - 32 - (tabCount ? tabCount * 52 + 6 : 0), cap: w * 0.37 }), true);
  const no = cardNumber(plane.typeCode);
  const finish = cardFinishFor(level ?? 1);
  const airline = plane.airlineName ?? plane.airlineIcao ?? 'Unknown airline';

  return (
    <div className="card-face flex flex-col overflow-hidden rounded-[15px] text-white shadow-float" style={{ background: TIER_INK[plane.tier] }} aria-hidden={hidden}>
      <h2 className="sr-only">{typeName}</h2>
      <div data-flip-text className="px-3.5 pt-3.5">
        <p ref={upperRef} aria-hidden className="w-max whitespace-nowrap font-display text-[80px] font-bold leading-[0.8] tracking-[-0.02em]">
          {upper}
        </p>
      </div>

      <div data-flip-photo className="relative mt-[2.5%] aspect-[3/2] w-full shrink-0 overflow-hidden">
        {(!photo || !photoLoaded) && <NoPhoto tier={plane.tier} typeCode={plane.typeCode} />}
        {photo && (
          <img
            key={`${plane.hex}-${attempt}`}
            data-flip-zoom
            // A cached photo can finish before React listens for "load", so check on mount too.
            ref={(el) => {
              if (el?.complete && el.naturalWidth > 0 && !photoLoaded) setPhotoLoaded(true);
            }}
            src={attempt ? `${photo.url}${photo.url.includes('?') ? '&' : '?'}retry=1` : photo.url}
            alt={`${plane.airlineName ?? plane.airlineIcao} ${plane.typeName}`}
            draggable={false}
            className={`relative size-full select-none object-cover transition-opacity duration-300 ${photoLoaded ? 'opacity-100' : 'opacity-0'}`}
            // Nearly every photo is already 3:2; an odd-shaped one is slid to keep the cockpit.
            style={{ objectPosition: cockpitPosition(fix) }}
            onLoad={() => setPhotoLoaded(true)}
            onError={() => (attempt === 0 ? setAttempt(1) : setPhotoFailed(true))}
          />
        )}
        <div className="absolute inset-x-2.5 bottom-2 flex items-end justify-between gap-2">
          {/* Planespotters asks for the photographer's name wherever a photo is shown. */}
          <span className="card-words min-w-0 truncate text-[10px] text-white/90">
            {photo?.credit && photoLoaded && (
              <>
                {photo.similar && 'Similar plane · '}© {photo.credit}
              </>
            )}
          </span>
          {photoAction}
        </div>
      </div>

      <div data-flip-text className="flex items-end gap-3 px-4 pt-[2.5%]">
        <div className="min-w-0 flex-1 pb-[2px]">
          <RarityMark tier={plane.tier} onDark className="!text-white font-mono !font-normal text-xs uppercase tracking-[0.08em]" />
          <p className="mt-1 truncate font-display text-[17px] font-semibold leading-tight text-white/90">{airline}</p>
        </div>
        <p ref={lowerRef} aria-hidden className="w-max shrink-0 whitespace-nowrap font-display text-[60px] font-bold leading-[0.8] tracking-[-0.01em]">
          {lower}
        </p>
      </div>

      <dl data-flip-text className="mt-auto flex items-end pt-2.5 justify-between gap-2 px-4 pb-3.5">
        <Metric label="Card" value={no != null ? String(no).padStart(3, '0') : '—'} unit={no != null ? `/${CARD_SET_SIZE}` : undefined} />
        {metrics.map((m) => (
          <Metric key={m.label} label={m.label} value={m.value} unit={m.unit} />
        ))}
      </dl>

      <div aria-hidden className={`card-holo ${plane.tier === 'legendary' ? 'card-holo-gold' : ''}`} style={{ opacity: finish.fullShine ? 1 : FOIL[plane.tier] }} />
      {/* Your level's edge: silver, gold, prism, then black and gold (levels.ts) */}
      {finish.edge !== 'none' && <div aria-hidden className={`card-edge card-edge-${finish.edge}`} />}
      <Bookmarks typeCode={plane.typeCode} inHangar={inHangar} ribbons={ribbons} />
      {(plane.tier === 'epic' || plane.tier === 'legendary') && <div aria-hidden className="foil-sparkle" />}
    </div>
  );
}

/** What each bookmark tab says: a big word or mark on top, a small label under it. */
const MARK: Record<RibbonId, { big: string | LucideIcon; small: string }> = {
  caught: { big: Check, small: 'CAUGHT' },
  'new-type': { big: 'NEW', small: 'TYPE' },
  'new-airline': { big: 'NEW', small: 'AIRLINE' },
  record: { big: Trophy, small: 'RECORD' },
  vintage: { big: Hourglass, small: 'VINTAGE' },
  'brand-new': { big: Sparkles, small: 'BRAND NEW' },
  first: { big: Flag, small: 'FIRST' },
};

/**
 * Bookmark tabs hanging from the photo's top edge, from the right: your Hangar count for the type
 * (unless it's a new type, which gets its own red tab), then the plane's ribbons: three tabs at most.
 */
function bookmarkTabs(typeCode: string | null, inHangar: number, ribbons: RibbonId[]) {
  // Three tabs at most, so they stay off most of the card.
  const count = typeCode != null && inHangar > 0 && !ribbons.includes('new-type');
  return { count, shown: ribbons.slice(0, count ? 2 : 3) };
}

function Bookmarks({ typeCode, inHangar, ribbons }: { typeCode: string | null; inHangar: number; ribbons: RibbonId[] }) {
  const { count, shown } = bookmarkTabs(typeCode, inHangar, ribbons);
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
      <dt className="whitespace-nowrap font-mono text-[9px] uppercase leading-none tracking-[0.07em] text-white/80">{label}</dt>
      <dd className="mt-1.5 whitespace-nowrap leading-none">
        <span className="font-mono text-[15px] leading-none">{value}</span>
        {unit && <span className="ml-0.5 text-[10px] font-semibold uppercase text-white/70">{unit}</span>}
      </dd>
    </div>
  );
}

/**
 * Sizes one line of big lettering to fill the room it's given, measured from the card's width:
 * `room(w)` says how wide it may be and the largest size it may take (so "MD" doesn't fill the card).
 * `key` re-fits when something else changes that room (how many bookmark tabs there are). With
 * `giveWay`, it then shrinks until everything on the card fits its height.
 */
function useFitWidth(text: string, key: number, room: (w: number) => { max: number; cap: number }, giveWay = false) {
  const ref = useRef<HTMLParagraphElement>(null);
  const roomRef = useRef(room);
  roomRef.current = room;
  useLayoutEffect(() => {
    const el = ref.current;
    const face = el?.closest<HTMLElement>('.card-face');
    if (!el || !face) return;
    const fit = () => {
      const w = face.clientWidth;
      el.style.fontSize = '100px';
      const natural = el.scrollWidth;
      if (!(w > 0 && natural > 0)) return;
      const { max, cap } = roomRef.current(w);
      let size = Math.max(12, Math.min(Math.floor(cap), Math.floor((100 * max) / natural)));
      el.style.fontSize = `${size}px`;
      // Measured from layout, not scrollHeight: the entrance animation nudges the words with
      // transforms, which would look like overflow.
      const last = face.querySelector<HTMLElement>(':scope > dl');
      while (giveWay && last && last.offsetTop + last.offsetHeight > face.clientHeight + 1 && size > 32) {
        size -= 2;
        el.style.fontSize = `${size}px`;
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(face);
    void document.fonts?.ready.then(fit);
    return () => ro.disconnect();
  }, [text, key]);
  return ref;
}

/** Side and front views for the blueprint: one simple drawing for every type, for now. */
const SIDE_VIEW = 'M2 13.2 C2 12 3.2 11.2 5 11.2 L18.5 11.2 L21.5 6.5 L23 6.5 L22.2 11.6 C22.2 12.8 21.4 13.6 20 13.6 L5 13.8 C3.2 13.8 2 13.6 2 13.2Z M9 13.4 L13.5 13.4 L12.5 15 L9.6 15Z';
const FRONT_VIEW =
  'M12 9.2 a2.6 2.6 0 1 1 0 5.2 a2.6 2.6 0 1 1 0-5.2Z M1 12.6 L9.5 11.6 L9.5 12.6 L1 13.3Z M23 12.6 L14.5 11.6 L14.5 12.6 L23 13.3Z M11.6 4 L12.4 4 L12.4 9.4 L11.6 9.4Z M6.6 13.2 a1.1 1.1 0 1 1 0 2.2 a1.1 1.1 0 1 1 0-2.2Z M17.4 13.2 a1.1 1.1 0 1 1 0 2.2 a1.1 1.1 0 1 1 0-2.2Z';

/** The back: the type as an engineering drawing, with its specs in a title block. */
/** The back's look by your level (levels.ts `CARD_BACKS`): blueprint, then logbook (16), then gold (25). */
const BACK_CLASS = { plain: 'blueprint text-white', logbook: 'back-logbook text-[#2A2620]', gold: 'back-gold text-[#F1CC63]' } as const;

function CardBack({ plane, level, hidden }: { plane: CardPlane; level: number; hidden: boolean }) {
  const back = cardFinishFor(level).back;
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
    <div className="card-face card-back overflow-hidden rounded-[15px] shadow-float" aria-hidden={hidden}>
      <div className={`${BACK_CLASS[back]} absolute inset-0 flex flex-col px-4 pb-4 pt-4`}>
        {specs ? (
          <>
            <svg viewBox="0 0 256 200" className="w-full overflow-visible" aria-hidden>
              <defs>
                <marker id="bp-arrow" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                  <path d="M0 0 6 3 0 6z" fill="currentColor" />
                </marker>
              </defs>
              <line x1={span.x1} y1="10" x2={span.x2} y2="10" stroke="currentColor" strokeWidth=".8" markerStart="url(#bp-arrow)" markerEnd="url(#bp-arrow)" />
              <text x="128" y="6" textAnchor="middle" className="fill-current font-mono text-[9px] tracking-[0.06em]">
                WINGSPAN {specs.wingspanFt} FT
              </text>
              <svg x="58" y="14" width="140" height="120" viewBox="0 0 24 24">
                <path ref={topRef} d={planePath(plane.typeCode)} fill="none" stroke="currentColor" strokeWidth=".22" />
              </svg>
              <svg x="20" y="138" width="150" height="62" viewBox="0 5 24 11">
                <path d={SIDE_VIEW} fill="none" stroke="currentColor" strokeWidth=".22" />
              </svg>
              <line x1="33" y1="198" x2="163" y2="198" stroke="currentColor" strokeWidth=".8" markerStart="url(#bp-arrow)" markerEnd="url(#bp-arrow)" />
              <text x="98" y="207" textAnchor="middle" className="fill-current font-mono text-[9px] tracking-[0.06em]">
                LENGTH {specs.lengthFt} FT
              </text>
              <svg x="180" y="146" width="66" height="44" viewBox="0 3 24 14">
                <path d={FRONT_VIEW} fill="none" stroke="currentColor" strokeWidth=".3" />
              </svg>
              <text x="213" y="140" textAnchor="middle" className="fill-current font-mono text-[9px] tracking-[0.06em]">
                HEIGHT {specs.heightFt} FT
              </text>
            </svg>
            <dl className="mt-auto border back-line-70 font-mono text-[10px] uppercase">
              <TitleRow label="Type" value={plane.typeName} />
              <TitleRow label="Engines" value={specs.engines} />
              <TitleRow label="Seats" value={specs.seats} />
              <TitleRow label="Range · cruise" value={`${specs.rangeMi.toLocaleString()} mi · ${specs.cruiseMph} mph`} />
              {no != null && <TitleRow label="Card" value={`No. ${String(no).padStart(3, '0')}/${CARD_SET_SIZE}`} />}
            </dl>
          </>
        ) : (
          <div className="m-auto max-w-[80%] text-center">
            <p className="font-mono text-xs uppercase tracking-[0.08em] opacity-60">No blueprint on file</p>
            <p className="mt-2 text-sm opacity-85">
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
    <div className="back-line-35 flex justify-between gap-2 border-t px-[7px] py-[3px] first:border-t-0">
      <dt className="shrink-0 opacity-60">{label}</dt>
      <dd className="truncate text-right">{value}</dd>
    </div>
  );
}
