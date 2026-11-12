import { DEFAULT_COVERAGE, RARITY_TIERS, type Coverage, type NearbyAircraft, type RarityTier } from '@tw/shared';
import type { Feature, FeatureCollection, Polygon } from 'geojson';
import { ChevronRight, Crosshair, Layers, LocateFixed, Plane, Trophy, X } from 'lucide-react';
import maplibregl, { type GeoJSONSource, type Map as MlMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Button } from '../components/Button.tsx';
import { HomeStatus } from '../components/HomeStatus.tsx';
import { nextUnlock } from '../components/LevelLadder.tsx';
import { useToast } from '../components/Toaster.tsx';
import { PlaneRow } from '../components/PlaneRow.tsx';
import { ZonesPanel, type Placing, type Proposal } from '../components/ZonesPanel.tsx';
import { InfoTip } from '../components/InfoTip.tsx';
import { useAircraft, useLive } from '../lib/api.ts';
import { useReleaseEscapes } from '../lib/escapes.ts';
import { CORAL, DANGER, INK, PLANE_PATH, TIER_HEX, TIER_LABEL, TIER_RANK } from '../lib/format.ts';
import { useCaughtToday } from '../lib/catches.ts';
import { useGlide } from '../lib/glide.ts';
import { useSpot } from '../lib/spot.tsx';
import { usePageTour } from '../lib/tour.tsx';
import { MAP_TOUR } from '../lib/tours.ts';
import { evaluatePlacement, isActive, useZoneActions, useZones } from '../lib/zones.ts';

const MAP_RADIUS_KM = 450;
const STYLE_URL = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';
const HOME_ZOOM = 8.5;

/** Common planes in ink so the rarer colors stand out. */
const iconColor = (tier: RarityTier) => (tier === 'common' ? INK : TIER_HEX[tier]);
const RATING_COLOR = { low: '#1BAF7A', moderate: '#EDA100', high: '#E87BA4', blocked: DANGER } as const;

export function MapPage() {
  const { spot, setHomeOnMap, locate, here } = useSpot();
  const [locating, setLocating] = useState(false);
  // Planes are fetched around home, or around the coverage area until there is one.
  const center = spot ?? DEFAULT_COVERAGE;
  const live = useLive(center.lat, center.lon, MAP_RADIUS_KM);
  const planes = live.data?.aircraft ?? [];
  const coverage = live.data?.coverage ?? DEFAULT_COVERAGE;
  const gliding = useGlide(planes);
  useReleaseEscapes(planes);
  const zoneState = useZones().data;
  const actions = useZoneActions();

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const [ready, setReady] = useState(false);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [selectedHex, setSelectedHex] = useState<string | null>(() => params.get('plane'));
  const flownTo = useRef<string | null>(null);
  const selected = planes.find((p) => p.hex === selectedHex) ?? null;
  const detail = useAircraft(selectedHex).data;

  // Zones panel and placement mode.
  const [zonesOpen, setZonesOpen] = useState(() => params.get('zones') === '1' || params.get('home') === 'pick');
  /** The "catchable now" list panel. */
  const [catchOpen, setCatchOpen] = useState(() => params.get('catch') === '1');
  const { show: toast } = useToast();
  usePageTour('map', MAP_TOUR, zoneState != null);
  const caughtSet = useCaughtToday();
  const catchable = planes.filter((p) => p.catchable && !caughtSet.has(p.hex)).sort((a, b) => TIER_RANK[b.tier] - TIER_RANK[a.tier] || a.distanceKm - b.distanceKm);
  const [placing, setPlacing] = useState<Placing | null>(() => (params.get('home') === 'pick' ? { kind: 'home' } : null));
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [layersOn, setLayersOn] = useState(false);
  const placingRef = useRef(placing);
  placingRef.current = placing;
  /** Once you pan or zoom yourself, home updates no longer move the map. */
  const userMoved = useRef(false);

  // Create the map once.
  useEffect(() => {
    if (!containerRef.current) return;
    const start = spot ?? DEFAULT_COVERAGE;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: STYLE_URL,
      center: [start.lon, start.lat],
      zoom: spot ? HOME_ZOOM : 6.2,
      // We only have planes inside the coverage circle; zoomed out further it's a lonely disc.
      minZoom: 5,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    // Dev-only handle for automated UI checks; stripped from production builds.
    if (import.meta.env.DEV) (window as unknown as { __tailwindMap?: MlMap }).__tailwindMap = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'bottom-right');
    map.on('movestart', (e) => {
      if ((e as { originalEvent?: unknown }).originalEvent) userMoved.current = true;
    });

    map.on('load', () => {
      for (const tier of RARITY_TIERS) map.addImage(`plane-${tier}`, planeIcon(iconColor(tier)), { pixelRatio: 2 });
      map.addImage('caught-badge', caughtBadge(), { pixelRatio: 2 });

      // Everything outside live coverage is washed out, with a labeled dashed edge.
      map.addSource('coverage', { type: 'geojson', data: outside(DEFAULT_COVERAGE) });
      map.addLayer({ id: 'coverage-mask', type: 'fill', source: 'coverage', paint: { 'fill-color': '#FFFFFF', 'fill-opacity': 0.6 } });
      map.addLayer({
        id: 'coverage-edge',
        type: 'line',
        source: 'coverage',
        paint: { 'line-color': INK, 'line-opacity': 0.35, 'line-width': 1.5, 'line-dasharray': [4, 3] },
      });
      map.addLayer({
        id: 'coverage-label',
        type: 'symbol',
        source: 'coverage',
        layout: {
          'symbol-placement': 'line',
          'symbol-spacing': 420,
          'text-field': 'Edge of your live coverage',
          'text-font': ['Montserrat Medium', 'Open Sans Regular'],
          'text-size': 11,
          'text-offset': [0, -0.9],
        },
        paint: { 'text-color': INK, 'text-opacity': 0.6, 'text-halo-color': '#FFFFFF', 'text-halo-width': 1.5 },
      });

      // Fairness layers (hidden until asked for, or while placing a zone).
      map.addSource('density', { type: 'geojson', data: overlayUrl('density', DEFAULT_COVERAGE) });
      map.addLayer({
        id: 'density',
        type: 'heatmap',
        source: 'density',
        layout: { visibility: 'none' },
        paint: {
          'heatmap-weight': ['interpolate', ['linear'], ['get', 'v'], 0, 0, 0.15, 1],
          'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 5, 10, 9, 40],
          'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 5, 0.6, 9, 1.2],
          'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(220,227,245,0)', 0.2, '#DCE3F5', 0.5, '#9CB0E2', 0.8, '#5A6FB0', 1, '#1E2A4A'],
          'heatmap-opacity': 0.55,
        },
      });
      map.addSource('fairness', { type: 'geojson', data: overlayUrl('zones', DEFAULT_COVERAGE) });
      map.addLayer({
        id: 'corridor-fill',
        type: 'fill',
        source: 'fairness',
        filter: ['==', ['get', 'kind'], 'corridor'],
        layout: { visibility: 'none' },
        paint: { 'fill-color': '#EDA100', 'fill-opacity': 0.12 },
      });
      map.addLayer({
        id: 'corridor-line',
        type: 'line',
        source: 'fairness',
        filter: ['==', ['get', 'kind'], 'corridor'],
        layout: { visibility: 'none' },
        paint: { 'line-color': '#B07A00', 'line-width': 1, 'line-dasharray': [3, 2] },
      });
      map.addLayer({
        id: 'protected-fill',
        type: 'fill',
        source: 'fairness',
        filter: ['==', ['get', 'kind'], 'protected'],
        layout: { visibility: 'none' },
        paint: { 'fill-color': DANGER, 'fill-opacity': 0.18 },
      });
      map.addLayer({
        id: 'protected-line',
        type: 'line',
        source: 'fairness',
        filter: ['==', ['get', 'kind'], 'protected'],
        layout: { visibility: 'none' },
        paint: { 'line-color': DANGER, 'line-width': 1.2 },
      });

      // How far from home zones may go (only while placing).
      map.addSource('reach', { type: 'geojson', data: emptyCollection() });
      map.addLayer({ id: 'reach', type: 'line', source: 'reach', paint: { 'line-color': INK, 'line-opacity': 0.55, 'line-width': 1.5, 'line-dasharray': [2, 2] } });

      // Your zones. Overlapping fills stack, so overlaps read darker; settling zones are dashed.
      map.addSource('zones', { type: 'geojson', data: emptyCollection() });
      map.addLayer({
        id: 'zones-fill',
        type: 'fill',
        source: 'zones',
        paint: {
          'fill-color': ['case', ['get', 'out'], '#8590AA', CORAL],
          'fill-opacity': ['case', ['get', 'out'], 0.08, ['get', 'active'], 0.14, 0.06],
        },
      });
      map.addLayer({ id: 'zones-line', type: 'line', source: 'zones', filter: ['all', ['get', 'active'], ['!', ['get', 'out']]], paint: { 'line-color': CORAL, 'line-width': 2 } });
      map.addLayer({
        id: 'zones-line-settling',
        type: 'line',
        source: 'zones',
        filter: ['any', ['!', ['get', 'active']], ['get', 'out']],
        paint: { 'line-color': ['case', ['get', 'out'], '#8590AA', CORAL], 'line-width': 2, 'line-dasharray': [3, 2] },
      });
      map.addSource('zone-labels', { type: 'geojson', data: emptyCollection() });
      map.addLayer({
        id: 'zone-labels',
        type: 'symbol',
        source: 'zone-labels',
        layout: { 'text-field': ['get', 'label'], 'text-font': ['Montserrat Medium', 'Open Sans Regular'], 'text-size': 12, 'text-offset': [0, -1.4] },
        paint: { 'text-color': '#B0472C', 'text-halo-color': '#FFFFFF', 'text-halo-width': 1.5 },
      });

      // A proposed placement, colored by its fairness rating.
      map.addSource('proposal', { type: 'geojson', data: emptyCollection() });
      map.addLayer({ id: 'proposal-fill', type: 'fill', source: 'proposal', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.12 } });
      map.addLayer({
        id: 'proposal-line',
        type: 'line',
        source: 'proposal',
        paint: { 'line-color': ['get', 'color'], 'line-width': 2, 'line-dasharray': [2, 1.5] },
      });

      // Home: the one marker that stands for you.
      map.addSource('you', { type: 'geojson', data: emptyCollection() });
      map.addLayer({
        id: 'you',
        type: 'circle',
        source: 'you',
        paint: { 'circle-radius': 6, 'circle-color': INK, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2.5 },
      });

      // Selected plane: its recent track and its route line.
      map.addSource('sel-route', { type: 'geojson', data: emptyLine() });
      map.addLayer({
        id: 'sel-route',
        type: 'line',
        source: 'sel-route',
        paint: { 'line-color': INK, 'line-opacity': 0.45, 'line-width': 1.5, 'line-dasharray': [3, 3] },
      });
      map.addSource('sel-trail', { type: 'geojson', data: emptyLine() });
      map.addLayer({
        id: 'sel-trail',
        type: 'line',
        source: 'sel-trail',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': CORAL, 'line-width': 3 },
      });

      map.addSource('planes', { type: 'geojson', data: toGeoJson([]) });
      map.addLayer({
        id: 'catchable-ring',
        type: 'circle',
        source: 'planes',
        filter: ['get', 'catchable'],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 7, 9, 14],
          'circle-color': CORAL,
          'circle-opacity': 0.18,
          'circle-stroke-color': CORAL,
          'circle-stroke-width': 2,
        },
      });
      map.addLayer({
        id: 'planes',
        type: 'symbol',
        source: 'planes',
        layout: {
          'icon-image': ['concat', 'plane-', ['get', 'tier']],
          'icon-rotate': ['get', 'track'],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          // Smaller when zoomed out so hundreds of planes don't pile into a blob.
          'icon-size': [
            'interpolate',
            ['linear'],
            ['zoom'],
            5,
            ['match', ['get', 'tier'], 'common', 0.32, 0.5],
            8,
            ['match', ['get', 'tier'], 'common', 0.75, 1],
          ],
          'symbol-sort-key': ['get', 'rank'],
          'text-field': ['step', ['zoom'], '', 9, ['get', 'callsign']],
          'text-font': ['Montserrat Medium', 'Open Sans Regular'],
          'text-size': 11,
          'text-offset': [0, 1.5],
          'text-anchor': 'top',
          'text-optional': true,
        },
        paint: {
          'text-color': INK,
          'text-halo-color': '#FFFFFF',
          'text-halo-width': 1.5,
          'icon-opacity': ['case', ['get', 'caught'], 0.45, 1],
        },
      });
      // Caught today: a green tick beside the plane.
      map.addLayer({
        id: 'caught-badge',
        type: 'symbol',
        source: 'planes',
        filter: ['get', 'caught'],
        layout: {
          'icon-image': 'caught-badge',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'icon-offset': [12, -12],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 5, 0.9, 9, 1.4],
        },
      });

      map.on('click', 'planes', (e) => {
        if (placingRef.current) return;
        const hex = e.features?.[0]?.properties?.hex as string | undefined;
        if (hex) {
          setSelectedHex(hex);
          setZonesOpen(false);
          setCatchOpen(false);
        }
      });
      map.on('mouseenter', 'planes', () => !placingRef.current && (map.getCanvas().style.cursor = 'pointer'));
      map.on('mouseleave', 'planes', () => !placingRef.current && (map.getCanvas().style.cursor = ''));
      setReady(true);
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push glided positions every second so planes move smoothly.
  useEffect(() => {
    if (!ready) return;
    (mapRef.current?.getSource('planes') as GeoJSONSource | undefined)?.setData(toGeoJson(gliding, caughtSet));
  }, [ready, gliding, caughtSet]);

  // Draw the selected plane's track and route.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const d = detail && detail.hex === selectedHex ? detail : null;
    const trail = d ? d.trail.map(([lat, lon]) => [lon, lat] as [number, number]) : [];
    const r = d?.route?.confirmed ? d.route : null;
    const route: [number, number][] =
      r && r.from.lat != null && r.from.lon != null && r.to.lat != null && r.to.lon != null
        ? [
            [r.from.lon, r.from.lat],
            [r.to.lon, r.to.lat],
          ]
        : [];
    (map.getSource('sel-trail') as GeoJSONSource).setData(line(trail));
    (map.getSource('sel-route') as GeoJSONSource).setData(line(route));
  }, [ready, detail, selectedHex]);

  // Opened from an alert (?plane=hex): fly to that plane once it's on the map.
  useEffect(() => {
    const map = mapRef.current;
    const p = planes.find((x) => x.hex === selectedHex);
    if (!ready || !map || !p || flownTo.current === p.hex || p.hex !== params.get('plane')) return;
    flownTo.current = p.hex;
    userMoved.current = true;
    map.flyTo({ center: [p.lon, p.lat], zoom: 9, duration: 1600 });
  }, [ready, planes, selectedHex, params]);

  // Keep the coverage mask current, and don't let the map wander far from it.
  const coverageKey = `${coverage.lat},${coverage.lon},${coverage.radiusKm}`;
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    (map.getSource('coverage') as GeoJSONSource).setData(outside(coverage));
    // Airports, corridors and traffic for this area.
    (map.getSource('fairness') as GeoJSONSource).setData(overlayUrl('zones', coverage));
    (map.getSource('density') as GeoJSONSource).setData(overlayUrl('density', coverage));
    const dLat = (coverage.radiusKm * 2) / 110.574;
    const dLon = (coverage.radiusKm * 2) / (111.32 * Math.cos((coverage.lat * Math.PI) / 180));
    map.setMaxBounds([
      [coverage.lon - dLon, coverage.lat - dLat],
      [coverage.lon + dLon, coverage.lat + dLat],
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, coverageKey]);

  // Home marker. The map only moves to home by itself the first time we learn it, and only if
  // you haven't been exploring; after that, "My location" brings you back.
  const centeredOnHome = useRef(spot != null);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    // Where the device is now if we know it, else your saved home.
    const me = here ?? spot;
    (map.getSource('you') as GeoJSONSource).setData(me ? collection([point(me.lon, me.lat)]) : emptyCollection());
    if (spot && !centeredOnHome.current && !userMoved.current) {
      centeredOnHome.current = true;
      map.easeTo({ center: [spot.lon, spot.lat], zoom: HOME_ZOOM, duration: 900 });
    }
  }, [ready, spot, here]);

  // Zones on the map.
  const zones = zoneState?.zones ?? [];
  const zonesKey = zones.map((z) => `${z.id}:${z.lat}:${z.lon}:${z.activeAt}:${z.inCoverage}`).join('|');
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const now = Date.now();
    const shown = zones.filter((z) => !(placing?.kind === 'move' && placing.zoneId === z.id && proposal));
    (map.getSource('zones') as GeoJSONSource).setData(
      collection(shown.map((z) => ({ ...circle(z.lon, z.lat, z.radiusKm), properties: { active: isActive(z, now), out: !z.inCoverage } }))),
    );
    // Labels say when a settling zone starts, or that a zone is outside your coverage.
    const labelFor = (z: (typeof zones)[number]) => {
      const name = `Zone ${zones.indexOf(z) + 1}`;
      if (!z.inCoverage) return `${name}, outside coverage`;
      const left = new Date(z.activeAt).getTime() - Date.now();
      return left > 0 ? `${name}, starts in ${Math.max(1, Math.ceil(left / 60_000))} min` : name;
    };
    const drawLabels = () =>
      (map.getSource('zone-labels') as GeoJSONSource | undefined)?.setData(
        collection(shown.map((z) => ({ ...point(z.lon, z.lat), properties: { label: labelFor(z) } }))),
      );
    drawLabels();
    // Re-check every minute so settling zones count down and turn solid when they activate.
    const id = setInterval(() => {
      (map.getSource('zones') as GeoJSONSource | undefined)?.setData(
        collection(shown.map((z) => ({ ...circle(z.lon, z.lat, z.radiusKm), properties: { active: isActive(z), out: !z.inCoverage } }))),
      );
      drawLabels();
    }, 30_000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, zonesKey, placing, proposal != null]);

  // Placement visuals: reach ring, proposal circle, fairness layers, crosshair cursor.
  const showLayers = layersOn || (placing != null && placing.kind !== 'home');
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    for (const id of ['density', 'corridor-fill', 'corridor-line', 'protected-fill', 'protected-line']) {
      map.setLayoutProperty(id, 'visibility', showLayers ? 'visible' : 'none');
    }
    const home = zoneState?.home;
    (map.getSource('reach') as GeoJSONSource).setData(
      placing && placing.kind !== 'home' && home ? collection([circle(home.lon, home.lat, zoneState.reachKm)]) : emptyCollection(),
    );
    const color = proposal?.report ? RATING_COLOR[proposal.report.rating] : INK;
    const radius = placing?.kind === 'home' ? 1 : (zones[0]?.radiusKm ?? 15);
    (map.getSource('proposal') as GeoJSONSource).setData(
      proposal ? collection([{ ...circle(proposal.lon, proposal.lat, radius), properties: { color } }]) : emptyCollection(),
    );
    map.getCanvas().style.cursor = placing ? 'crosshair' : '';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, showLayers, placing, proposal, zoneState]);

  // Map clicks while placing: propose that spot (and check its fairness for zones).
  const onMapClick = useCallback(
    (lat: number, lon: number) => {
      const p = placingRef.current;
      if (!p) return;
      setError(null);
      if (p.kind === 'home') return setProposal({ lat, lon, report: null, loading: false, error: null });
      setProposal({ lat, lon, report: null, loading: true, error: null });
      evaluatePlacement(lat, lon, p.kind === 'move' ? p.zoneId : undefined)
        .then((report) => setProposal((cur) => (cur && cur.lat === lat && cur.lon === lon ? { ...cur, report, loading: false } : cur)))
        .catch((e: Error) => setProposal((cur) => (cur && cur.lat === lat ? { ...cur, loading: false, error: e.message } : cur)));
    },
    [],
  );
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const handler = (e: maplibregl.MapMouseEvent) => onMapClick(e.lngLat.lat, e.lngLat.lng);
    map.on('click', handler);
    return () => {
      map.off('click', handler);
    };
  }, [ready, onMapClick]);

  const startPlacing = (p: Placing) => {
    setPlacing(p);
    setProposal(null);
    setError(null);
    setSelectedHex(null);
    setZonesOpen(true);
    // Show the whole reach ring.
    const map = mapRef.current;
    const home = zoneState?.home;
    if (map && home && p.kind !== 'home') {
      const reach = zoneState.reachKm + 15;
      const dLat = reach / 110.574;
      const dLon = reach / (111.32 * Math.cos((home.lat * Math.PI) / 180));
      userMoved.current = true;
      map.fitBounds(
        [
          [home.lon - dLon, home.lat - dLat],
          [home.lon + dLon, home.lat + dLat],
        ],
        { padding: { top: 60, bottom: 60, left: window.innerWidth >= 640 ? 470 : 40, right: 60 }, duration: 700 },
      );
    }
  };
  const stopPlacing = () => {
    setPlacing(null);
    setProposal(null);
  };
  const confirm = async () => {
    if (!placing || !proposal) return;
    setBusy(true);
    setError(null);
    try {
      if (placing.kind === 'home') {
        const err = await setHomeOnMap(proposal.lat, proposal.lon);
        if (err) throw new Error(err);
        toast({ id: `home-${Date.now()}`, icon: LocateFixed, title: 'Home set', body: 'The map and your zones now use this as your home.' });
      } else {
        const next = placing.kind === 'move' ? await actions.move(placing.zoneId, proposal.lat, proposal.lon) : await actions.add(proposal.lat, proposal.lon);
        const n = placing.kind === 'move' ? next.zones.findIndex((z) => z.id === placing.zoneId) + 1 : next.zones.length;
        const z = next.zones[n - 1];
        const active = z ? isActive(z) : false;
        toast({
          id: `zone-${Date.now()}`,
          icon: Crosshair,
          title: `Zone ${n} ${placing.kind === 'move' ? 'moved' : 'placed'}`,
          body: active ? 'It’s active: planes inside it can be caught now.' : `It’s pending and starts catching in ${Math.ceil((new Date(z!.activeAt).getTime() - Date.now()) / 60_000)} min.`,
        });
      }
      stopPlacing();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (id: number) => {
    setBusy(true);
    setError(null);
    try {
      await actions.remove(id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  /** Ask the device where you are right now and fly there; if it can't say, explain why. */
  const goHome = async () => {
    const map = mapRef.current;
    if (!map) return;
    setLocating(true);
    const { pos, error } = await locate();
    setLocating(false);
    const target = pos ?? spot;
    if (target) map.easeTo({ center: [target.lon, target.lat], zoom: pos ? Math.max(map.getZoom(), 9.5) : HOME_ZOOM, duration: 800 });
    if (!pos) {
      toast({
        id: `loc-${Date.now()}`,
        icon: LocateFixed,
        title: spot ? 'Couldn’t find you, showing your home' : 'Couldn’t find your location',
        body: error ?? undefined,
        durationMs: 12_000,
      });
    }
  };

  const showZones = zonesOpen || placing != null;

  return (
    <div className="relative h-full">
      <div ref={containerRef} className="absolute inset-0" />

      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-3 p-4">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          {/* Status: the three things to know at a glance; each opens what it describes */}
          <div className="grid w-full grid-flow-col auto-cols-fr items-stretch overflow-hidden rounded-lg bg-white shadow-float sm:flex sm:w-auto">
            <StatusItem
              icon={Crosshair}
              pressed={showZones}
              onClick={() => {
                if (showZones) {
                  stopPlacing();
                  setZonesOpen(false);
                } else {
                  setSelectedHex(null);
                  setCatchOpen(false);
                  setZonesOpen(true);
                }
              }}
              label="Zones"
              tour="map-zones"
              value={zoneState ? `${zoneState.zones.filter((z) => z.inCoverage && isActive(z)).length} of ${zoneState.allowed} active` : '…'}
            />
            <StatusItem
              icon={Plane}
              pressed={catchOpen && !showZones && !selected}
              onClick={() => {
                stopPlacing();
                setZonesOpen(false);
                setSelectedHex(null);
                setCatchOpen((v) => !v);
              }}
              label="Catchable now"
              tour="map-catchable"
              value={`${catchable.length} ${catchable.length === 1 ? 'plane' : 'planes'}`}
              highlight={catchable.length > 0}
            />
            {zoneState && nextUnlock(zoneState.verifiedXp) && (
              <StatusItem
                icon={Trophy}
                onClick={() => navigate('/hangar#progression')}
                label="Next unlock"
                tour="map-next"
                value={(() => {
                  const n = nextUnlock(zoneState.verifiedXp)!;
                  return `${n.xpNeeded.toLocaleString()} XP to ${n.moreZones ? `zone ${n.zones}` : `${n.reachKm} km reach`}`;
                })()}
              />
            )}
          </div>
          <Button data-tour="map-location" variant="secondary" icon={LocateFixed} onClick={() => void goHome()} loading={locating} className="shadow-float">
            My location
          </Button>
          <Button
            data-tour="map-layers"
            variant="secondary"
            icon={Layers}
            onClick={() => setLayersOn((v) => !v)}
            aria-pressed={layersOn}
            title="Airports, approach corridors and traffic"
            className={`shadow-float ${layersOn ? '!bg-ink !text-white !ring-ink' : ''}`}
          >
            Layers {layersOn ? 'on' : 'off'}
          </Button>
        </div>
        <div data-tour="map-legend" className="pointer-events-auto hidden rounded-md bg-white/95 px-3 py-2 shadow-float md:block">
          <p className="text-sm text-ink-muted">
            <span className="tabular font-display text-lg font-semibold text-ink">{planes.length}</span> airliners live in your coverage
          </p>
          <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
            {RARITY_TIERS.map((t) => (
              <li key={t} className="flex items-center gap-1 text-sm text-ink-muted">
                <svg viewBox="0 0 24 24" className="size-3.5" aria-hidden>
                  <path d={PLANE_PATH} fill={iconColor(t)} />
                </svg>
                {TIER_LABEL[t]}
              </li>
            ))}
            <li className="flex items-center gap-1 text-sm text-ink-muted">
              <span className="size-3 rounded-full border-2 border-coral bg-coral/20" aria-hidden />
              Catchable now
            </li>
            <li className="flex items-center gap-1 text-sm text-ink-muted">
              <span className="flex size-3.5 items-center justify-center rounded-[3px] bg-caught text-[9px] font-bold leading-none text-white" aria-hidden>
                ✓
              </span>
              Caught today
            </li>
          </ul>
        </div>
      </div>

      {zoneState?.coverage && !zoneState.coverage.ready && (
        <p className="pointer-events-none absolute bottom-4 right-4 max-w-xs rounded-md bg-white/95 px-3 py-2 text-sm shadow-float">
          This is a new coverage area for you. Live planes here start appearing within a minute.
        </p>
      )}

      {!spot && !showZones && (
        <div className="pointer-events-auto absolute bottom-4 left-4 right-4 max-w-md rounded-card bg-white p-4 shadow-float sm:right-auto">
          <HomeStatus />
        </div>
      )}

      {(showZones || selected || catchOpen) && (
        <div className="absolute inset-x-0 bottom-0 max-h-[70%] overflow-y-auto p-4 sm:inset-x-auto sm:bottom-auto sm:left-4 sm:top-20 sm:max-h-[calc(100%-6rem)] sm:w-[440px]">
          <div className="rounded-card bg-white p-4 shadow-float">
            {showZones ? (
              <ZonesPanel
                state={zoneState}
                placing={placing}
                proposal={proposal}
                busy={busy}
                error={error}
                layersOn={layersOn}
                onLayers={setLayersOn}
                onStart={startPlacing}
                onConfirm={() => void confirm()}
                onCancel={stopPlacing}
                onRemove={(id) => void remove(id)}
                onClose={() => setZonesOpen(false)}
              />
            ) : !selected ? (
              <CatchableList planes={catchable} onSelect={(hex) => setSelectedHex(hex)} onClose={() => setCatchOpen(false)} />
            ) : (
              selected && (
                <>
                  <div className="mb-3 flex items-center gap-2">
                    <Button variant="dark" icon={Plane} onClick={() => navigate(`/ride/${selected.hex}`)} className="flex-1">
                      Ride along in 3D
                    </Button>
                    <Button variant="ghost" icon={X} onClick={() => setSelectedHex(null)} aria-label={catchOpen ? 'Back to the catchable list' : 'Close plane details'} className="!px-2.5" />
                  </div>
                  <PlaneRow plane={selected} expanded />
                </>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** One segment of the map's status bar: a label over a value, opening what it describes. */
function StatusItem({
  icon: Icon,
  label,
  value,
  onClick,
  pressed,
  highlight,
  tour,
}: {
  icon: typeof Plane;
  label: string;
  value: string;
  onClick: () => void;
  pressed?: boolean;
  highlight?: boolean;
  tour?: string;
}) {
  return (
    <button
      type="button"
      data-tour={tour}
      onClick={onClick}
      aria-pressed={pressed}
      className={`flex min-w-0 items-center gap-2 border-r border-cloud-200 px-2.5 py-1.5 text-left last:border-r-0 transition-colors sm:px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-coral-dark ${
        pressed ? 'bg-ink text-white' : 'hover:bg-cloud-100'
      }`}
    >
      <Icon size={18} strokeWidth={2} className={`hidden shrink-0 sm:block ${pressed ? '' : highlight ? 'text-coral-dark' : 'text-ink-muted'}`} aria-hidden />
      <span>
        <span className={`block text-xs ${pressed ? 'text-white/75' : 'text-ink-muted'}`}>{label}</span>
        <span className="tabular block font-display font-semibold leading-tight">{value}</span>
      </span>
    </button>
  );
}

/** Planes inside your active zones right now, rarest first. */
function CatchableList({ planes, onSelect, onClose }: { planes: NearbyAircraft[]; onSelect: (hex: string) => void; onClose: () => void }) {
  return (
    <div>
      <div className="mb-2 flex items-start justify-between gap-3">
        <h2 className="flex items-center gap-1 text-2xl">
          Catchable now <InfoTip topic="catch" />
        </h2>
        <Button variant="ghost" icon={X} onClick={onClose} aria-label="Close" className="!px-2.5" />
      </div>
      {planes.length === 0 ? (
        <p className="text-ink-muted">Nothing is inside your active zones right now. Planes show up here, and get a coral ring on the map, as they fly in.</p>
      ) : (
        <>
          <p className="text-ink-muted">Inside your active zones, rarest first. Tap one for details.</p>
          <div className="mt-2 border-t border-cloud-200">
            {planes.map((p) => (
              <PlaneRow key={p.hex} plane={p} onSelect={() => onSelect(p.hex)} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function toGeoJson(planes: NearbyAircraft[], caught: Set<string> = new Set()): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: planes.map((p) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
      properties: {
        hex: p.hex,
        callsign: p.callsign,
        tier: p.tier,
        track: p.trackDeg ?? 0,
        rank: TIER_RANK[p.tier],
        catchable: p.catchable && !caught.has(p.hex),
        caught: caught.has(p.hex),
      },
    })),
  };
}

function line(coords: [number, number][]): Feature {
  return { type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: {} };
}
const emptyLine = () => line([]);

function point(lon: number, lat: number): Feature {
  return { type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: {} };
}
const collection = (features: Feature[]): FeatureCollection => ({ type: 'FeatureCollection', features });
const emptyCollection = () => collection([]);

/** Fairness layer URL for one coverage area (the server only sends what's inside it). */
const overlayUrl = (kind: 'zones' | 'density', c: Coverage) => `/api/fairness/${kind}?lat=${c.lat}&lon=${c.lon}&radiusKm=${c.radiusKm}`;

/** The whole world with the coverage circle cut out (for the mask and its edge). */
function outside(c: Coverage): Feature<Polygon> {
  const hole = circle(c.lon, c.lat, c.radiusKm).geometry.coordinates[0]!.slice().reverse();
  const world: [number, number][] = [
    [-180, -85],
    [180, -85],
    [180, 85],
    [-180, 85],
    [-180, -85],
  ];
  return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [world, hole] }, properties: {} };
}

/** Approximate circle polygon around a point. */
function circle(lon: number, lat: number, radiusKm: number): Feature<Polygon> {
  const pts: [number, number][] = [];
  const dLat = radiusKm / 110.574;
  const dLon = radiusKm / (111.32 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * 2 * Math.PI;
    pts.push([lon + dLon * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [pts] }, properties: {} };
}

/** Plane silhouette with a thin white outline so it reads on any map background. */
/** A green square with a white tick, for planes caught today. */
function caughtBadge(): ImageData {
  const size = 22;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(0, 0, size, size, 5);
  ctx.fill();
  ctx.fillStyle = '#12734F';
  ctx.beginPath();
  ctx.roundRect(2, 2, size - 4, size - 4, 4);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(6.5, 11.5);
  ctx.lineTo(9.5, 14.5);
  ctx.lineTo(15.5, 7.5);
  ctx.stroke();
  return ctx.getImageData(0, 0, size, size);
}

function planeIcon(color: string): ImageData {
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(2, 2);
  ctx.scale((size - 4) / 24, (size - 4) / 24);
  const path = new Path2D(PLANE_PATH);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineJoin = 'round';
  ctx.stroke(path);
  ctx.fillStyle = color;
  ctx.fill(path);
  return ctx.getImageData(0, 0, size, size);
}

