import { AIRCRAFT_TYPES, cardNumber } from '@tw/shared';
import { Radar } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { buttonClass, Segmented } from '../components/Button.tsx';
import { Logbook } from '../components/Logbook.tsx';
import { CardCarousel } from '../components/CardCarousel.tsx';
import { PilotCard } from '../components/PilotCard.tsx';
import { PlaneCard, type CardMetric, type CardPlane } from '../components/PlaneCard.tsx';
import { usePilot, type LocalCatch } from '../lib/catches.ts';
import { TIER_RANK } from '../lib/format.ts';
import { AIRLINER_TYPES, hangarTypes, typeFullName, type TypeEntry } from '../lib/hangar.ts';

type Order = 'most' | 'rarest' | 'newest' | 'number';
const ORDERS: { value: Order; label: string }[] = [
  { value: 'most', label: 'Most caught' },
  { value: 'rarest', label: 'Rarest' },
  { value: 'newest', label: 'Newest' },
  { value: 'number', label: 'Card no.' },
];

/** What we know about one type you've caught, beyond TypeEntry: for its card and the line under it. */
interface CardInfo {
  t: TypeEntry;
  plane: CardPlane;
  metrics: CardMetric[];
  first: number;
  latest: number;
  airlines: string[];
}

const shortDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

function cardInfo(t: TypeEntry, catches: LocalCatch[]): CardInfo {
  const mine = catches.filter((c) => c.typeCode === t.code);
  const first = Math.min(...mine.map((c) => c.caughtAt));
  const latest = Math.max(...mine.map((c) => c.caughtAt));
  const airlines = [...new Set(mine.map((c) => c.airlineName ?? c.airlineIcao))];
  const bestXp = Math.max(...mine.map((c) => c.xp));
  const b = t.best;
  return {
    t,
    first,
    latest,
    airlines,
    plane: {
      hex: b.hex,
      tier: t.tier,
      typeCode: t.code,
      typeName: b.typeName,
      airlineName: b.airlineName ?? null,
      airlineIcao: b.airlineIcao,
      photo: b.photoUrl ? { url: b.photoUrl, credit: b.photoCredit ?? null, link: null } : null,
    },
    metrics: [
      { label: 'First caught', value: shortDate(first) },
      { label: 'Best', value: String(bestXp), unit: 'xp' },
      { label: 'Airlines', value: String(airlines.length) },
    ],
  };
}

/**
 * The Hangar (redesigned 2026-12-09): your collection as trading cards on a turntable, one card per
 * type you've caught, with the front card's name and one line under it, and your pilot card (rank and
 * XP) apart from them. Rank and XP live in the profile menu. The Logbook tab (back 2026-12-16, a new
 * one: games won and lost, and your record perks; Logbook.tsx) sits beside the cards; #logbook opens it.
 */
export function HangarPage() {
  const { catches, level } = usePilot();
  const { hash } = useLocation();
  const navigate = useNavigate();
  const [order, setOrder] = useState<Order>('most');
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [tab, setTab] = useState<'cards' | 'logbook'>(() => (hash === '#logbook' ? 'logbook' : 'cards'));


  const cards = useMemo(() => {
    const list = hangarTypes(catches).map((t) => cardInfo(t, catches));
    const by: Record<Order, (a: CardInfo, b: CardInfo) => number> = {
      most: () => 0, // hangarTypes is already most caught first
      rarest: (a, b) => TIER_RANK[b.t.tier] - TIER_RANK[a.t.tier] || b.t.count - a.t.count,
      newest: (a, b) => b.latest - a.latest,
      number: (a, b) => (cardNumber(a.t.code) ?? 999) - (cardNumber(b.t.code) ?? 999),
    };
    return [...list].sort(by[order]);
  }, [catches, order]);

  // A new order starts from the first card; any move turns the card face up again.
  useEffect(() => setIndex(0), [order]);
  useEffect(() => setFlipped(false), [index, order]);

  // #settings has its own page now; any other old section link just lands on the cards.
  const key = hash.replace('#', '');
  useEffect(() => {
    if (key === 'settings') navigate('/settings', { replace: true });
  }, [key, navigate]);

  const at = Math.min(index, cards.length - 1);
  const front = cards[at];

  return (
    <div className="h-full overflow-y-auto">
      <div className="page pt-6">
        <section id="hangar-cards" aria-labelledby="hangar-title">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <div>
              <h1 id="hangar-title" className="text-4xl leading-none lg:text-5xl">
                Hangar
              </h1>
              <p className="mt-2 font-mono text-sm uppercase text-ink-muted">
                {cards.length} of {AIRLINER_TYPES} types · {catches.length.toLocaleString()} {catches.length === 1 ? 'catch' : 'catches'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Segmented<'cards' | 'logbook'>
                size="sm"
                label="Show"
                value={tab}
                onChange={setTab}
                options={[
                  { value: 'cards', label: 'Cards' },
                  { value: 'logbook', label: 'Logbook' },
                ]}
              />
              {tab === 'cards' && cards.length > 1 && <Segmented size="sm" label="Order the cards" options={ORDERS} value={order} onChange={setOrder} />}
            </div>
          </div>

          {tab === 'logbook' && <Logbook />}

          {/* Your pilot card stands apart from the planes: to the left of them on a computer, under
              them on a phone. */}
          {/* With no planes yet, the pilot card and the note under it sit in the middle of the page. */}
          <div className={`mt-6 ${tab === 'cards' ? 'flex' : 'hidden'} flex-col gap-12 ${front ? 'lg:flex-row lg:items-start lg:gap-10' : 'items-center text-center'}`}>
            <div data-tour="hangar-pilot" className={`mx-auto w-full max-w-[250px] shrink-0 ${front ? 'order-last lg:order-first lg:mx-0 lg:mt-2' : ''}`}>
              <p className="mb-2 font-mono text-xs uppercase tracking-wide text-ink-faint">Your pilot card</p>
              <PilotCard />
              <Link to="/ranks" className={buttonClass('secondary', 'sm', 'mt-3 w-full justify-center')}>
                Ranks and unlocks
              </Link>
            </div>
            <div className="min-w-0 flex-1">
          {!front ? (
            <EmptyCollection />
          ) : (
            <>
              <div data-tour="hangar-carousel">
                <CardCarousel
                  count={cards.length}
                  index={at}
                  onIndex={setIndex}
                  onFrontTap={() => setFlipped((f) => !f)}
                  label="Your cards"
                  renderCard={(i, isFront) => {
                    const c = cards[i]!;
                    return <PlaneCard plane={c.plane} metrics={c.metrics} flipped={isFront && flipped} inHangar={c.t.count} ribbons={c.t.ribbons} level={level} />;
                  }}
                />
              </div>
              <FrontCard info={front} />
            </>
          )}
            </div>
          </div>
        </section>

      </div>
    </div>
  );
}

/** The card at the front, in words: its full name, then how often and since when. */
function FrontCard({ info }: { info: CardInfo }) {
  const { t, first } = info;
  return (
    <div data-tour="hangar-details" className="mx-auto mt-6 max-w-xl text-center" aria-live="polite">
      <h2 className="text-3xl leading-tight">{typeFullName(t.code, AIRCRAFT_TYPES[t.code]?.name ?? t.name)}</h2>
      <p className="mt-1.5 font-mono text-sm uppercase tracking-wide text-ink-muted">
        Caught {t.count === 1 ? 'once' : `${t.count}×`} · since {shortDate(first)}
      </p>
    </div>
  );
}

function EmptyCollection() {
  return (
    <div className="mt-5">
      <p className="font-medium">No catches yet.</p>
      <p className="mx-auto mt-1 max-w-lg text-ink-muted">Catch a plane flying inside one of your active zones and it starts your collection, your XP and your ribbons.</p>
      <Link to="/" className={buttonClass('primary', 'md', 'mt-3 inline-flex')}>
        <Radar size={18} strokeWidth={2} aria-hidden /> Find a plane to catch
      </Link>
    </div>
  );
}
