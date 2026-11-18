/**
 * Import BTS On-Time Performance months into `ontime_flights`.
 *
 *   1. Download monthly zips from https://transtats.bts.gov/PREZIP/ into data/bts/, named
 *      On_Time_Marketing_Carrier_On_Time_Performance_Beginning_January_2018_YYYY_M.zip
 *   2. npm run odds:import                  (every zip in data/bts not imported yet)
 *      npm run odds:import -- 2026-8        (just these months; re-imports them)
 *
 * Each month is replaced as a whole inside one transaction, so a failed import leaves nothing
 * half-loaded. Rows stream from the zip straight into Postgres COPY: the 250 MB CSV never sits in
 * memory or on disk.
 */
import { createReadStream, readdirSync } from 'node:fs';
import { Unzip, UnzipInflate } from 'fflate';
import postgres from 'postgres';
import { BTS_DIR, config } from './config.ts';

const FILE_RE = /^On_Time_Marketing_Carrier_On_Time_Performance_Beginning_January_2018_(\d{4})_(\d{1,2})\.zip$/;

/** BTS column → how to turn it into a COPY CSV cell ('' = NULL). Order = table column order. */
const COLUMNS: { col: string; from: string; as: 'text' | 'int' | 'bool' | 'date' }[] = [
  { col: 'flight_date', from: 'FlightDate', as: 'date' },
  { col: 'mkt_carrier', from: 'IATA_Code_Marketing_Airline', as: 'text' },
  { col: 'mkt_flight', from: 'Flight_Number_Marketing_Airline', as: 'int' },
  { col: 'op_carrier', from: 'Operating_Airline', as: 'text' },
  { col: 'op_flight', from: 'Flight_Number_Operating_Airline', as: 'int' },
  { col: 'tail', from: 'Tail_Number', as: 'text' },
  { col: 'origin', from: 'Origin', as: 'text' },
  { col: 'dest', from: 'Dest', as: 'text' },
  { col: 'crs_dep', from: 'CRSDepTime', as: 'int' },
  { col: 'dep_time', from: 'DepTime', as: 'int' },
  { col: 'dep_delay', from: 'DepDelay', as: 'int' },
  { col: 'taxi_out', from: 'TaxiOut', as: 'int' },
  { col: 'wheels_off', from: 'WheelsOff', as: 'int' },
  { col: 'wheels_on', from: 'WheelsOn', as: 'int' },
  { col: 'taxi_in', from: 'TaxiIn', as: 'int' },
  { col: 'crs_arr', from: 'CRSArrTime', as: 'int' },
  { col: 'arr_time', from: 'ArrTime', as: 'int' },
  { col: 'arr_delay', from: 'ArrDelay', as: 'int' },
  { col: 'cancelled', from: 'Cancelled', as: 'bool' },
  { col: 'cancel_code', from: 'CancellationCode', as: 'text' },
  { col: 'diverted', from: 'Diverted', as: 'bool' },
  { col: 'distance_mi', from: 'Distance', as: 'int' },
];

/** Split one CSV line, honouring "quoted, fields" (BTS quotes city names like "Chicago, IL"). */
export function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (quoted) {
      if (c === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else quoted = false;
      } else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
}

function cell(raw: string | undefined, as: 'text' | 'int' | 'bool' | 'date'): string {
  const v = (raw ?? '').trim();
  if (v === '') return as === 'bool' ? 'f' : '';
  if (as === 'int') {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? String(n) : '';
  }
  if (as === 'bool') return Number(v) >= 1 ? 't' : 'f';
  // Codes, tails and dates never contain commas or quotes, but be safe.
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** Stream the CSV inside a BTS zip, calling onLine for each line (header included). */
function streamZipLines(path: string, onLine: (line: string) => boolean, done: (err?: Error) => void) {
  const input = createReadStream(path);
  const decoder = new TextDecoder('utf-8');
  let rest = '';
  let found = false;
  let resume: (() => void) | null = null;

  const unzip = new Unzip((file) => {
    if (!file.name.toLowerCase().endsWith('.csv')) return;
    found = true;
    file.ondata = (err, chunk, final) => {
      if (err) return done(err);
      rest += decoder.decode(chunk, { stream: !final });
      const lines = rest.split('\n');
      rest = lines.pop() ?? '';
      let ok = true;
      for (const l of lines) if (!onLine(l.replace(/\r$/, ''))) ok = false;
      if (final) {
        if (rest.trim()) onLine(rest.replace(/\r$/, ''));
        done();
      } else if (!ok) {
        // COPY is behind: stop reading the zip until it drains.
        input.pause();
        resume = () => input.resume();
      }
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  input.on('data', (c) => unzip.push(c as Uint8Array));
  input.on('end', () => {
    unzip.push(new Uint8Array(0), true);
    if (!found) done(new Error(`no CSV inside ${path}`));
  });
  input.on('error', (e) => done(e));
  return { onDrain: () => (resume ? (resume(), (resume = null)) : undefined) };
}

async function importMonth(sql: postgres.Sql, file: string, month: string) {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const start = `${y}-${String(m).padStart(2, '0')}-01`;
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  const t0 = Date.now();

  const rows = await sql.begin(async (tx) => {
    await tx`delete from ontime_flights where flight_date >= ${start} and flight_date < ${next}`;
    const cols = COLUMNS.map((c) => c.col).join(', ');
    const writable = await tx.unsafe(`copy ontime_flights (${cols}) from stdin with (format csv)`).writable();

    let header: string[] | null = null;
    let index: number[] = [];
    let count = 0;
    let outside = 0;
    await new Promise<void>((resolve, reject) => {
      const reader = streamZipLines(
        `${BTS_DIR}${file}`,
        (line) => {
          if (!line) return true;
          const cells = splitCsv(line);
          if (!header) {
            header = cells.map((h) => h.trim());
            index = COLUMNS.map((c) => {
              const i = header!.indexOf(c.from);
              if (i < 0) throw new Error(`column ${c.from} missing in ${file}`);
              return i;
            });
            return true;
          }
          const date = cells[index[0]!] ?? '';
          if (date < start || date >= next) {
            outside++;
            return true;
          }
          count++;
          return writable.write(COLUMNS.map((c, k) => cell(cells[index[k]!], c.as)).join(',') + '\n');
        },
        (err) => (err ? reject(err) : writable.end(() => resolve())),
      );
      writable.on('drain', reader.onDrain);
      writable.on('error', reject);
    });
    if (outside) console.warn(`  ${outside} rows outside ${month} skipped`);
    await tx`insert into ontime_imports (month, rows) values (${month}, ${count})
             on conflict (month) do update set rows = excluded.rows, imported_at = now()`;
    return count;
  });
  console.log(`  ${month}: ${rows.toLocaleString()} flights in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}

async function main() {
  const wanted = process.argv.slice(2).map((a) => {
    const [y, m] = a.split('-').map(Number);
    if (!y || !m) throw new Error(`Months look like 2026-8, got "${a}"`);
    return `${y}-${String(m).padStart(2, '0')}`;
  });
  const files = readdirSync(BTS_DIR)
    .map((f) => ({ f, m: FILE_RE.exec(f) }))
    .filter((x): x is { f: string; m: RegExpExecArray } => x.m != null)
    .map(({ f, m }) => ({ file: f, month: `${m[1]}-${m[2]!.padStart(2, '0')}` }))
    .sort((a, b) => a.month.localeCompare(b.month));
  if (files.length === 0) {
    console.error(`No BTS zips in ${BTS_DIR}. See the comment at the top of this file.`);
    process.exit(1);
  }

  const sql = postgres(config.DATABASE_URL, { max: 1, onnotice: () => {} });
  try {
    const done = new Set((await sql<{ month: string }[]>`select month from ontime_imports`).map((r) => r.month));
    const todo = wanted.length ? files.filter((f) => wanted.includes(f.month)) : files.filter((f) => !done.has(f.month));
    if (todo.length === 0) console.log('Nothing to import: every downloaded month is already loaded.');
    for (const f of todo) {
      console.log(`Importing ${f.file}`);
      await importMonth(sql, f.file, f.month);
    }
    const [tot] = await sql<{ n: string; months: string }[]>`
      select sum(rows)::text as n, string_agg(month, ', ' order by month) as months from ontime_imports`;
    console.log(`Done. ${Number(tot?.n ?? 0).toLocaleString()} flights loaded in total (${tot?.months ?? 'none'}).`);
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
