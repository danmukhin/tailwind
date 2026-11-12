const EARTH_RADIUS_KM = 6371.0088;
export const KM_PER_NM = 1.852;

const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

/** Great-circle distance between two points, in kilometers. */
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Initial compass bearing from point 1 to point 2, degrees 0–360. */
export function bearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const φ1 = toRad(lat1);
  const φ2 = toRad(lat2);
  const Δλ = toRad(lon2 - lon1);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Project a position forward along a constant track (dead reckoning).
 * Used by the alert scanner to guess where a plane will be in N seconds.
 */
export function projectPosition(
  lat: number,
  lon: number,
  trackDeg: number,
  groundSpeedKt: number,
  seconds: number,
): { lat: number; lon: number } {
  const distanceKm = groundSpeedKt * KM_PER_NM * (seconds / 3600);
  const angular = distanceKm / EARTH_RADIUS_KM;
  const bearing = toRad(trackDeg);
  const lat1 = toRad(lat);
  const lon1 = toRad(lon);

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(bearing),
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(bearing) * Math.sin(angular) * Math.cos(lat1),
      Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2),
    );

  return { lat: toDeg(lat2), lon: ((toDeg(lon2) + 540) % 360) - 180 };
}

/** Smallest absolute difference between two compass bearings, 0–180°. */
export function headingDiff(a: number, b: number): number {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
}

/** How far the plane's track may point away from its destination and still match. */
const MAX_HEADING_OFF_DEG = 40;

/**
 * Is this route really the leg the plane is flying right now?
 *
 * Route databases (adsbdb) map a callsign to ONE route, but airlines reuse a flight number
 * for several legs per day, so the cached route is often a different leg. All must hold:
 * 1. The plane is airborne (a parked plane could be about to fly any leg).
 * 2. It lies near the route: origin → plane → destination is at most 8% (+40 km) longer
 *    than flying direct.
 * 3. It's heading toward the destination: its track is within 40° of the bearing to it
 *    (skipped in the last 40 km, where approach paths can point anywhere).
 * Show a route in the UI only when this returns true.
 */
export function isRouteConsistent(
  origin: { lat: number; lon: number },
  destination: { lat: number; lon: number },
  plane: { lat: number; lon: number; trackDeg?: number | null; onGround?: boolean },
): boolean {
  if (plane.onGround) return false;

  const direct = haversineKm(origin.lat, origin.lon, destination.lat, destination.lon);
  const toDest = haversineKm(plane.lat, plane.lon, destination.lat, destination.lon);
  const viaPlane = haversineKm(origin.lat, origin.lon, plane.lat, plane.lon) + toDest;
  if (viaPlane > direct * 1.08 + 40) return false;

  if (plane.trackDeg == null || toDest < 40) return true;
  const toward = bearingDeg(plane.lat, plane.lon, destination.lat, destination.lon);
  return headingDiff(plane.trackDeg, toward) <= MAX_HEADING_OFF_DEG;
}

/** Local calendar date (YYYY-MM-DD) in a given IANA timezone. */
export function localDate(timestampMs: number, timeZone: string): string {
  // en-CA formats dates as YYYY-MM-DD.
  return new Date(timestampMs).toLocaleDateString('en-CA', { timeZone });
}
