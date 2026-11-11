/**
 * Airline callsigns look like "UAL2472", "SWA1423", "DAL89", "FDX1234A":
 * a 3-letter ICAO airline code followed by a flight number (and optional suffix letters).
 * Private/GA aircraft usually broadcast their registration instead (e.g. "N2396Q").
 */
const AIRLINE_CALLSIGN = /^([A-Z]{3})(\d{1,4}[A-Z]{0,2})$/;

/**
 * Business-jet / fractional operators that use airline-style callsigns but aren't airliners.
 * Extend this as you notice more in the data.
 */
const NON_AIRLINE_OPERATORS = new Set([
  'EJA', // NetJets
  'LXJ', // Flexjet
  'VJT', // VistaJet
  'XOJ', // XOJET
  'EJM', // Executive Jet Management
]);

/** Returns the 3-letter ICAO airline code, or null if this isn't an airline callsign. */
export function parseAirlineCallsign(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const code = AIRLINE_CALLSIGN.exec(raw.trim().toUpperCase())?.[1];
  if (!code || NON_AIRLINE_OPERATORS.has(code)) return null;
  return code;
}

/**
 * ADS-B emitter categories: A1 light, A2 small (<34t), A3 large, A4 B757-class,
 * A5 heavy, A6 high-performance, A7 rotorcraft. Airliners are A2–A5.
 */
const AIRLINER_CATEGORIES = new Set(['A2', 'A3', 'A4', 'A5']);

export function isAirlinerCategory(category: string | null | undefined): boolean {
  // Some transponders don't report a category; don't exclude them for that alone.
  return !category || AIRLINER_CATEGORIES.has(category);
}
