import { bearingDeg, haversineKm } from '@tw/shared';
import { LngLat, type CameraOptions, type Map as MlMap } from 'maplibre-gl';
import type { FlightPose } from './flight.ts';
import type { PlaneSize } from './planeModel.ts';

export type CamMode = 'chase' | 'window' | 'orbit' | 'ground';

/** Vertical field of view per mode, degrees. Cabin and ground use wider, phone-camera-like lenses. */
export const FOV: Record<CamMode, number> = { chase: 36.87, orbit: 36.87, ground: 50, window: 58 };

/** Mutable camera controls (tweened by GSAP for the intro, changed by drag and scroll). */
export interface CamControls {
  /** Distance behind the plane, meters (chase/orbit). */
  dist: number;
  /** Look-around angle, degrees (0 = the default framing). */
  yaw: number;
  /** Look up/down offset, degrees. */
  tilt: number;
}

const M_PER_DEG = 111_320;
const DEG = Math.PI / 180;

/** Move a point by meters east/north and return a LngLat. */
function offset(lat: number, lon: number, eastM: number, northM: number) {
  return new LngLat(lon + eastM / (M_PER_DEG * Math.cos(lat * DEG)), lat + northM / M_PER_DEG);
}

/** Plane-local meters (x right wing, -z nose) → east/north meters, ignoring pitch and bank. */
function localToEN(heading: number, x: number, z: number) {
  const h = heading * DEG;
  const fwd = -z;
  return { east: Math.cos(h) * x + Math.sin(h) * fwd, north: -Math.sin(h) * x + Math.cos(h) * fwd };
}

export interface CameraResult {
  options: CameraOptions;
  /** Model size multiplier, so a distant plane is still visible from the ground. */
  modelScale: number;
  showModel: boolean;
  /** Distance from camera to plane, km (for audio and the ground view label). */
  distanceKm: number;
  /** Camera altitude, meters (drives the haze). */
  cameraAltM: number;
}

/** Camera placement for each mode. Runs every frame. */
export function placeCamera(
  map: MlMap,
  mode: CamMode,
  pose: FlightPose,
  c: CamControls,
  spot: { lat: number; lon: number; groundM: number },
  timeS: number,
  size: PlaneSize,
): CameraResult {
  const plane = new LngLat(pose.lon, pose.lat);

  if (mode === 'window') {
    // A left window seat over the middle of the wing root, at eye height (window line), looking
    // out and a little back: the wing sweeps up from the lower right toward its tip, the engine
    // hangs below, and the horizon sits in the upper part of the pane.
    // From a side window, the plane's bank reads as the view tilting up/down and its pitch as roll.
    const r = size.length * 0.052;
    const seat = localToEN(pose.heading, -r * 1.06, size.length * 0.015);
    const cam = offset(pose.lat, pose.lon, seat.east, seat.north);
    const camAlt = pose.altM + r * 0.45;
    const look = (pose.heading - 90 - 14 + c.yaw) * DEG;
    const depression = (9 - c.tilt - pose.bank * 0.9) * DEG;
    const reach = 40;
    const target = offset(cam.lat, cam.lng, Math.sin(look) * reach, Math.cos(look) * reach);
    const options = map.calculateCameraOptionsFromTo(cam, camAlt, target, camAlt - Math.tan(depression) * reach);
    options.roll = pose.pitch * 0.8;
    return { options, modelScale: 1, showModel: true, distanceKm: 0, cameraAltM: camAlt };
  }

  if (mode === 'ground') {
    // Standing at the spot, facing the plane. Aim so the horizon stays in the shot when it can
    // (the plane above it), and only look higher when the plane is nearly overhead.
    const camAlt = spot.groundM + 2;
    const groundKm = haversineKm(spot.lat, spot.lon, pose.lat, pose.lon);
    const elev = Math.atan2(pose.altM - camAlt, groundKm * 1000) / DEG;
    const half = map.getVerticalFieldOfView() / 2;
    const aim = Math.max(elev - half * 0.75, Math.min(half * 0.55, elev + half * 0.4)) + c.tilt;
    const bearing = (bearingDeg(spot.lat, spot.lon, pose.lat, pose.lon) + c.yaw) * DEG;
    // Look-at point close by: MapLibre's near clip plane is ~2% of the camera-to-center distance,
    // and from 2 m up a far center would clip away the ground in front of you.
    const reach = 150;
    const target = offset(spot.lat, spot.lon, Math.sin(bearing) * reach, Math.cos(bearing) * reach);
    const options = map.calculateCameraOptionsFromTo(new LngLat(spot.lon, spot.lat), camAlt, target, camAlt + Math.tan(aim * DEG) * reach);
    const km = Math.hypot(groundKm, (pose.altM - camAlt) / 1000);
    // Keep the plane at least ~1° across so it's visible even 50 km away.
    return { options, modelScale: Math.min(80, Math.max(1, (km * 1000) / 2200)), showModel: true, distanceKm: km, cameraAltM: camAlt };
  }

  // Chase: a three-quarter rear view with a slow, hand-held drift. Orbit: a slow circle.
  const orbit = mode === 'orbit';
  const dist = orbit ? Math.max(c.dist, size.length * 5) : c.dist;
  const yaw = orbit ? c.yaw + timeS * 6 : c.yaw + 16 + Math.sin(timeS * 0.11) * 6;
  const dir = (pose.heading + 180 + yaw) * DEG;
  const height = dist * 0.15 + size.length * 0.12 + Math.tan(c.tilt * DEG) * dist + Math.sin(timeS * 0.17) * dist * 0.025;
  const cam = offset(pose.lat, pose.lon, Math.sin(dir) * dist, Math.cos(dir) * dist);
  // Aim a little above and ahead of the plane so it sits in the lower-middle of the frame.
  const ahead = pose.heading * DEG;
  const target = offset(pose.lat, pose.lon, Math.sin(ahead) * dist * 0.12, Math.cos(ahead) * dist * 0.12);
  const options = map.calculateCameraOptionsFromTo(cam, pose.altM + height, target, pose.altM + height * 0.62);
  options.roll = -pose.bank * 0.2;
  return { options, modelScale: 1, showModel: true, distanceKm: dist / 1000, cameraAltM: pose.altM + height };
}
