import type { RarityTier } from '@tw/shared';
import { TIER_HEX } from '../lib/format.ts';

/** Simplified paint schemes: enough to recognize the airline from the chase camera. */
export interface Livery {
  body: string;
  belly: string;
  tail: string;
  /** Second tail color (stripe/logo area). */
  accent: string;
  engines: string;
}

const L = (body: string, belly: string, tail: string, accent: string, engines = body): Livery => ({ body, belly, tail, accent, engines });

const LIVERIES: Record<string, Livery> = {
  SWA: L('#304CB2', '#E8E9EE', '#304CB2', '#FFBF27', '#304CB2'), // Southwest
  DAL: L('#F4F5F7', '#0B1F65', '#C8102E', '#0B1F65', '#0B1F65'), // Delta
  AAL: L('#C9D0D8', '#C9D0D8', '#36495A', '#E21C34', '#B7BFC8'), // American
  UAL: L('#F4F5F7', '#0A2F7A', '#0A2F7A', '#5A8DEE', '#0A2F7A'), // United
  FDX: L('#F4F5F7', '#E4E6EA', '#4D148C', '#FF6200', '#4D148C'), // FedEx
  UPS: L('#5A3A26', '#4A3020', '#351C15', '#FFB500', '#351C15'), // UPS
  FFT: L('#F4F5F7', '#E4E6EA', '#008751', '#7AC143', '#008751'), // Frontier
  JBU: L('#F4F5F7', '#003876', '#0033A0', '#8DC8E8', '#003876'), // JetBlue
  ASA: L('#F4F5F7', '#E4E6EA', '#01426A', '#64CCC9', '#01426A'), // Alaska
  NKS: L('#FFE600', '#FFE600', '#FFE600', '#111111', '#FFE600'), // Spirit
  SKW: L('#F4F5F7', '#E4E6EA', '#1D3B6E', '#C9D0D8'), // SkyWest
  ENY: L('#C9D0D8', '#C9D0D8', '#36495A', '#E21C34'), // Envoy (American Eagle)
  RPA: L('#F4F5F7', '#E4E6EA', '#1D3B6E', '#C9D0D8'), // Republic
  EDV: L('#F4F5F7', '#0B1F65', '#C8102E', '#0B1F65'), // Endeavor (Delta Connection)
  ACA: L('#F4F5F7', '#2B2B2B', '#D22630', '#2B2B2B'), // Air Canada
  JZA: L('#F4F5F7', '#2B2B2B', '#D22630', '#2B2B2B'), // Air Canada Jazz
  DLH: L('#F4F5F7', '#E4E6EA', '#0A1D3D', '#FFAD00', '#0A1D3D'), // Lufthansa
  BAW: L('#F4F5F7', '#0B2C6B', '#C8102E', '#0B2C6B'), // British Airways
  AFR: L('#F4F5F7', '#E4E6EA', '#F4F5F7', '#002157'), // Air France
  KLM: L('#00A1DE', '#F4F5F7', '#00A1DE', '#F4F5F7'), // KLM
  CLX: L('#F4F5F7', '#E4E6EA', '#00A1E0', '#C8102E', '#C9D0D8'), // Cargolux
  ATN: L('#F4F5F7', '#E4E6EA', '#0B1F65', '#C8102E'), // ATI
  GTI: L('#F4F5F7', '#E4E6EA', '#0B1F65', '#C8102E'), // Atlas
  VXP: L('#F4F5F7', '#E4E6EA', '#002F6C', '#FFB400'), // Avelo
  MXY: L('#F4F5F7', '#0B2A4A', '#0B2A4A', '#41B6E6'), // Breeze
  AAY: L('#F4F5F7', '#E4E6EA', '#FF6B00', '#003D79'), // Allegiant
};

export function liveryFor(airlineIcao: string | null | undefined, tier: RarityTier): Livery {
  return (airlineIcao && LIVERIES[airlineIcao]) || L('#F4F5F7', '#D9DDE3', TIER_HEX[tier], '#FFFFFF', '#C9D0D8');
}

/** Short name painted on the fuselage: "Frontier Airlines" → "Frontier", "Delta Air Lines" → "Delta". */
export function brandFor(airlineName: string | null | undefined, callsign: string): string {
  if (!airlineName) return callsign.replace(/\d+[A-Z]*$/, '');
  const short = airlineName
    .replace(/\b(Air Lines|Airlines|Airways|Air Line|Inc\.?|Corp\.?|Co\.?|Ltd\.?|LLC)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return short.length >= 3 ? short : airlineName;
}
