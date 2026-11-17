import { AIRCRAFT_TYPES, SPOTTER_MAX_RULES, SPOTTER_RADII_KM, type SpotterRuleKind } from '@tw/shared';
import { Plus, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Button, Segmented } from '../components/Button.tsx';
import { HomeStatus } from '../components/HomeStatus.tsx';
import { matchSentence, useSpotter, useSpotterAirlines, useSpotterRules } from '../lib/spotter.tsx';
import { useSpot } from '../lib/spot.tsx';

const KIND_LABEL: Record<SpotterRuleKind, string> = {
  type: 'Aircraft type',
  airline: 'Airline',
  tier: 'Rarity',
  registration: 'Registration',
};
const TYPE_OPTIONS = Object.entries(AIRCRAFT_TYPES)
  .map(([code, t]) => ({ code, name: t.name }))
  .sort((a, b) => a.name.localeCompare(b.name));

/**
 * Spotter alerts: rules like "any 747", "any Lufthansa", "anything Rare or rarer" or one tail
 * number, each with how far from home to watch. Matches show here and pop up anywhere in Tailwind.
 */
export function SpotterPage() {
  const { spot } = useSpot();
  const spotter = useSpotter();
  const rules = spotter.data?.rules ?? [];
  const matches = spotter.data?.matches ?? [];
  const { remove } = useSpotterRules();

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl px-4 pb-20 pt-10 lg:px-8">
        <h1 className="text-5xl leading-none">Spotter alerts</h1>
        <p className="mt-3 max-w-prose text-lg text-ink-muted">
          Tell Tailwind which planes you care about. When one comes near home, it shows up here and as a pop-up while Tailwind is open.
        </p>

        {!spot && (
          <section className="mt-10 border-t border-cloud-200 pt-6">
            <p className="max-w-prose text-lg">Alerts are measured from your home, so set it first.</p>
            <HomeStatus className="mt-3" />
          </section>
        )}

        {spot && rules.length > 0 && (
          <section aria-label="Near you now" data-tour="spotter-matches" className="mt-10 border-t border-cloud-200 pt-6">
            <h2 className="text-2xl">Near you now</h2>
            {matches.length === 0 ? (
              <p className="mt-2 text-ink-muted">Nothing matching your rules is near home right now. Leave Tailwind open and you’ll get a pop-up.</p>
            ) : (
              <ul className="mt-3 border-t border-cloud-200">
                {matches.map((m) => (
                  <li key={m.hex} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-cloud-200 py-3">
                    <div className="min-w-0">
                      <p className="font-display text-xl font-medium">
                        {m.airlineName ?? m.callsign} {m.typeName} <span className="text-ink-faint">{m.callsign}</span>
                      </p>
                      <p className="text-ink-muted">{matchSentence(m)}</p>
                      <p className="mt-0.5 text-sm text-ink-faint">Matches “{m.ruleLabel}”</p>
                    </div>
                    <Link
                      to={`/map?plane=${m.hex}`}
                      className="shrink-0 font-medium text-ink underline decoration-cloud-300 underline-offset-4 hover:decoration-ink"
                    >
                      Show on map
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section aria-label="Your rules" data-tour="spotter-rules" className="mt-10 border-t border-cloud-200 pt-6">
          <h2 className="text-2xl">Your rules</h2>
          {rules.length === 0 ? (
            <p className="mt-2 text-ink-muted">No rules yet. Add one below, for example any Boeing 747 within 100 km.</p>
          ) : (
            <ul className="mt-3 border-t border-cloud-200">
              {rules.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-4 border-b border-cloud-200 py-2.5">
                  <p>
                    {r.label} <span className="text-ink-muted">within {r.radiusKm} km</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => void remove(r.id)}
                    aria-label={`Delete rule: ${r.label}`}
                    title="Delete rule"
                    className="flex size-9 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-cloud-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-dark"
                  >
                    <X size={18} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {rules.length < SPOTTER_MAX_RULES ? (
          <AddRule />
        ) : (
          <p className="mt-6 text-ink-muted">You have the most rules allowed ({SPOTTER_MAX_RULES}). Delete one to add another.</p>
        )}

        <p className="mt-10 max-w-prose border-t border-cloud-200 pt-6 text-sm text-ink-muted">
          Pop-ups only appear while Tailwind is open in a tab; there are no push notifications. “Passes within 5 km” is a forecast from
          the plane’s current speed and heading, so turns and landings can change it.
        </p>
      </div>
    </div>
  );
}

function AddRule() {
  const [kind, setKind] = useState<SpotterRuleKind>('type');
  const [value, setValue] = useState('');
  const [tier, setTier] = useState('rare');
  const [radius, setRadius] = useState<string>('100');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { add } = useSpotterRules();
  const airlines = useSpotterAirlines();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v = kind === 'tier' ? tier : value;
    if (!v.trim()) return setError('Fill in what to watch for.');
    setSaving(true);
    const problem = await add(kind, v, Number(radius));
    setSaving(false);
    setError(problem);
    if (!problem) setValue('');
  };

  const input =
    'mt-1.5 h-10 w-full max-w-sm rounded-lg border border-cloud-300 bg-white px-3 font-display text-lg uppercase placeholder:normal-case placeholder:text-ink-faint focus:border-ink focus:outline-none';

  return (
    <section aria-label="Add a rule" data-tour="spotter-add" className="mt-10 border-t border-cloud-200 pt-6">
      <h2 className="text-2xl">Add a rule</h2>
      <form onSubmit={(e) => void submit(e)} className="mt-4 space-y-5">
        <div>
          <p className="text-sm font-medium text-ink-muted">Watch for</p>
          <div className="mt-1.5">
            <Segmented
              label="Rule kind"
              value={kind}
              onChange={(k) => {
                setKind(k);
                setValue('');
                setError(null);
              }}
              options={(Object.keys(KIND_LABEL) as SpotterRuleKind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))}
            />
          </div>
        </div>

        {kind === 'type' && (
          <label className="block">
            <span className="text-sm font-medium text-ink-muted">Type code, or its start for a whole family</span>
            <input className={input} list="spotter-types" value={value} onChange={(e) => setValue(e.target.value)} placeholder="B748, or B74 for every 747" maxLength={4} />
            <datalist id="spotter-types">
              {TYPE_OPTIONS.map((t) => (
                <option key={t.code} value={t.code}>
                  {t.name}
                </option>
              ))}
            </datalist>
          </label>
        )}
        {kind === 'airline' && (
          <label className="block">
            <span className="text-sm font-medium text-ink-muted">Airline (3-letter code)</span>
            <input className={input} list="spotter-airlines" value={value} onChange={(e) => setValue(e.target.value)} placeholder="DLH for Lufthansa" maxLength={3} />
            <datalist id="spotter-airlines">
              {(airlines.data ?? []).map((a) => (
                <option key={a.icao} value={a.icao}>
                  {a.name}
                </option>
              ))}
            </datalist>
          </label>
        )}
        {kind === 'tier' && (
          <div>
            <p className="text-sm font-medium text-ink-muted">Anything at least this rare</p>
            <div className="mt-1.5">
              <Segmented
                label="Rarity"
                value={tier}
                onChange={setTier}
                options={[
                  { value: 'uncommon', label: 'Uncommon' },
                  { value: 'rare', label: 'Rare' },
                  { value: 'epic', label: 'Epic' },
                  { value: 'legendary', label: 'Legendary' },
                ]}
              />
            </div>
          </div>
        )}
        {kind === 'registration' && (
          <label className="block">
            <span className="text-sm font-medium text-ink-muted">Registration (tail number)</span>
            <input className={input} value={value} onChange={(e) => setValue(e.target.value)} placeholder="N12345 or D-ABYA" maxLength={12} />
          </label>
        )}

        <div>
          <p className="text-sm font-medium text-ink-muted">Within this distance of home</p>
          <div className="mt-1.5">
            <Segmented
              label="Distance from home"
              value={radius}
              onChange={setRadius}
              options={SPOTTER_RADII_KM.map((r) => ({ value: String(r), label: `${r} km` }))}
            />
          </div>
        </div>

        {error && (
          <p role="alert" className="text-ink">
            {error}
          </p>
        )}
        <Button type="submit" variant="dark" icon={Plus} loading={saving}>
          Add rule
        </Button>
      </form>
    </section>
  );
}
