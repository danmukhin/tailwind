import type { GuideRoute } from '@tw/shared';
import gsap from 'gsap';
import type { GeoJSONSource, Map as MlMap } from 'maplibre-gl';
import { COLORS } from './airportLayers.ts';

type Pos = [number, number];

/** Route layers: the whole route faint and dashed, the part already walked solid, and the walker. */
export function addRouteLayers(map: MlMap) {
  const empty = { type: 'FeatureCollection', features: [] } as never;
  map.addSource('route', { type: 'geojson', data: empty });
  map.addSource('route-done', { type: 'geojson', data: empty });
  map.addSource('walker', { type: 'geojson', data: empty });
  const color = ['case', ['==', ['get', 'mode'], 'train'], COLORS.rail, COLORS.route] as never;
  map.addLayer({
    id: 'ap-route-ahead',
    type: 'line',
    source: 'route',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-opacity': 0.45, 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 2, 17, 5], 'line-dasharray': [1, 1.6] },
  });
  map.addLayer({
    id: 'ap-route-done',
    type: 'line',
    source: 'route-done',
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 3.5, 17, 8] },
  });
  map.addLayer({
    id: 'ap-walker-halo',
    type: 'circle',
    source: 'walker',
    paint: { 'circle-radius': 18, 'circle-color': COLORS.route, 'circle-opacity': 0.22, 'circle-pitch-alignment': 'map' },
  });
  map.addLayer({
    id: 'ap-walker',
    type: 'circle',
    source: 'walker',
    paint: { 'circle-radius': 7, 'circle-color': COLORS.route, 'circle-stroke-color': '#FFFFFF', 'circle-stroke-width': 2.5, 'circle-pitch-alignment': 'map' },
  });
}

/** Metres between two [lon, lat] points (flat approximation, fine at airport scale). */
function metres(a: Pos, b: Pos) {
  const k = Math.cos((a[1] * Math.PI) / 180) * 111_320;
  return Math.hypot((b[0] - a[0]) * k, (b[1] - a[1]) * 110_540);
}

/** Compass bearing from a to b in degrees. */
function bearing(a: Pos, b: Pos) {
  const k = Math.cos((a[1] * Math.PI) / 180);
  return (Math.atan2((b[0] - a[0]) * k, b[1] - a[1]) * 180) / Math.PI;
}

/** Shortest turn from one bearing to another, so the camera never spins the long way round. */
const turn = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180;

/** One leg prepared for animation: its polyline with cumulative lengths. */
function prepare(route: GuideRoute) {
  return route.legs.map((leg) => {
    const cum = [0];
    for (let i = 1; i < leg.coords.length; i++) cum.push(cum[i - 1]! + metres(leg.coords[i - 1]!, leg.coords[i]!));
    return { leg, cum, length: cum[cum.length - 1]! };
  });
}

/** The point a fraction f along a polyline, plus the walked part up to it. */
function along(coords: Pos[], cum: number[], f: number): { at: Pos; done: Pos[] } {
  const target = f * cum[cum.length - 1]!;
  let i = 1;
  while (i < cum.length - 1 && cum[i]! < target) i++;
  const seg = cum[i]! - cum[i - 1]! || 1;
  const t = Math.min(1, Math.max(0, (target - cum[i - 1]!) / seg));
  const a = coords[i - 1]!;
  const b = coords[i] ?? a;
  const at: Pos = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  return { at, done: [...coords.slice(0, i), at] };
}

export interface WalkPlayer {
  replay(): void;
  kill(): void;
  /** For tests in development: jump the animation to a point (0–1). */
  seek(p: number): void;
}

/**
 * Show a route and play it: the walker moves along each leg in proportion to its real time, the
 * camera follows (closer on foot, higher on the train), and onTick reports the trip's elapsed
 * seconds for the on-screen clock. A drag or scroll hands the camera back to the user.
 */
export function playWalk(map: MlMap, route: GuideRoute, onTick: (elapsedS: number, mode: 'walk' | 'train') => void): WalkPlayer {
  const legs = prepare(route);
  const feature = (mode: string, coords: Pos[]) => ({ type: 'Feature', properties: { mode }, geometry: { type: 'LineString', coordinates: coords } });
  (map.getSource('route') as GeoJSONSource).setData({ type: 'FeatureCollection', features: legs.map((l) => feature(l.leg.mode, l.leg.coords)) } as never);

  // About 1 second of animation per 1.5 minutes of trip, between 6 and 16 seconds.
  const duration = Math.min(16, Math.max(6, route.seconds / 90));
  const total = route.seconds || 1;
  const state = { p: 0 };
  let follow = true;
  let camBearing = map.getBearing();
  const stopFollow = () => (follow = false);
  map.on('mousedown', stopFollow);
  map.on('touchstart', stopFollow);
  map.on('wheel', stopFollow);

  const render = () => {
    const elapsed = state.p * total;
    let acc = 0;
    const done: unknown[] = [];
    let at: Pos = legs[0]!.leg.coords[0]!;
    let mode: 'walk' | 'train' = 'walk';
    let ahead: Pos = at;
    for (const l of legs) {
      if (elapsed >= acc + l.leg.seconds) {
        done.push(feature(l.leg.mode, l.leg.coords));
      } else {
        const f = (elapsed - acc) / (l.leg.seconds || 1);
        const now = along(l.leg.coords, l.cum, Math.max(0, f));
        done.push(feature(l.leg.mode, now.done));
        at = now.at;
        mode = l.leg.mode;
        // Look a little ahead to set the camera's heading.
        ahead = along(l.leg.coords, l.cum, Math.min(1, f + 40 / (l.length || 1))).at;
        break;
      }
      acc += l.leg.seconds;
      at = l.leg.coords[l.leg.coords.length - 1]!;
    }
    (map.getSource('route-done') as GeoJSONSource).setData({ type: 'FeatureCollection', features: done } as never);
    (map.getSource('walker') as GeoJSONSource).setData({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: at } } as never);
    if (follow && metres(at, ahead) > 3) {
      camBearing += turn(camBearing, bearing(at, ahead)) * 0.06;
      map.jumpTo({ center: at, bearing: camBearing, pitch: mode === 'train' ? 55 : 64, zoom: mode === 'train' ? 15.6 : 17 });
    }
    onTick(Math.min(total, elapsed), mode);
  };

  const showWhole = () => {
    const all = route.legs.flatMap((l) => l.coords);
    const xs = all.map((c) => c[0]);
    const ys = all.map((c) => c[1]);
    map.fitBounds(
      [
        [Math.min(...xs), Math.min(...ys)],
        [Math.max(...xs), Math.max(...ys)],
      ],
      { padding: { top: 90, bottom: 90, left: 400, right: 90 }, pitch: 50, bearing: map.getBearing(), duration: 1600, maxZoom: 17 },
    );
  };

  const tl = gsap.timeline({ onUpdate: render, onComplete: () => follow && showWhole() });
  tl.to(state, { p: 1, duration, ease: 'none' });

  return {
    replay() {
      follow = true;
      camBearing = map.getBearing();
      tl.restart();
    },
    kill() {
      tl.kill();
      map.off('mousedown', stopFollow);
      map.off('touchstart', stopFollow);
      map.off('wheel', stopFollow);
      const empty = { type: 'FeatureCollection', features: [] } as never;
      (map.getSource('route') as GeoJSONSource | undefined)?.setData(empty);
      (map.getSource('route-done') as GeoJSONSource | undefined)?.setData(empty);
      (map.getSource('walker') as GeoJSONSource | undefined)?.setData(empty);
    },
    seek(p: number) {
      tl.progress(p);
      render();
    },
  };
}
