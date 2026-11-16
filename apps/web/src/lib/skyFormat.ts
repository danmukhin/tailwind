/** Formatting shared by the Home Sky pages (Sky, report, display). */

export const fmtFt = (ft: number) => `${ft.toLocaleString()} ft`;

/** 640 m, 1.9 km */
export const fmtM = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);

export const fmtTime = (iso: string | number) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** "just now", "12 min ago", "2 h 5 min ago", or a clock time after a day. */
export function ago(iso: string, now = Date.now()) {
  const min = Math.round((now - new Date(iso).getTime()) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h} h ${min % 60} min ago` : `at ${fmtTime(iso)}`;
}

/** "Southwest Airlines Boeing 737-800", or the callsign when the airline isn't known. */
export const planeName = (p: { airlineName: string | null; callsign: string; typeName: string }) =>
  `${p.airlineName ?? p.callsign} ${p.typeName}`.trim();

export function motion(fpm: number | null) {
  if (fpm == null || Math.abs(fpm) < 300) return 'level';
  return fpm < 0 ? 'descending' : 'climbing';
}
