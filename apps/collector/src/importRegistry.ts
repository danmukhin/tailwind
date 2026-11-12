/**
 * Import the FAA aircraft registry into the `registry` table.
 *
 *   1. Download https://registry.faa.gov/database/ReleasableAircraft.zip
 *   2. Extract it to data/faa/extracted/ (MASTER.txt + ACFTREF.txt)
 *   3. npm run registry:import
 *
 * The FAA updates the file daily; re-run to refresh. Only multi-engine airplanes with a
 * Mode S code are kept (that covers every airliner). Owner names are stored only for
 * organizations: individual and co-owned registrations are anonymized.
 */
import { createReadStream, existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createDb, registry } from '@tw/db';
import { sql } from 'drizzle-orm';
import { config } from './config.ts';

const DIR = fileURLToPath(new URL('../../../data/faa/extracted/', import.meta.url));
const MASTER = `${DIR}MASTER.txt`;
const ACFTREF = `${DIR}ACFTREF.txt`;

/** TYPE AIRCRAFT 5 = fixed-wing multi-engine. */
const MULTI_ENGINE_AIRPLANE = '5';
/** TYPE REGISTRANT codes that are organizations (safe to show by name). */
const ORG_TYPES = new Set([3, 5, 7, 8]);
const BATCH = 1000;

async function* rows(path: string) {
  const rl = createInterface({ input: createReadStream(path, 'utf8'), crlfDelay: Infinity });
  let header: string[] | null = null;
  for await (const raw of rl) {
    const line = raw.replace(/^﻿/, '');
    if (!line.trim()) continue;
    const cells = line.split(',').map((c) => c.trim());
    if (!header) {
      header = cells;
      continue;
    }
    yield Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ''])) as Record<string, string>;
  }
}

const toInt = (s: string) => (/^\d+$/.test(s) ? Number(s) : null);
const toDate = (s: string) => (/^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : null);
/** FAA names are ALL CAPS; make them readable, keeping common abbreviations right. */
const ABBREV: Record<string, string> = { Llc: 'LLC', Na: 'NA', Usa: 'USA', Us: 'US', Ii: 'II', Iii: 'III' };
const titleCase = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase())
    .replace(/\b(Llc|Na|Usa|Us|Ii|Iii)\b/g, (m) => ABBREV[m] ?? m);

async function main() {
  if (!existsSync(MASTER) || !existsSync(ACFTREF)) {
    console.error(`Registry files not found in ${DIR}. Download and extract ReleasableAircraft.zip first.`);
    process.exit(1);
  }

  // Model reference: code → manufacturer, model, seats, engines.
  const models = new Map<string, { mfr: string; model: string; seats: number | null; engines: number | null }>();
  for await (const r of rows(ACFTREF)) {
    models.set(r['CODE']!, { mfr: r['MFR']!, model: r['MODEL']!, seats: toInt(r['NO-SEATS']!), engines: toInt(r['NO-ENG']!) });
  }
  console.log(`[registry] ${models.size.toLocaleString()} aircraft models`);

  const { db, close } = createDb(config.DATABASE_URL);
  let batch: (typeof registry.$inferInsert)[] = [];
  let kept = 0;
  let seen = 0;

  await db.transaction(async (tx) => {
    await tx.delete(registry);
    const flush = async () => {
      if (!batch.length) return;
      await tx.insert(registry).values(batch).onConflictDoNothing();
      kept += batch.length;
      batch = [];
    };

    for await (const r of rows(MASTER)) {
      seen++;
      const hex = r['MODE S CODE HEX']?.toLowerCase();
      if (!hex || !/^[0-9a-f]{6}$/.test(hex) || r['TYPE AIRCRAFT'] !== MULTI_ENGINE_AIRPLANE) continue;
      const m = models.get(r['MFR MDL CODE']!);
      const ownerType = toInt(r['TYPE REGISTRANT']!);
      const isOrg = ownerType != null && ORG_TYPES.has(ownerType);
      batch.push({
        hex,
        nNumber: `N${r['N-NUMBER']}`,
        serial: r['SERIAL NUMBER'] || null,
        yearBuilt: toInt(r['YEAR MFR']!),
        manufacturer: m ? titleCase(m.mfr) : null,
        model: m?.model || null,
        seats: m?.seats ?? null,
        engines: m?.engines ?? null,
        ownerName: isOrg && r['NAME'] ? titleCase(r['NAME']) : null,
        ownerCity: isOrg && r['CITY'] ? titleCase(r['CITY']) : null,
        ownerState: isOrg ? r['STATE'] || null : null,
        ownerType,
        registeredOn: toDate(r['CERT ISSUE DATE']!),
        airworthyOn: toDate(r['AIR WORTH DATE']!),
      });
      if (batch.length >= BATCH) await flush();
    }
    await flush();
  });

  const [{ n }] = (await db.execute(sql`select count(*)::int as n from registry`)) as unknown as [{ n: number }];
  console.log(`[registry] scanned ${seen.toLocaleString()} registrations, stored ${kept.toLocaleString()} (table now ${n.toLocaleString()})`);
  await close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
