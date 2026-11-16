/**
 * Home Sky: what flies over each pilot's home. The collector logs one `overflights` row per
 * plane pass near each home cell; the API turns those into reports (see SPEC.md section 7).
 */

/** A pass is logged when a plane comes this close to a home cell's center. */
export const OVERFLIGHT_RANGE_KM = 5;
/** Passes this close count as "overhead"; the rest of the range is "nearby". */
export const OVERHEAD_KM = 2;
/** A plane unseen near a cell for this long has finished its pass; seeing it again starts a new one. */
export const PASS_GAP_S = 600;
/** Keep 13 months of passes, so a year-on-year comparison works. */
export const OVERFLIGHT_KEEP_DAYS = 395;
/** Night, local time: passes starting from NIGHT_START_H until NIGHT_END_H count as night passes. */
export const NIGHT_START_H = 22;
export const NIGHT_END_H = 7;
/** Longest range one report covers. */
export const REPORT_MAX_DAYS = 93;
/** Home cell size in degrees (~1 km). Everyone whose home rounds to the same cell shares its log. */
export const HOME_CELL_DEG = 0.01;

/** The home cell a point falls in: key like "38.63,-90.20" and the cell's center. */
export function homeCell(lat: number, lon: number) {
  const cLat = Math.round(lat / HOME_CELL_DEG) * HOME_CELL_DEG;
  const cLon = Math.round(lon / HOME_CELL_DEG) * HOME_CELL_DEG;
  return { key: `${cLat.toFixed(2)},${cLon.toFixed(2)}`, lat: Number(cLat.toFixed(2)), lon: Number(cLon.toFixed(2)) };
}
