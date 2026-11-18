import type { GuideAirport } from '@tw/shared';
import type { Map as MlMap } from 'maplibre-gl';

/** CARTO's dark basemap (free with attribution, already used by Tailwind's light map). */
export const STYLE_URL = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
/** Fonts that exist in that style's glyph server. */
const FONT = ['Montserrat SemiBold', 'Open Sans Bold'];
/** Buildings are drawn taller than life so the concourses read as 3D from far away. */
export const HEIGHT_SCALE = 2.4;

/** Our layer ids, prefixed so they never clash with the basemap's own (it already has a "rail"). */
export const L = {
  apron: 'ap-apron',
  taxiway: 'ap-taxiway',
  runway: 'ap-runway',
  railBand: 'ap-rail-band',
  rail: 'ap-rail',
  buildings: 'ap-buildings-3d',
  gates: 'ap-gates',
  gateLabels: 'ap-gate-labels',
} as const;

export const COLORS = {
  terminal: '#7D8FB3',
  terminalTop: '#C4D0E8',
  bridge: '#56647F',
  apron: '#161D2B',
  taxiway: '#2A3447',
  runway: '#3A4558',
  rail: '#5DCAA5',
  gate: '#E8EEF9',
  route: '#FFB547',
};

/**
 * Add an airport's layers to the map, below the basemap's labels. Gates use feature-state
 * `selected` (from / to) and `hover`, so React only flips state instead of rebuilding layers.
 */
export function addAirportLayers(map: MlMap, airport: GuideAirport) {
  // promoteId: gate features are addressed by their OSM id for feature-state.
  map.addSource('airport', { type: 'geojson', data: airport.geojson as never, promoteId: 'id' });
  const beforeLabels = map.getStyle().layers.find((l) => l.type === 'symbol')?.id;
  const add = (layer: Parameters<MlMap['addLayer']>[0], before = beforeLabels) => map.addLayer(layer, before);
  const kind = (k: string) => ['==', ['get', 'kind'], k] as never;

  add({ id: L.apron, type: 'fill', source: 'airport', filter: kind('apron'), paint: { 'fill-color': COLORS.apron, 'fill-opacity': 0.9 } });
  add({
    id: L.taxiway,
    type: 'line',
    source: 'airport',
    filter: kind('taxiway'),
    paint: { 'line-color': COLORS.taxiway, 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 12, 1, 17, 14] },
  });
  add({
    id: L.runway,
    type: 'line',
    source: 'airport',
    filter: kind('runway'),
    paint: { 'line-color': COLORS.runway, 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 11, 3, 17, 90] },
  });
  // The airport train: a soft wide band under a bright core line.
  add({
    id: L.railBand,
    type: 'line',
    source: 'airport',
    filter: kind('train'),
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': COLORS.rail, 'line-opacity': 0.18, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 4, 17, 18] },
  });
  add({
    id: L.rail,
    type: 'line',
    source: 'airport',
    filter: kind('train'),
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': COLORS.rail, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.2, 17, 4] },
  });
  add({
    id: L.buildings,
    type: 'fill-extrusion',
    source: 'airport',
    filter: ['in', ['get', 'kind'], ['literal', ['terminal', 'bridge']]] as never,
    paint: {
      'fill-extrusion-color': [
        'case',
        ['boolean', ['feature-state', 'hover'], false],
        COLORS.terminalTop,
        ['==', ['get', 'kind'], 'bridge'],
        COLORS.bridge,
        COLORS.terminal,
      ] as never,
      'fill-extrusion-height': ['*', ['coalesce', ['get', 'heightM'], 12], HEIGHT_SCALE] as never,
      'fill-extrusion-opacity': 0.92,
      'fill-extrusion-vertical-gradient': true,
    },
  });
  // Gates sit on the roofline so they aren't hidden inside the extruded concourse.
  add(
    {
      id: L.gates,
      type: 'circle',
      source: 'airport',
      filter: kind('gate'),
      paint: {
        // MapLibre allows one zoom interpolation per expression, so it goes outside and the
        // selected/normal choice sits inside each stop.
        'circle-radius': [
          'interpolate',
          ['linear'],
          ['zoom'],
          13,
          ['case', ['boolean', ['feature-state', 'selected'], false], 5, 2.2],
          17,
          ['case', ['boolean', ['feature-state', 'selected'], false], 11, 7],
        ] as never,
        'circle-color': ['case', ['boolean', ['feature-state', 'selected'], false], COLORS.route, COLORS.gate] as never,
        'circle-stroke-color': '#0B0F17',
        'circle-stroke-width': ['case', ['boolean', ['feature-state', 'hover'], false], 3, 1] as never,
        'circle-pitch-alignment': 'map',
      },
    },
    undefined,
  );
  add(
    {
      id: L.gateLabels,
      type: 'symbol',
      source: 'airport',
      filter: kind('gate'),
      minzoom: 14.6,
      layout: {
        'text-field': ['coalesce', ['get', 'ref'], ''] as never,
        'text-font': FONT,
        'text-size': ['interpolate', ['linear'], ['zoom'], 14.6, 10, 17, 14] as never,
        'text-offset': [0, -1.1],
        'text-allow-overlap': false,
      },
      paint: {
        'text-color': ['case', ['boolean', ['feature-state', 'selected'], false], COLORS.route, COLORS.gate] as never,
        'text-halo-color': '#0B0F17',
        'text-halo-width': 1.6,
      },
    },
    undefined,
  );
}

/** Bounds of every gate of one terminal, for "fly to Terminal C". */
export function terminalBounds(airport: GuideAirport, ref: string): [[number, number], [number, number]] | null {
  const pts = airport.geojson.features
    .filter((f) => f.properties.kind === 'gate' && f.properties.terminal === ref)
    .map((f) => (f.geometry as { coordinates: [number, number] }).coordinates);
  if (!pts.length) return null;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return [
    [Math.min(...xs), Math.min(...ys)],
    [Math.max(...xs), Math.max(...ys)],
  ];
}
