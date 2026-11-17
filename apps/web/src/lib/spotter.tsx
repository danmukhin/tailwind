import { useQuery, useQueryClient } from '@tanstack/react-query';
import { OVERFLIGHT_RANGE_KM, type SpotterMatch, type SpotterResponse, type SpotterRuleKind } from '@tw/shared';
import { Binoculars } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { useToast } from '../components/Toaster.tsx';
import { fmtEta } from './alerts.tsx';
import { compass, INK } from './format.ts';
import { pilotId } from './pilot.ts';
import { fmtFt } from './skyFormat.ts';
import { useSpot } from './spot.tsx';

/** Your spotter rules and the live planes near home that match them. Refreshes with the live data. */
export function useSpotter() {
  const { spot } = useSpot();
  return useQuery({
    queryKey: ['spotter', spot?.lat.toFixed(2), spot?.lon.toFixed(2)],
    queryFn: async () => {
      const res = await fetch(`/api/spotter?pilotId=${pilotId()}`);
      if (!res.ok) throw new Error(`spotter → ${res.status}`);
      return (await res.json()) as SpotterResponse;
    },
    refetchInterval: 10_000,
    placeholderData: (prev) => prev,
  });
}

export function useSpotterAirlines() {
  return useQuery({
    queryKey: ['spotter-airlines'],
    queryFn: async () => (await (await fetch('/api/spotter/airlines')).json()) as { icao: string; name: string }[],
    staleTime: 60 * 60_000,
  });
}

/** Add, change and remove rules; the rules and matches refresh straight after. */
export function useSpotterRules() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ['spotter'] });
  return {
    async add(kind: SpotterRuleKind, value: string, radiusKm: number): Promise<string | null> {
      const res = await fetch('/api/spotter/rules', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pilotId: pilotId(), kind, value, radiusKm }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      await refresh();
      return res.ok ? null : (body.error ?? 'Couldn’t save that rule.');
    },
    async remove(id: number) {
      await fetch(`/api/spotter/rules/${id}?pilotId=${pilotId()}`, { method: 'DELETE' });
      await refresh();
    },
  };
}

/** "34 km NE of home at 8,000 ft. Passes within 5 km of home in about 6 min." */
export function matchSentence(m: SpotterMatch) {
  const where = `${Math.round(m.distanceKm)} km ${compass(m.bearingDeg)} of home at ${fmtFt(m.altitudeFt)}.`;
  if (m.overheadInS === 0) return `${where} Within ${OVERFLIGHT_RANGE_KM} km of home now.`;
  if (m.overheadInS != null) return `${where} Passes within ${OVERFLIGHT_RANGE_KM} km of home ${fmtEta(m.overheadInS)}.`;
  if (m.closestKm != null && m.closestKm < m.distanceKm - 1) return `${where} Closest about ${Math.round(m.closestKm)} km away.`;
  return where;
}

/** More new matches than this in one refresh get a single summary pop-up. */
const MAX_SEPARATE = 2;

/** Mount once (in App): a pop-up the first time each plane matches one of your rules. */
export function useSpotterToasts() {
  const spotter = useSpotter();
  const { show } = useToast();
  const navigate = useNavigate();
  const announced = useRef(new Set<string>());

  useEffect(() => {
    const fresh = (spotter.data?.matches ?? []).filter((m) => !announced.current.has(`${m.ruleId}:${m.hex}`));
    fresh.forEach((m) => announced.current.add(`${m.ruleId}:${m.hex}`));
    // A new rule can match many planes at once: one summary instead of a stack of pop-ups.
    if (fresh.length > MAX_SEPARATE) {
      show({
        id: `spotter-batch-${Date.now()}`,
        icon: Binoculars,
        accent: INK,
        title: `${fresh.length} planes match your spotter rules`,
        body: `The closest is ${fresh[0]!.airlineName ?? fresh[0]!.callsign} ${fresh[0]!.typeName}, ${Math.round(fresh[0]!.distanceKm)} km from home.`,
        action: { label: 'See them', onClick: () => navigate('/spotter') },
      });
      return;
    }
    for (const m of fresh) {
      show({
        id: `spotter-${m.hex}`,
        icon: Binoculars,
        accent: INK,
        title: m.ruleLabel,
        body: (
          <>
            <span className="font-medium text-ink">
              {m.airlineName ?? m.callsign} {m.typeName}
            </span>{' '}
            {matchSentence(m)}
          </>
        ),
        action: { label: 'Show on map', onClick: () => navigate(`/map?plane=${m.hex}`) },
      });
    }
  }, [spotter.data, show, navigate]);
}
