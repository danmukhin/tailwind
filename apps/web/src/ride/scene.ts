import type { SkySpecification, StyleSpecification } from 'maplibre-gl';
import SunCalc from 'suncalc';

/**
 * The Ride Along world: satellite imagery by day, NASA city lights by night, and an atmosphere
 * whose colors follow the real sun at the plane's position. (No 3D terrain: the free elevation
 * tiles have spike artifacts, and the Midwest is flat anyway.)
 */
export const RIDE_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    satellite: {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      maxzoom: 18,
      attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
    },
    // NASA Black Marble: city lights at night (public domain), faded in after sunset.
    nightLights: {
      type: 'raster',
      tiles: ['https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png'],
      tileSize: 256,
      maxzoom: 8,
      attribution: 'Night lights: NASA Earth Observatory',
    },
  },
  layers: [
    { id: 'void', type: 'background', paint: { 'background-color': '#0B1020' } },
    { id: 'satellite', type: 'raster', source: 'satellite', paint: { 'raster-fade-duration': 0 } },
    {
      id: 'night-lights',
      type: 'raster',
      source: 'nightLights',
      // Slightly dimmed: at full strength, downtowns read as blown-out white blobs.
      paint: { 'raster-opacity': 0, 'raster-fade-duration': 0, 'raster-resampling': 'linear', 'raster-contrast': 0.1, 'raster-brightness-max': 0.82 },
    },
  ],
};

export type SkyPhase = 'Daylight' | 'Golden hour' | 'Twilight' | 'Night';

export interface Lighting {
  phase: SkyPhase;
  /** Sun elevation in degrees (negative = below the horizon). */
  sunElevation: number;
  /** Sun azimuth as a compass bearing, degrees. */
  sunBearing: number;
  sky: SkySpecification;
  /** 0–1 brightness for the satellite imagery. */
  groundBrightness: number;
  sunColor: string;
  sunIntensity: number;
  ambientIntensity: number;
  /** Navigation lights and beacon are visible when it's dark. */
  lightsOn: boolean;
  /** 0–1 opacity of the city-lights layer. */
  cityLights: number;
  /** 0–1 strength of sky reflections on the plane's paint. */
  reflections: number;
  /** Atmospheric haze toward the horizon: its color, peak opacity, and visibility distance. */
  haze: { color: string; strength: number; visibilityKm: number };
}

interface Palette {
  e: number; // sun elevation this palette applies at
  sky: string;
  horizon: string;
  fog: string;
  ground: number;
  sun: string;
  sunI: number;
  amb: number;
  city: number;
  refl: number;
  hz: number; // haze opacity at the horizon
  vis: number; // visibility, km
}

// Keyframes by sun elevation, interpolated between.
const KEYS: Palette[] = [
  { e: -18, sky: '#050A1C', horizon: '#1B2B57', fog: '#101A36', ground: 0.32, sun: '#9FB4FF', sunI: 0.9, amb: 0.7, city: 0.92, refl: 0.35, hz: 0.6, vis: 140 },
  { e: -6, sky: '#18245A', horizon: '#7A5A8C', fog: '#33345C', ground: 0.42, sun: '#C2B4FF', sunI: 1.0, amb: 0.75, city: 0.75, refl: 0.5, hz: 0.7, vis: 110 },
  { e: 0, sky: '#3B5BA8', horizon: '#FF9A6A', fog: '#E8A07E', ground: 0.62, sun: '#FFB27A', sunI: 1.6, amb: 0.65, city: 0.25, refl: 0.8, hz: 0.85, vis: 100 },
  { e: 8, sky: '#4F86D9', horizon: '#FFD2A6', fog: '#F2D6BE', ground: 0.85, sun: '#FFE2B8', sunI: 2.4, amb: 0.8, city: 0, refl: 1, hz: 0.8, vis: 120 },
  { e: 25, sky: '#3F8EF0', horizon: '#CFE6FF', fog: '#DCEBFA', ground: 1, sun: '#FFFFFF', sunI: 3, amb: 0.9, city: 0, refl: 1, hz: 0.75, vis: 150 },
];

/** Midday-ish lighting regardless of the real clock (the "Daylight" toggle). */
export function daylightAt(lat: number, lon: number): Lighting {
  const noon = SunCalc.getTimes(new Date(), lat, lon).solarNoon;
  // Mid-afternoon reads better than flat noon light.
  return lightingAt(lat, lon, new Date(noon.getTime() + 2.5 * 3600_000));
}

export function lightingAt(lat: number, lon: number, date = new Date()): Lighting {
  const pos = SunCalc.getPosition(date, lat, lon);
  const e = (pos.altitude * 180) / Math.PI;
  // SunCalc azimuth is measured from south, clockwise toward west.
  const sunBearing = ((pos.azimuth * 180) / Math.PI + 180 + 360) % 360;

  let i = KEYS.findIndex((k) => k.e > e);
  if (i === -1) i = KEYS.length - 1;
  const hi = KEYS[Math.max(i, 0)]!;
  const lo = KEYS[Math.max(i - 1, 0)]!;
  const t = hi.e === lo.e ? 1 : Math.min(1, Math.max(0, (e - lo.e) / (hi.e - lo.e)));

  const phase: SkyPhase = e > 10 ? 'Daylight' : e > -1 ? 'Golden hour' : e > -10 ? 'Twilight' : 'Night';
  return {
    phase,
    sunElevation: e,
    sunBearing,
    sky: {
      'sky-color': mix(lo.sky, hi.sky, t),
      'horizon-color': mix(lo.horizon, hi.horizon, t),
      'fog-color': mix(lo.fog, hi.fog, t),
      'sky-horizon-blend': 0.6,
      'horizon-fog-blend': 0.7,
      'fog-ground-blend': 0.35,
      'atmosphere-blend': 0.8,
    },
    groundBrightness: lerp(lo.ground, hi.ground, t),
    sunColor: mix(lo.sun, hi.sun, t),
    sunIntensity: lerp(lo.sunI, hi.sunI, t),
    ambientIntensity: lerp(lo.amb, hi.amb, t),
    lightsOn: e < 2,
    cityLights: lerp(lo.city, hi.city, t),
    reflections: lerp(lo.refl, hi.refl, t),
    haze: { color: mix(lo.fog, hi.fog, t), strength: lerp(lo.hz, hi.hz, t), visibilityKm: lerp(lo.vis, hi.vis, t) },
  };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function mix(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (p: number, s: number) => (p >> s) & 255;
  const c = (s: number) => Math.round(lerp(ch(pa, s), ch(pb, s), t));
  return `#${((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0')}`;
}
