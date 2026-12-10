/**
 * Friendly names for common ICAO aircraft type designators.
 * Not exhaustive — unknown codes fall back to the raw code. Will move to the
 * aircraft_types table in week 3.
 */
export interface AircraftTypeInfo {
  name: string;
  manufacturer: string;
  widebody: boolean;
}

const t = (manufacturer: string, name: string, widebody = false): AircraftTypeInfo => ({
  manufacturer,
  name,
  widebody,
});

export const AIRCRAFT_TYPES: Record<string, AircraftTypeInfo> = {
  // Boeing narrowbody
  B712: t('Boeing', '717-200'),
  B733: t('Boeing', '737-300'),
  B737: t('Boeing', '737-700'),
  B738: t('Boeing', '737-800'),
  B739: t('Boeing', '737-900'),
  B37M: t('Boeing', '737 MAX 7'),
  B38M: t('Boeing', '737 MAX 8'),
  B39M: t('Boeing', '737 MAX 9'),
  B3XM: t('Boeing', '737 MAX 10'),
  B752: t('Boeing', '757-200'),
  B753: t('Boeing', '757-300'),
  // Boeing widebody
  B762: t('Boeing', '767-200', true),
  B763: t('Boeing', '767-300', true),
  B764: t('Boeing', '767-400', true),
  B772: t('Boeing', '777-200', true),
  B77L: t('Boeing', '777-200LR / 777F', true),
  B773: t('Boeing', '777-300', true),
  B77W: t('Boeing', '777-300ER', true),
  B788: t('Boeing', '787-8 Dreamliner', true),
  B789: t('Boeing', '787-9 Dreamliner', true),
  B78X: t('Boeing', '787-10 Dreamliner', true),
  B744: t('Boeing', '747-400', true),
  B748: t('Boeing', '747-8', true),
  // Airbus narrowbody
  A318: t('Airbus', 'A318'),
  A319: t('Airbus', 'A319'),
  A320: t('Airbus', 'A320'),
  A321: t('Airbus', 'A321'),
  A19N: t('Airbus', 'A319neo'),
  A20N: t('Airbus', 'A320neo'),
  A21N: t('Airbus', 'A321neo'),
  BCS1: t('Airbus', 'A220-100'),
  BCS3: t('Airbus', 'A220-300'),
  // Airbus widebody
  A306: t('Airbus', 'A300-600', true),
  A332: t('Airbus', 'A330-200', true),
  A333: t('Airbus', 'A330-300', true),
  A339: t('Airbus', 'A330-900neo', true),
  A359: t('Airbus', 'A350-900', true),
  A35K: t('Airbus', 'A350-1000', true),
  A388: t('Airbus', 'A380', true),
  // Regional
  CRJ2: t('Bombardier', 'CRJ-200'),
  CRJ7: t('Bombardier', 'CRJ-700'),
  CRJ9: t('Bombardier', 'CRJ-900'),
  E135: t('Embraer', 'ERJ-135'),
  E145: t('Embraer', 'ERJ-145'),
  E170: t('Embraer', 'E170'),
  E75L: t('Embraer', 'E175'),
  E75S: t('Embraer', 'E175'),
  E190: t('Embraer', 'E190'),
  E195: t('Embraer', 'E195'),
  E290: t('Embraer', 'E190-E2'),
  E295: t('Embraer', 'E195-E2'),
  DH8D: t('De Havilland', 'Dash 8-400'),
  AT76: t('ATR', '72-600'),
  SB20: t('Saab', '2000'),
  // Cargo / other
  MD11: t('McDonnell Douglas', 'MD-11', true),
  DC10: t('McDonnell Douglas', 'DC-10', true),
  MD83: t('McDonnell Douglas', 'MD-83'),
  B190: t('Beechcraft', '1900D'),
  FA20: t('Dassault', 'Falcon 20'),
  B350: t('Beechcraft', 'King Air 350'),
  PC12: t('Pilatus', 'PC-12'),
  A400: t('Airbus', 'A400M Atlas', true),
  C17: t('Boeing', 'C-17 Globemaster III', true),
  C130: t('Lockheed', 'C-130 Hercules'),
  B703: t('Boeing', '707-300', true),
  B722: t('Boeing', '727-200'),
  B734: t('Boeing', '737-400'),
  B735: t('Boeing', '737-500'),
  A310: t('Airbus', 'A310', true),
  A343: t('Airbus', 'A340-300', true),
  A346: t('Airbus', 'A340-600', true),
  E55P: t('Embraer', 'Phenom 300'),
  C208: t('Cessna', '208 Caravan'),
};

export function aircraftTypeName(code: string | null | undefined): string {
  if (!code) return 'Unknown type';
  const info = AIRCRAFT_TYPES[code];
  return info ? `${info.manufacturer} ${info.name}` : code;
}

/**
 * A model split in two for the trading card's big numbers, one above the photo and one below:
 * "737-800" → 737 / 800, "737 MAX 8" → 737 / MAX 8, "A321neo" → A321 / neo, "Dash 8-400" →
 * Dash 8 / 400. A one-word model gets its maker underneath ("A380" → A380 / Airbus).
 */
export function splitModel(model: string): [string, string] {
  const name = model.trim();
  const dash = name.indexOf('-');
  if (dash >= 2) return [name.slice(0, dash), name.slice(dash + 1)];
  const space = name.indexOf(' ');
  if (space > 0) return [name.slice(0, space), name.slice(space + 1)];
  const suffix = /^([A-Z]*\d+)([a-z]+)$/.exec(name);
  if (suffix?.[1] && suffix[2]) return [suffix[1], suffix[2]];
  const maker = Object.values(AIRCRAFT_TYPES).find((t) => t.name === name)?.manufacturer;
  return [name, maker ?? ''];
}

/**
 * The five plane silhouettes drawn on the radar, the map and cards, so a plane looks like what it
 * is: a 747 has four engines, a CRJ has its engines at the tail, an ATR has propellers.
 */
export type PlaneShape = 'narrowbody' | 'widebody' | 'jumbo' | 'rearEngine' | 'turboprop';

const JUMBO = /^(B74|A38|A34)/;
const TURBOPROP = /^(DH8|AT4|AT7|SB20|SF3|B190|BE20|B350|PC12|C208|C130|A400|E120|JS3|JS4|D328)/;
/** Engines on the rear fuselage and a T-tail: CRJ, ERJ-135/145, 717, MD-80/90, 727, DC-9, Fokker. */
const REAR_ENGINE = /^(CRJ|E135|E145|E35L|B712|B72|MD8|MD9|DC9|F100|F70)/;

export function planeShapeFor(typeCode: string | null | undefined): PlaneShape {
  const t = typeCode?.toUpperCase() ?? '';
  if (JUMBO.test(t)) return 'jumbo';
  if (TURBOPROP.test(t)) return 'turboprop';
  if (REAR_ENGINE.test(t)) return 'rearEngine';
  if (AIRCRAFT_TYPES[t]?.widebody) return 'widebody';
  return 'narrowbody';
}
