import { DEFAULT_COVERAGE, PERKS, planeShapeFor, RARITY_TIERS, type Coverage, type NearbyAircraft, type PlaneShape, type RarityTier } from '@tw/shared';
import type { Feature, FeatureCollection, Polygon } from 'geojson';
import { ChevronRight, Crosshair, LocateFixed, Plus, X } from 'lucide-react';
import maplibregl, { type GeoJSONSource, type Map as MlMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { Button } from '../components/Button.tsx';
import { HomeStatus } from '../components/HomeStatus.tsx';
import { useToast } from '../components/Toaster.tsx';
import { PlaneRow } from '../components/PlaneRow.tsx';
import { TargetCard } from '../components/TargetCard.tsx';
import { FlightData } from '../components/FlightData.tsx';
import { ZonesPanel, type Placing, type Proposal } from '../components/ZonesPanel.tsx';
import { useAircraft, useLive, usePerks } from '../lib/api.ts';
import { useReleaseEscapes } from '../lib/escapes.ts';
import { JADE, INK, DANGER, PLANE_PATH, PLANE_PATHS, TIER_HEX, TIER_LABEL, TIER_RANK } from '../lib/format.ts';
import { useCaughtToday } from '../lib/catches.ts';
import { useGlide } from '../lib/glide.ts';
import { useSpot } from '../lib/spot.tsx';
import { evaluatePlacement, isActive, useZoneActions, useZones } from '../lib/zones.ts';

const MAP_RADIUS_KM = 450;
const STYLE_URL = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';
const HOME_ZOOM = 8.5;

/** Common planes in ink so the rarer colors stand out. */
const iconColor = (tier: RarityTier) => (tier === 'common' ? INK : TIER_HEX[tier]);
const RATING_COLOR = { low: '#0F7A68', moderate: '#E0A410', high: '#D9534F', blocked: DANGER } as const;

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
  const [selectedHex, setSelectedHex] = useState<string | null>(() => params.get('plane'));
  const flownTo = useRef<string | null>(null);
  const selected = planes.find((p) => p.hex === selectedHex) ?? null;
  const detail = useAircraft(selectedHex).data;

  // Zones panel and placement mode.
  const [zonesOpen, setZonesOpen] = useState(() => params.get('zones') === '1' || params.get('home') === 'pick');
  // Also when a link (like the level-up screen's "Place a zone") asks for it while the map is open.
  const zonesParam = params.get('zones');
  const navKey = useLocation().key;
  useEffect(() => {
    if (zonesParam === '1') setZonesOpen(true);
  }, [zonesParam, navKey]);
  /** The "catchable now" list panel. */
  const [catchOpen, setCatchOpen] = useState(() => params.get('catch') === '1');
  // The map's rotation, so the corner column can offer "N" to point north again.
  const [bearing, setBearing] = useState(0);
  const { show: toast } = useToast();
  const caughtSet = useCaughtToday();
  const catchable = planes.filter((p) => p.catchable && !caughtSet.has(p.hex)).sort((a, b) => TIER_RANK[b.tier] - TIER_RANK[a.tier] || a.distanceKm - b.distanceKm);
  // Record perk "Borrow a sky" (2026-12-14, the user: "make it more obvious when you have the record
  // for catches"): planes in friends' zones are catchable too; they're counted and drawn apart.
  const perks = usePerks().data;
  const holdsCatches = perks?.records.includes('mostCatches') ?? false;
  const borrowable = catchable.filter((p) => p.borrowFrom);
  const borrowsLeft = Math.max(0, PERKS.borrowsPerDay - (perks?.borrowedToday.length ?? 0));
  const ownCatchable = catchable.length - borrowable.length;
  const [placing, setPlacing] = useState<Placing | null>(() => (params.get('home') === 'pick' ? { kind: 'home' } : null));
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [layersOn, setLayersOn] = useState(false);
  /** Phones: the map key is folded away until you ask for it. */
  const [keyOpen, setKeyOpen] = useState(false);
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
    map.on('rotate', () => setBearing(map.getBearing()));
    map.on('movestart', (e) => {
      if ((e as { originalEvent?: unknown }).originalEvent) userMoved.current = true;
    });

    map.on('load', () => {
      for (const shape of Object.keys(PLANE_PATHS) as PlaneShape[])
        for (const tier of RARITY_TIERS) map.addImage(`plane-${shape}-${tier}`, planeIcon(iconColor(tier), PLANE_PATHS[shape]), { pixelRatio: 2 });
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
        paint: { 'fill-color': '#E0A410', 'fill-opacity': 0.12 },
      });
      map.addLayer({
        id: 'corridor-line',
        type: 'line',
        source: 'fairness',
        filter: ['==', ['get', 'kind'], 'corridor'],
        layout: { visibility: 'none' },
        paint: { 'line-color': '#E0A410', 'line-width': 1, 'line-dasharray': [3, 2] },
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
          'fill-color': ['case', ['get', 'out'], '#8590AA', JADE],
          'fill-opacity': ['case', ['get', 'out'], 0.08, ['get', 'active'], 0.14, 0.06],
        },
      });
      map.addLayer({ id: 'zones-line', type: 'line', source: 'zones', filter: ['all', ['get', 'active'], ['!', ['get', 'out']]], paint: { 'line-color': JADE, 'line-width': 2 } });
      map.addLayer({
        id: 'zones-line-settling',
        type: 'line',
        source: 'zones',
        filter: ['any', ['!', ['get', 'active']], ['get', 'out']],
        paint: { 'line-color': ['case', ['get', 'out'], '#8590AA', JADE], 'line-width': 2, 'line-dasharray': [3, 2] },
      });
      map.addSource('zone-labels', { type: 'geojson', data: emptyCollection() });
      map.addLayer({
        id: 'zone-labels',
        type: 'symbol',
        source: 'zone-labels',
        layout: { 'text-field': ['get', 'label'], 'text-font': ['Montserrat Medium', 'Open Sans Regular'], 'text-size': 12, 'text-offset': [0, -1.4] },
        paint: { 'text-color': INK, 'text-halo-color': '#FFFFFF', 'text-halo-width': 1.5 },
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

      // Selected plane: its recent track.
      map.addSource('sel-trail', { type: 'geojson', data: emptyLine() });
      map.addLayer({
        id: 'sel-trail',
        type: 'line',
        source: 'sel-trail',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': JADE, 'line-width': 3 },
      });

      map.addSource('planes', { type: 'geojson', data: toGeoJson([]) });
      map.addLayer({
        id: 'catchable-ring',
        type: 'circle',
        source: 'planes',
        filter: ['get', 'catchable'],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 5, 7, 9, 14],
          // Jade in your own zones; ink for a friend's sky you can borrow (the Catches record).
          'circle-color': ['case', ['get', 'borrow'], INK, JADE],
          'circle-opacity': 0.18,
          'circle-stroke-color': ['case', ['get', 'borrow'], INK, JADE],
          'circle-stroke-width': 2,
        },
      });
      map.addLayer({
        id: 'planes',
        type: 'symbol',
        source: 'planes',
        layout: {
          'icon-image': ['concat', 'plane-', ['get', 'shape'], '-', ['get', 'tier']],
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
      // Clicking one of your zones (not a plane in it) opens the zones panel, where it can be moved.
      map.on('click', 'zones-fill', (e) => {
        if (placingRef.current || map.queryRenderedFeatures(e.point, { layers: ['planes'] }).length) return;
        setSelectedHex(null);
        setCatchOpen(false);
        setZonesOpen(true);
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

  // Draw the selected plane's track.
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const d = detail && detail.hex === selectedHex ? detail : null;
    const trail = d ? d.trail.map(([lat, lon]) => [lon, lat] as [number, number]) : [];
    (map.getSource('sel-trail') as GeoJSONSource).setData(line(trail));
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
      collection(shown.map((z) => ({ ...circle(z.lon, z.lat, z.radiusKm), properties: { id: z.id, active: isActive(z, now), out: !z.inCoverage } }))),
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
        collection(shown.map((z) => ({ ...circle(z.lon, z.lat, z.radiusKm), properties: { id: z.id, active: isActive(z), out: !z.inCoverage } }))),
      );
      drawLabels();
    }, 30_000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, zonesKey, placing, proposal != null]);

  /** The box around all your zone circles, or null with none placed. */
  const zonesBounds = (): [[number, number], [number, number]] | null => {
    if (!zones.length) return null;
    let [w, s2, e, n] = [180, 90, -180, -90];
    for (const z of zones) {
      const dLat = z.radiusKm / 110.574;
      const dLon = z.radiusKm / (111.32 * Math.cos((z.lat * Math.PI) / 180));
      w = Math.min(w, z.lon - dLon);
      e = Math.max(e, z.lon + dLon);
      s2 = Math.min(s2, z.lat - dLat);
      n = Math.max(n, z.lat + dLat);
    }
    return [
      [w, s2],
      [e, n],
    ];
  };

  // Whether the map is framed on your zones: all of them on screen and not zoomed far out. When
  // it isn't (you panned away or zoomed out), "Back to my zones" shows under the headline.
  const [zonesFramed, setZonesFramed] = useState(true);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    const check = () => {
      const bb = zonesBounds();
      if (!bb) {
        setZonesFramed(true);
        return;
      }
      const b = map.getBounds();
      const allIn = zones.every((z) => b.contains([z.lon, z.lat]));
      let fitZoom: number | undefined;
      try {
        fitZoom = map.cameraForBounds(bb, { padding: { top: 110, bottom: 90, left: 60, right: 100 }, maxZoom: 11 })?.zoom;
      } catch {
        fitZoom = undefined;
      }
      const zoomedOut = fitZoom != null && map.getZoom() < fitZoom - 0.7;
      setZonesFramed(allIn && !zoomedOut);
    };
    check();
    map.on('moveend', check);
    return () => {
      map.off('moveend', check);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, zonesKey]);
  /** Fit every zone you have on screen (or go home if you haven't placed one). */
  const backToZones = (panelOpen?: boolean, instant?: boolean) => {
    const map = mapRef.current;
    if (!map) return;
    userMoved.current = true;
    if (!zones.length) {
      if (spot) map.easeTo({ center: [spot.lon, spot.lat], zoom: HOME_ZOOM, duration: 800 });
      return;
    }
    const bb = zonesBounds()!;
    const panel = panelOpen ?? (showZones || selected != null || catchOpen);
    map.fitBounds(
      bb,
      { padding: { top: 110, bottom: 90, left: panel && window.innerWidth >= 640 ? 480 : 60, right: 100 }, maxZoom: 11, duration: instant ? 0 : 900 },
    );
  };
  // Every visit to the map (including clicking Map while already on it) opens framed on your
  // zones, unless a link asked for a specific plane or you're placing a zone.
  const framedVisit = useRef<string | null>(null);
  useEffect(() => {
    if (!ready || !zones.length || framedVisit.current === navKey) return;
    framedVisit.current = navKey;
    if (params.get('plane') || placingRef.current) return;
    backToZones(undefined, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, zonesKey, navKey]);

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
  const activeZones = zoneState ? zoneState.zones.filter((z) => z.inCoverage && isActive(z)).length : 0;
  const freeSlot = zoneState ? zoneState.zones.length < zoneState.allowed : false;
  const toggleZones = () => {
    if (showZones) {
      stopPlacing();
      setZonesOpen(false);
    } else {
      setSelectedHex(null);
      setCatchOpen(false);
      setZonesOpen(true);
      // Opening the panel also brings your zones into view beside it.
      if (zones.length) backToZones(true);
    }
  };
  const toggleCatch = () => {
    stopPlacing();
    setZonesOpen(false);
    setSelectedHex(null);
    setCatchOpen((v) => !v);
  };

  return (
    <div className="relative h-full">
      <div ref={containerRef} className="absolute inset-0" />

      {/* Top left, like the Radar page: one sentence on a white fade. The plane count opens the
          catchable list; the "My zones" key under it opens the zones panel. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-white/95 from-55% to-white/0 px-4 pb-8 pt-3">
        <p className="text-lg leading-snug text-ink-muted sm:text-xl">
          <button
            type="button"
            data-tour="map-catchable"
            onClick={toggleCatch}
            aria-pressed={catchOpen && !showZones && !selected}
            className="pointer-events-auto rounded-sm font-semibold text-jade hover:text-jade-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-jade-dark"
          >
            {ownCatchable === 0 ? 'Nothing' : `${ownCatchable} ${ownCatchable === 1 ? 'plane' : 'planes'}`}
          </button>{' '}
          to catch in your {activeZones} {activeZones === 1 ? 'zone' : 'zones'}
          {ownCatchable === 0 && ' right now'}
        </p>
        {/* You hold the Catches record: say so, and what it gets you on this map. */}
        {holdsCatches && (
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
            <span className="rounded-[3px] bg-ink px-1.5 py-1 font-display text-[11px] font-bold uppercase leading-none tracking-[0.08em] text-white">Catches record</span>
            {borrowsLeft === 0 ? (
              <span>Both borrows used today. Back tomorrow.</span>
            ) : borrowable.length > 0 ? (
              <button
                type="button"
                onClick={toggleCatch}
                className="pointer-events-auto rounded-sm font-semibold text-ink hover:text-ink-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink"
              >
                {borrowable.length} {borrowable.length === 1 ? 'plane' : 'planes'} in friends&rsquo; skies
              </button>
            ) : (
              <span>Borrow a sky is on: planes in friends&rsquo; zones get a dark ring.</span>
            )}
            {borrowsLeft > 0 && <span>{borrowsLeft} left today</span>}
          </p>
        )}
        {/* Your zones, one tap away: a dark key that opens the zones panel (and flies to them), and
            "Back to my zones" whenever the map isn't framed on them (panned away or zoomed out). */}
        {spot && !placing && (
          <div className="pointer-events-auto mt-2.5 flex flex-wrap gap-2">
            <Button size="sm" variant="dark" data-tour="map-zones" onClick={toggleZones} aria-pressed={showZones}>
              {zones.length ? `My zones · ${zones.length}` : 'Zones'}
            </Button>
            {!zonesFramed && zones.length > 0 && (
              <Button size="sm" onClick={() => backToZones()}>
                Back to my {zones.length === 1 ? 'zone' : 'zones'}
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Bottom right: zoom, back to you, and layers, as one column */}
      <div className="absolute bottom-[calc(2rem+env(safe-area-inset-bottom))] right-3 flex w-[4.5rem] flex-col overflow-hidden rounded-lg bg-white font-mono text-xs ring-1 ring-cloud-200">
        <button type="button" aria-label="Zoom in" onClick={() => mapRef.current?.zoomIn()} className={CORNER_BTN}>
          <span className="font-sans text-xl leading-none">+</span>
        </button>
        <button type="button" aria-label="Zoom out" onClick={() => mapRef.current?.zoomOut()} className={CORNER_BTN}>
          <span className="font-sans text-xl leading-none">−</span>
        </button>
        {Math.abs(bearing) > 0.5 && (
          <button type="button" aria-label="Point north" onClick={() => mapRef.current?.resetNorth()} className={CORNER_BTN}>
            N
          </button>
        )}
        <button type="button" data-tour="map-location" onClick={() => void goHome()} disabled={locating} className={CORNER_BTN}>
          {locating ? '…' : 'LOCATE'}
        </button>
        {/* Phones: the key folds away behind this, so the map gets the screen */}
        <button type="button" onClick={() => setKeyOpen((v) => !v)} aria-pressed={keyOpen} aria-label="Map key" className={`${CORNER_BTN} sm:hidden ${keyOpen ? '!bg-ink text-white' : ''}`}>
          KEY
        </button>
        <button
          type="button"
          data-tour="map-layers"
          onClick={() => setLayersOn((v) => !v)}
          aria-pressed={layersOn}
          title="Airports, approach corridors and traffic"
          className={`${CORNER_BTN} ${layersOn ? '!bg-ink text-white' : ''}`}
        >
          LAYERS
        </button>
      </div>

      {/* Above the legend: place your next zone when you have one free */}
      {spot && !showZones && !selected && !catchOpen && zoneState?.home && freeSlot && (
        <div className="absolute bottom-20 left-4 right-24 flex flex-wrap gap-2">
          <Button icon={Plus} onClick={() => startPlacing({ kind: 'add' })}>
            Place zone {zones.length + 1}
          </Button>
        </div>
      )}

      {/* Bottom: the legend as one line on a white fade; out of the way while a panel is open */}
      {spot && !showZones && !selected && !catchOpen && (
        <ul
          data-tour="map-legend"
          className={`pointer-events-none absolute bottom-0 left-0 right-24 flex-wrap gap-x-4 gap-y-1 bg-gradient-to-t from-white/95 from-45% to-white/0 px-4 pb-3 pt-6 text-sm text-ink-muted sm:flex ${keyOpen ? 'flex pb-8' : 'hidden'}`}
        >
          {RARITY_TIERS.map((t) => (
            <li key={t} className="flex items-center gap-1.5">
              <svg viewBox="0 0 24 24" className="size-3.5" aria-hidden>
                <path d={PLANE_PATH} fill={iconColor(t)} />
              </svg>
              {TIER_LABEL[t]}
            </li>
          ))}
          <li className="flex items-center gap-1.5">
            <span className="size-3 rounded-full border-2 border-jade bg-jade/20" aria-hidden />
            Catchable now
          </li>
          <li className="flex items-center gap-1.5">
            <span className="flex size-3.5 items-center justify-center rounded-[3px] bg-caught text-xs font-bold leading-none text-white" aria-hidden>
              ✓
            </span>
            Caught today
          </li>
        </ul>
      )}

      {zoneState?.coverage && !zoneState.coverage.ready && (
        <p className="pointer-events-none absolute bottom-14 left-4 max-w-xs rounded-lg bg-white/95 px-3 py-2 text-sm ring-1 ring-cloud-200">
          This is a new coverage area for you. Live planes here start appearing within a minute.
        </p>
      )}

      {!spot && !showZones && !selected && !catchOpen && (
        <div className="pointer-events-auto absolute bottom-4 left-4 right-4 max-w-md rounded-lg bg-white p-4 ring-1 ring-cloud-200 sm:right-auto">
          <HomeStatus />
        </div>
      )}

      {(showZones || selected || catchOpen) && (
        <div
          className={`absolute inset-x-0 bottom-0 flex max-h-[70%] flex-col p-4 sm:inset-x-auto sm:bottom-auto sm:left-4 sm:w-[440px] ${
            // Below the header's "My zones" row when it shows, so the two never overlap.
            spot && !placing ? 'sm:top-[6rem] sm:max-h-[calc(100%-7.5rem)]' : 'sm:top-[5.5rem] sm:max-h-[calc(100%-7rem)]'
          }`}
        >
          {/* Zones and the list sit on a white panel; a picked plane's card sits straight on the map
              (the card is already a card: no card inside a card). */}
          {/* It scrolls inside itself, so the scrollbar sits within the panel, not out over the map. */}
          <div className={`min-h-0 overflow-y-auto ${showZones || !selected ? 'rounded-lg bg-white p-4 ring-1 ring-cloud-200' : ''}`}>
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
                <div>
                  {/* Its own row above the card, so it never covers the card's bookmark tabs */}
                  <div className="mb-2 flex justify-end">
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={X}
                      onClick={() => setSelectedHex(null)}
                      aria-label={catchOpen ? 'Back to the catchable list' : 'Close plane details'}
                      className="!px-2.5"
                    />
                  </div>
                  <TargetCard key={selected.hex} plane={selected} queue={[]} onPick={setSelectedHex} direction={0} onMap />
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** One square in the map's corner column. */
const CORNER_BTN =
  'flex h-11 items-center active:bg-cloud-200 sm:h-9 justify-center border-b border-cloud-200 last:border-b-0 transition-colors hover:bg-cloud-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink disabled:text-ink-faint';

/** Planes inside your active zones right now, rarest first. */
function CatchableList({ planes, onSelect, onClose }: { planes: NearbyAircraft[]; onSelect: (hex: string) => void; onClose: () => void }) {
  const own = planes.filter((p) => !p.borrowFrom);
  const borrow = planes.filter((p) => p.borrowFrom);
  return (
    <div>
      <div className="mb-2 flex items-start justify-between gap-3">
        <h2 className="flex items-baseline gap-2.5 text-2xl">
          Catchable now <span className="font-mono font-normal text-ink-muted">{planes.length}</span>
        </h2>
        <Button variant="ghost" icon={X} onClick={onClose} aria-label="Close" className="!px-2.5" />
      </div>
      {own.length === 0 ? (
        <p className="text-ink-muted">Nothing is inside your active zones right now. Planes show up here, and get a green ring on the map, as they fly in.</p>
      ) : (
        <>
          <p className="text-ink-muted">Inside your active zones, rarest first. Tap one for details.</p>
          <div className="mt-2 border-t border-cloud-200">
            {own.map((p) => (
              <PlaneRow key={p.hex} plane={p} onSelect={() => onSelect(p.hex)} />
            ))}
          </div>
        </>
      )}
      {/* The Catches record's Borrow a sky: planes in friends' zones, one catch a day. */}
      {borrow.length > 0 && (
        <div className="mt-6">
          <h3 className="flex items-center gap-2 border-b border-ink pb-2 font-mono text-[11px] font-normal uppercase tracking-[0.08em] text-ink-muted">
            <span className="rounded-[3px] bg-ink px-1.5 py-1 font-display text-[11px] font-bold leading-none tracking-[0.08em] text-white">Catches record</span>
            In friends&rsquo; skies · {borrow.length}
          </h3>
          <p className="mt-2 text-sm text-ink-muted">
            You can catch {PERKS.borrowsPerDay} of these a day. Each one is yours: the friend whose zone it is gets +{PERKS.landingFee} XP and can&rsquo;t catch it for an hour.
          </p>
          <div className="mt-1">
            {borrow.map((p) => (
              <PlaneRow key={p.hex} plane={p} onSelect={() => onSelect(p.hex)} />
            ))}
          </div>
        </div>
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
        shape: planeShapeFor(p.typeCode),
        track: p.trackDeg ?? 0,
        rank: TIER_RANK[p.tier],
        catchable: p.catchable && !caught.has(p.hex),
        borrow: Boolean(p.borrowFrom),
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
  ctx.fillStyle = '#0C6354';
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

function planeIcon(color: string, d: string): ImageData {
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(2, 2);
  ctx.scale((size - 4) / 24, (size - 4) / 24);
  const path = new Path2D(d);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineJoin = 'round';
  ctx.stroke(path);
  ctx.fillStyle = color;
  ctx.fill(path);
  return ctx.getImageData(0, 0, size, size);
}

