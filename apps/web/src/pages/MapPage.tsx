import { CATCH_RADIUS_KM, RARITY_TIERS, type NearbyAircraft, type RarityTier } from '@tw/shared';
import { Button } from '../components/Button.tsx';
import { X } from 'lucide-react';
import type { Feature, FeatureCollection, Polygon } from 'geojson';
import maplibregl, { type GeoJSONSource, type Map as MlMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { PlaneRow } from '../components/PlaneRow.tsx';
import { SpotPicker } from '../components/SpotPicker.tsx';
import { useAircraft, useLive } from '../lib/api.ts';
import { CORAL, INK, PLANE_PATH, TIER_HEX, TIER_LABEL, TIER_RANK } from '../lib/format.ts';
import { useReleaseEscapes } from '../lib/escapes.ts';
import { useGlide } from '../lib/glide.ts';
import { useSpot } from '../lib/spot.tsx';

const MAP_RADIUS_KM = 450;
const STYLE_URL = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';

/** Common planes in ink so the rarer colors stand out. */
const iconColor = (tier: RarityTier) => (tier === 'common' ? INK : TIER_HEX[tier]);

export function MapPage() {
  const { spot } = useSpot();
  const live = useLive(spot.lat, spot.lon, MAP_RADIUS_KM);
  const planes = live.data?.aircraft ?? [];
  const gliding = useGlide(planes);
  useReleaseEscapes(planes);

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const [ready, setReady] = useState(false);
  const [params] = useSearchParams();
  const [selectedHex, setSelectedHex] = useState<string | null>(() => params.get('plane'));
  const flownTo = useRef<string | null>(null);
  const selected = planes.find((p) => p.hex === selectedHex) ?? null;
  const detail = useAircraft(selectedHex).data;

  // Create the map once.
  useEffect(() => {
    if (!containerRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: STYLE_URL,
      center: [spot.lon, spot.lat],
      zoom: 8.5,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    // Dev-only handle for automated UI checks; stripped from production builds.
    if (import.meta.env.DEV) (window as unknown as { __tailwindMap?: MlMap }).__tailwindMap = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'bottom-right');

    map.on('load', () => {
      for (const tier of RARITY_TIERS) map.addImage(`plane-${tier}`, planeIcon(iconColor(tier)), { pixelRatio: 2 });

      map.addSource('catch-zone', { type: 'geojson', data: circle(spot.lon, spot.lat, CATCH_RADIUS_KM) });
      map.addLayer({ id: 'catch-fill', type: 'fill', source: 'catch-zone', paint: { 'fill-color': CORAL, 'fill-opacity': 0.12 } });
      map.addLayer({ id: 'catch-line', type: 'line', source: 'catch-zone', paint: { 'line-color': CORAL, 'line-width': 2 } });

      map.addSource('you', { type: 'geojson', data: point(spot.lon, spot.lat) });
      map.addLayer({
        id: 'you',
        type: 'circle',
        source: 'you',
        paint: { 'circle-radius': 5, 'circle-color': INK, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2 },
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
        id: 'planes',
        type: 'symbol',
        source: 'planes',
        layout: {
          'icon-image': ['concat', 'plane-', ['get', 'tier']],
          'icon-rotate': ['get', 'track'],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-size': ['match', ['get', 'tier'], 'common', 0.75, 1],
          'symbol-sort-key': ['get', 'rank'],
          'text-field': ['step', ['zoom'], '', 9, ['get', 'callsign']],
          'text-font': ['Montserrat Medium', 'Open Sans Regular'],
          'text-size': 11,
          'text-offset': [0, 1.5],
          'text-anchor': 'top',
          'text-optional': true,
        },
        paint: { 'text-color': INK, 'text-halo-color': '#FFFFFF', 'text-halo-width': 1.5 },
      });

      map.on('click', 'planes', (e) => {
        const hex = e.features?.[0]?.properties?.hex as string | undefined;
        if (hex) setSelectedHex(hex);
      });
      map.on('mouseenter', 'planes', () => (map.getCanvas().style.cursor = 'pointer'));
      map.on('mouseleave', 'planes', () => (map.getCanvas().style.cursor = ''));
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
    (mapRef.current?.getSource('planes') as GeoJSONSource | undefined)?.setData(toGeoJson(gliding));
  }, [ready, gliding]);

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
    map.flyTo({ center: [p.lon, p.lat], zoom: 9, duration: 1600 });
  }, [ready, planes, selectedHex, params]);

  // Follow the selected spot. The map starts centered on it, so only fly when it changes
  // (otherwise this would cancel the fly-to for a plane opened from an alert).
  const shownSpot = useRef(`${spot.lat},${spot.lon}`);
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    (map.getSource('catch-zone') as GeoJSONSource).setData(circle(spot.lon, spot.lat, CATCH_RADIUS_KM));
    (map.getSource('you') as GeoJSONSource).setData(point(spot.lon, spot.lat));
    const key = `${spot.lat},${spot.lon}`;
    if (key === shownSpot.current) return;
    shownSpot.current = key;
    map.flyTo({ center: [spot.lon, spot.lat], zoom: 8.5 });
  }, [ready, spot.lat, spot.lon]);

  return (
    <div className="relative h-full">
      <div ref={containerRef} className="absolute inset-0" />

      <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-3 p-4">
        <div className="pointer-events-auto">
          <SpotPicker />
        </div>
        <div className="pointer-events-auto rounded-lg bg-white/90 px-3 py-2 backdrop-blur">
          <p className="tabular text-sm font-semibold">{planes.length} airliners</p>
          <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
            {RARITY_TIERS.map((t) => (
              <li key={t} className="flex items-center gap-1 text-sm text-ink-muted">
                <svg viewBox="0 0 24 24" className="size-3.5" aria-hidden>
                  <path d={PLANE_PATH} fill={iconColor(t)} />
                </svg>
                {TIER_LABEL[t]}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {selected && (
        <div className="absolute inset-x-0 bottom-0 p-4 sm:inset-x-auto sm:bottom-auto sm:left-4 sm:top-20 sm:w-[440px] sm:max-h-[calc(100%-6rem)] sm:overflow-y-auto">
          <div className="relative overflow-hidden rounded-xl bg-white">
            <Button
              variant="secondary"
              size="sm"
              icon={X}
              onClick={() => setSelectedHex(null)}
              aria-label="Close plane details"
              className="absolute right-3 top-3 z-10 !px-2"
            />
            <PlaneRow plane={selected} expanded />
          </div>
        </div>
      )}
    </div>
  );
}

function toGeoJson(planes: NearbyAircraft[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: planes.map((p) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
      properties: { hex: p.hex, callsign: p.callsign, tier: p.tier, track: p.trackDeg ?? 0, rank: TIER_RANK[p.tier] },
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

/** Approximate circle polygon around a point, for the catch zone. */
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
