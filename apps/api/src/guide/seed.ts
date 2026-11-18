/**
 * Build an airport map from a saved Overpass JSON file instead of the live servers, for when the
 * public Overpass servers are down. The file is Overpass output (`[out:json]` … `out geom;`) and must
 * include the airport itself (aeroway=aerodrome) plus its gates, terminals and trains.
 *
 *   npm run guide:seed -- DFW data/osm/dfw.json
 */
import { readFileSync } from 'node:fs';
import { createDb, guideAirports } from '@tw/db';
import { config } from '../config.ts';
import { buildFromElements, type OsmElement } from './osm.ts';

const [iataArg, file] = process.argv.slice(2);
if (!iataArg || !file) {
  console.error('Usage: npm run guide:seed -- <IATA> <overpass-file.json>');
  process.exit(1);
}
const iata = iataArg.toUpperCase();
const { elements } = JSON.parse(readFileSync(file, 'utf8')) as { elements: OsmElement[] };
const built = buildFromElements(elements);
if (!built) {
  console.error('No aeroway=aerodrome element in that file.');
  process.exit(1);
}
const { db, close } = createDb(config.DATABASE_URL);
const values = { iata, name: built.name, lat: built.center.lat, lon: built.center.lon, geojson: built, fetchedAt: new Date() };
await db.insert(guideAirports).values(values).onConflictDoUpdate({ target: guideAirports.iata, set: values });
const kinds = new Map<string, number>();
for (const f of built.features) kinds.set(f.properties.kind, (kinds.get(f.properties.kind) ?? 0) + 1);
console.log(`${iata}: ${built.name}, ${[...kinds].map(([k, n]) => `${n} ${k}`).join(', ')}`);
await close();
