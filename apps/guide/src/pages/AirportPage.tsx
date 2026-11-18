import { buildWalkGraph, findRoute, type GuideAirport, type GuideRoute } from '@tw/shared';
import maplibregl, { type Map as MlMap, type MapGeoJSONFeature } from 'maplibre-gl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { useAirport } from '../lib/api.ts';
import { addAirportLayers, COLORS, L, STYLE_URL, terminalBounds } from '../map/airportLayers.ts';
import { addRouteLayers, playWalk, type WalkPlayer } from '../map/walkAnimation.ts';

type Gate = { id: string; ref: string; terminal: string | null; lon: number; lat: number };

/** The slow orbit after the intro: degrees per frame. */
const ORBIT_DEG = 0.035;

const gateFrom = (f: MapGeoJSONFeature): Gate => {
  const [lon, lat] = (f.geometry as { coordinates: [number, number] }).coordinates;
  return { id: String(f.properties.id), ref: String(f.properties.ref ?? '?'), terminal: (f.properties.terminal as string) ?? null, lon, lat };
};

const fmtMin = (s: number) => `${Math.max(1, Math.round(s / 60))} min`;
const fmtMetres = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);

/**
 * Airport explorer: a 3D night view of one airport. Terminals are extruded, every gate is marked,
 * and the airport train is drawn in. Pick two gates and watch the walk between them: the route is
 * drawn, a walker follows it with the camera, and the panel shows the minutes and each step.
 */
export function AirportPage() {
  const iata = (useParams().iata ?? 'DFW').toUpperCase();
  const { data: airport, error } = useAirport(iata);
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const [from, setFrom] = useState<Gate | null>(null);
  const [to, setTo] = useState<Gate | null>(null);
  const picks = useRef<{ from: Gate | null; to: Gate | null }>({ from: null, to: null });
  const [mapReady, setMapReady] = useState(false);
  const [clock, setClock] = useState<{ s: number; mode: 'walk' | 'train' } | null>(null);
  const player = useRef<WalkPlayer | null>(null);
  const stopOrbitRef = useRef<() => void>(() => {});

  // The walking graph is built once per airport; routes are instant after that.
  const graph = useMemo(() => (airport ? buildWalkGraph(airport) : null), [airport]);
  const route: GuideRoute | null = useMemo(() => (graph && from && to ? findRoute(graph, from.ref, to.ref) : null), [graph, from, to]);

  // Create the map once the airport arrives; tear it down on unmount or airport change.
  useEffect(() => {
    if (!airport || !box.current) return;
    const map = new maplibregl.Map({
      container: box.current,
      style: STYLE_URL,
      center: [airport.center.lon, airport.center.lat],
      zoom: 11.3,
      pitch: 0,
      bearing: 0,
      maxPitch: 75,
      attributionControl: { compact: true, customAttribution: airport.attribution },
    });
    mapRef.current = map;
    // Development only: lets browser tests aim clicks at gates. Not present in production builds.
    if (import.meta.env.DEV) (window as unknown as { __guideMap?: MlMap }).__guideMap = map;
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');

    let orbiting = false;
    let frame = 0;
    const orbit = () => {
      if (!orbiting) return;
      map.setBearing(map.getBearing() + ORBIT_DEG);
      frame = requestAnimationFrame(orbit);
    };
    // Any real user gesture stops the show and hands over the camera.
    const stopOrbit = () => {
      orbiting = false;
      cancelAnimationFrame(frame);
    };
    map.on('mousedown', stopOrbit);
    map.on('touchstart', stopOrbit);
    map.on('wheel', stopOrbit);
    stopOrbitRef.current = stopOrbit;

    map.on('load', () => {
      addAirportLayers(map, airport);
      addRouteLayers(map);
      setMapReady(true);
      map.flyTo({ center: [airport.center.lon, airport.center.lat], zoom: 14.2, pitch: 62, bearing: -28, duration: 4200, essential: true });
      map.once('moveend', () => {
        orbiting = true;
        orbit();
      });
    });

    // Hover: gates grow a ring; terminals light up.
    let hovered: { layer: string; id: string | number } | null = null;
    const setHover = (next: typeof hovered) => {
      if (hovered) map.setFeatureState({ source: 'airport', id: hovered.id }, { hover: false });
      hovered = next;
      if (hovered) map.setFeatureState({ source: 'airport', id: hovered.id }, { hover: true });
      map.getCanvas().style.cursor = hovered?.layer === L.gates ? 'pointer' : '';
    };
    map.on('mousemove', (e) => {
      const hit = map.queryRenderedFeatures(e.point, { layers: [L.gates, L.buildings] })[0];
      const id = hit?.id;
      if (!hit || id == null) return setHover(null);
      if (hovered?.id !== id) setHover({ layer: hit.layer.id, id });
    });
    map.on('mouseout', () => setHover(null));

    // Click gates: the first is "from", the second "to"; a third starts over.
    map.on('click', L.gates, (e) => {
      const f = e.features?.[0];
      if (!f) return;
      const gate = gateFrom(f);
      const cur = picks.current;
      const mark = (g: Gate | null, on: boolean) => g && map.setFeatureState({ source: 'airport', id: g.id }, { selected: on });
      if (cur.from?.id === gate.id || cur.to?.id === gate.id) {
        mark(cur.from, false);
        mark(cur.to, false);
        picks.current = { from: null, to: null };
      } else if (!cur.from || cur.to) {
        mark(cur.from, false);
        mark(cur.to, false);
        picks.current = { from: gate, to: null };
      } else {
        picks.current = { from: cur.from, to: gate };
      }
      mark(picks.current.from, true);
      mark(picks.current.to, true);
      setFrom(picks.current.from);
      setTo(picks.current.to);
    });

    return () => {
      stopOrbit();
      player.current?.kill();
      player.current = null;
      setMapReady(false);
      map.remove();
      mapRef.current = null;
      picks.current = { from: null, to: null };
      setFrom(null);
      setTo(null);
    };
  }, [airport]);

  // Two gates picked: play the walk. Picking again (or clearing) stops it.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !route) return;
    stopOrbitRef.current();
    const p = playWalk(map, route, (s, mode) => setClock({ s, mode }));
    player.current = p;
    if (import.meta.env.DEV) (window as unknown as { __guideWalk?: WalkPlayer }).__guideWalk = p;
    return () => {
      p.kill();
      player.current = null;
      setClock(null);
    };
  }, [route, mapReady]);

  const flyToTerminal = (ref: string) => {
    const map = mapRef.current;
    const b = airport && terminalBounds(airport, ref);
    if (!map || !b) return;
    map.fitBounds(b, { padding: { top: 80, bottom: 80, left: 380, right: 80 }, pitch: 60, bearing: map.getBearing(), duration: 1800, maxZoom: 16.2 });
  };

  return (
    <div className="relative h-full overflow-hidden">
      <div ref={box} className="absolute inset-0" aria-label={`3D map of ${iata}`} />

      {!airport && (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center">
          <p className={error ? 'text-mist' : 'text-mist-muted'}>
            {error ?? `Loading ${iata}… The first visit to an airport builds its map and can take up to a minute.`}
          </p>
        </div>
      )}

      {airport && (
        <Panel airport={airport} from={from} to={to} route={route} onTerminal={flyToTerminal} onReplay={() => player.current?.replay()} />
      )}
      {route && clock && <TripClock elapsedS={clock.s} totalS={route.seconds} mode={clock.mode} trainName={route.legs.find((l) => l.trainName)?.trainName} />}
    </div>
  );
}

/** Big minute counter over the map while the walk plays. */
function TripClock({ elapsedS, totalS, mode, trainName }: { elapsedS: number; totalS: number; mode: 'walk' | 'train'; trainName?: string }) {
  const arrived = elapsedS >= totalS - 1;
  return (
    <div className="pointer-events-none absolute right-4 top-4 rounded-xl bg-night/75 px-4 py-3 text-right ring-1 ring-white/10 backdrop-blur-md sm:right-6 sm:top-6">
      <p className="font-display text-5xl font-semibold leading-none tabular sm:text-6xl">
        {Math.floor(elapsedS / 60)}
        <span className="text-mist-faint">:{String(Math.floor(elapsedS % 60)).padStart(2, '0')}</span>
      </p>
      <p className="mt-1 text-sm text-mist-muted">
        {arrived ? 'At your gate' : mode === 'train' ? `On the ${trainName ?? 'train'}` : 'Walking'} · {fmtMin(totalS)} in all
      </p>
    </div>
  );
}

function Panel({
  airport,
  from,
  to,
  route,
  onTerminal,
  onReplay,
}: {
  airport: GuideAirport;
  from: Gate | null;
  to: Gate | null;
  route: GuideRoute | null;
  onTerminal: (ref: string) => void;
  onReplay: () => void;
}) {
  const gates = airport.terminals.reduce((n, t) => n + t.gates, 0);
  const hasTrain = airport.geojson.features.some((f) => f.properties.kind === 'train');
  const walkS = route ? route.legs.filter((l) => l.mode === 'walk').reduce((s, l) => s + l.seconds, 0) : 0;
  const trainS = route ? route.seconds - walkS : 0;
  const trainName = route?.legs.find((l) => l.trainName)?.trainName ?? 'train';
  return (
    <aside className="pointer-events-none absolute inset-x-0 bottom-0 p-4 sm:inset-y-0 sm:left-0 sm:right-auto sm:w-[340px] sm:p-6">
      <div className="pointer-events-auto max-h-[52vh] overflow-y-auto rounded-xl bg-night/80 p-5 ring-1 ring-white/10 backdrop-blur-md sm:max-h-full">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-mist-faint">Connection Guide</p>
        <h1 className="mt-2 text-6xl leading-none">{airport.iata}</h1>
        <p className="mt-1 text-mist-muted">{airport.name}</p>
        <p className="mt-3 font-display text-lg text-mist">
          {gates} gates · {airport.terminals.length} terminals{hasTrain ? ' · airport train' : ''}
        </p>

        <div className="mt-5">
          <p className="text-sm text-mist-muted">{from ? 'Your gates' : 'Click a gate on the map, then a second one.'}</p>
          {from && (
            <dl className="mt-2 grid grid-cols-[3rem_1fr] gap-y-1 font-display text-xl">
              <dt className="text-mist-faint">From</dt>
              <dd className="text-route">
                Gate {from.ref} <span className="text-base text-mist-muted">· Terminal {from.terminal ?? '?'}</span>
              </dd>
              <dt className="text-mist-faint">To</dt>
              <dd className={to ? 'text-route' : 'text-mist-faint'}>
                {to ? (
                  <>
                    Gate {to.ref} <span className="text-base text-mist-muted">· Terminal {to.terminal ?? '?'}</span>
                  </>
                ) : (
                  'pick a second gate'
                )}
              </dd>
            </dl>
          )}
          {route && route.legs.length > 0 && (
            <div className="mt-4">
              <p className="font-display text-5xl font-semibold leading-none tabular text-mist">{fmtMin(route.seconds)}</p>
              <p className="mt-1.5 text-mist-muted">
                {fmtMin(walkS)} walking{trainS > 0 ? ` · ${fmtMin(trainS)} on the ${trainName}` : ''} · {fmtMetres(route.walkMeters)} on foot
              </p>
              <ol className="mt-3 border-t border-white/10" aria-label="Route steps">
                {route.legs.map((l, i) => (
                  <li key={i} className="flex items-baseline gap-3 border-b border-white/10 py-2">
                    <span className="size-2 shrink-0 translate-y-[-1px] rounded-full" style={{ background: l.mode === 'train' ? COLORS.rail : COLORS.route }} aria-hidden />
                    <span className="flex-1 text-sm">{stepText(l.mode, l.to, l.trainName ?? trainName)}</span>
                    <span className="font-display text-sm text-mist-muted tabular">{fmtMin(l.seconds)}</span>
                  </li>
                ))}
              </ol>
              <button type="button" onClick={onReplay} className="mt-3 text-sm font-medium text-route underline decoration-route/40 underline-offset-4 hover:decoration-route">
                Replay the walk
              </button>
            </div>
          )}
          {from && to && !route && <p className="mt-3 text-mist-muted">No route found between these gates.</p>}
        </div>

        <ul className="mt-5 border-t border-white/10" aria-label="Terminals">
          {airport.terminals.map((t) => (
            <li key={t.ref}>
              <button
                type="button"
                onClick={() => onTerminal(t.ref)}
                className="flex w-full items-baseline justify-between border-b border-white/10 py-2.5 text-left transition-colors hover:text-route"
              >
                <span className="font-display text-lg font-medium">{t.name}</span>
                <span className="text-sm text-mist-muted">{t.gates} gates</span>
              </button>
            </li>
          ))}
        </ul>

        <ul className="mt-5 flex flex-wrap gap-x-4 gap-y-1 border-t border-white/10 pt-4 text-xs text-mist-muted" aria-label="Legend">
          <li className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: COLORS.terminal }} aria-hidden /> Terminal
          </li>
          <li className="flex items-center gap-1.5">
            <span className="h-0.5 w-3.5 rounded-full" style={{ background: COLORS.rail }} aria-hidden /> Airport train
          </li>
          <li className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ background: COLORS.gate }} aria-hidden /> Gate
          </li>
          <li className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-full" style={{ background: COLORS.route }} aria-hidden /> Your gates
          </li>
        </ul>
      </div>
    </aside>
  );
}

/** "Walk to the Skylink station (C2-C19)", "Ride Skylink to D23-D40", "Walk to Gate D25". */
function stepText(mode: 'walk' | 'train', to: string, trainName?: string) {
  if (mode === 'train') return `Ride ${trainName ?? 'the train'} to the ${to.replace(`${trainName ?? ''} `, '')} stop`;
  if (trainName && to.startsWith(`${trainName} `)) return `Walk to the ${trainName} station (${to.slice(trainName.length + 1)})`;
  return `Walk to ${to}`;
}
