/**
 * Build src/fairness/airports.json from OurAirports (public domain, https://ourairports.com/data/).
 *
 *   1. Download airports.csv and runways.csv into data/ourairports/ (git-ignored).
 *   2. npm run airports:build -w @tw/api
 *
 * Keeps airports with airline service worldwide (large airports, and medium ones with scheduled
 * service), so fairness works wherever a pilot's coverage area is, with the coordinates and true
 * headings of each open runway's ends.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DATA = fileURLToPath(new URL('../../../data/ourairports/', import.meta.url));
const OUT = fileURLToPath(new URL('../src/fairness/airports.json', import.meta.url));

/** Minimal CSV parser: quoted fields, doubled quotes, commas inside quotes. */
function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field || row.length) rows.push([...row, field]);
  const [header, ...body] = rows;
  return body.filter((r) => r.length === header!.length).map((r) => Object.fromEntries(header!.map((h, i) => [h, r[i]!])));
}

const num = (s: string | undefined) => (s && s.trim() !== '' && Number.isFinite(Number(s)) ? Math.round(Number(s) * 1e5) / 1e5 : null);

const airports = parseCsv(readFileSync(`${DATA}airports.csv`, 'utf8'));
const runways = parseCsv(readFileSync(`${DATA}runways.csv`, 'utf8'));

const kept = airports.filter((a) => {
  const lat = num(a.latitude_deg);
  const lon = num(a.longitude_deg);
  if (lat == null || lon == null) return false;
  return a.type === 'large_airport' || (a.type === 'medium_airport' && a.scheduled_service === 'yes');
});

const byRef = new Map<string, typeof runways>();
for (const r of runways) {
  if (r.closed === '1') continue;
  byRef.set(r.airport_ref!, [...(byRef.get(r.airport_ref!) ?? []), r]);
}

const out = kept.map((a) => ({
  ident: a.ident,
  iata: a.iata_code || null,
  name: a.name,
  type: a.type === 'large_airport' ? 'large' : 'medium',
  lat: num(a.latitude_deg)!,
  lon: num(a.longitude_deg)!,
  runways: (byRef.get(a.id!) ?? [])
    .map((r) => ({
      lengthFt: num(r.length_ft),
      ends: [
        { ident: r.le_ident, lat: num(r.le_latitude_deg), lon: num(r.le_longitude_deg), headingDeg: num(r.le_heading_degT) },
        { ident: r.he_ident, lat: num(r.he_latitude_deg), lon: num(r.he_longitude_deg), headingDeg: num(r.he_heading_degT) },
      ],
    }))
    // Only runways long enough for airliners, with both ends located.
    .filter((r) => (r.lengthFt ?? 0) >= 5000 && r.ends.every((e) => e.lat != null && e.lon != null)),
}));

writeFileSync(
  OUT,
  JSON.stringify(
    { source: 'OurAirports (public domain), https://ourairports.com/data/', builtAt: new Date().toISOString(), airports: out },
  ),
);
console.log(`Kept ${out.length} airports, ${out.reduce((n, a) => n + a.runways.length, 0)} runways → ${OUT}`);
