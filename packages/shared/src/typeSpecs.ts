import { AIRCRAFT_TYPES } from './aircraftTypes.ts';

/**
 * What the back of a plane card shows about its type (the blueprint): size, seats, range, speed and
 * engines. Rounded from the manufacturers' published figures (decided 2026-12-09), in the units an
 * American spotter expects: feet, statute miles, mph. Ranges are for the common variant at typical
 * load, so treat them as "about". Cruise is the usual cruising speed, not the maximum.
 */
export interface TypeSpecs {
  /** Feet, nose to tail. */
  lengthFt: number;
  /** Feet, wingtip to wingtip. */
  wingspanFt: number;
  /** Feet, ground to the top of the tail. */
  heightFt: number;
  /** Typical layout, or what it carries instead ("Cargo", "116 troops"). */
  seats: string;
  /** Statute miles. */
  rangeMi: number;
  /** Miles per hour. */
  cruiseMph: number;
  engines: string;
}

const s = (
  lengthFt: number,
  wingspanFt: number,
  heightFt: number,
  seats: string,
  rangeMi: number,
  cruiseMph: number,
  engines: string,
): TypeSpecs => ({ lengthFt, wingspanFt, heightFt, seats, rangeMi, cruiseMph, engines });

export const TYPE_SPECS: Record<string, TypeSpecs> = {
  // Boeing narrowbody
  B712: s(124, 93, 29, '110', 1650, 505, '2 × Rolls-Royce BR715'),
  B733: s(110, 95, 37, '128', 2600, 495, '2 × CFM56-3'),
  B737: s(110, 117, 41, '128', 3460, 520, '2 × CFM56-7B'),
  B738: s(130, 117, 41, '162', 3380, 520, '2 × CFM56-7B'),
  B739: s(138, 117, 41, '178', 3400, 520, '2 × CFM56-7B'),
  B37M: s(116, 118, 40, '140', 4430, 520, '2 × CFM LEAP-1B'),
  B38M: s(130, 118, 40, '170', 4080, 520, '2 × CFM LEAP-1B'),
  B39M: s(138, 118, 40, '180', 4080, 520, '2 × CFM LEAP-1B'),
  B3XM: s(143, 118, 40, '195', 3570, 520, '2 × CFM LEAP-1B'),
  B752: s(155, 125, 45, '200', 4500, 530, '2 × RB211 or PW2000'),
  B753: s(178, 125, 45, '243', 3900, 530, '2 × RB211 or PW2000'),
  // Boeing widebody
  B762: s(159, 156, 52, '216', 7580, 530, '2 × CF6-80 or PW4000'),
  B763: s(180, 156, 52, '269', 6880, 530, '2 × CF6-80 or PW4000'),
  B764: s(201, 170, 56, '245', 6470, 530, '2 × CF6-80 or PW4000'),
  B772: s(209, 200, 61, '313', 8130, 560, '2 × GE90 or Trent 800'),
  B77L: s(209, 213, 61, '317 or cargo', 9840, 560, '2 × GE90-110B'),
  B773: s(242, 200, 61, '368', 6910, 560, '2 × Trent 800 or PW4098'),
  B77W: s(242, 213, 61, '396', 8480, 560, '2 × GE90-115B'),
  B788: s(186, 197, 56, '248', 8400, 560, '2 × GEnx-1B or Trent 1000'),
  B789: s(206, 197, 56, '296', 8700, 560, '2 × GEnx-1B or Trent 1000'),
  B78X: s(224, 197, 56, '336', 7280, 560, '2 × GEnx-1B or Trent 1000'),
  B744: s(231, 211, 64, '416', 8350, 565, '4 × CF6, PW4000 or RB211'),
  B748: s(250, 225, 64, '410', 8890, 570, '4 × GEnx-2B'),
  // Airbus narrowbody
  A318: s(103, 112, 41, '107', 3570, 515, '2 × CFM56-5B or PW6000'),
  A319: s(111, 112, 39, '140', 4300, 515, '2 × CFM56-5B or V2500'),
  A320: s(123, 112, 39, '150', 3800, 515, '2 × CFM56-5B or V2500'),
  A321: s(146, 112, 39, '185', 3700, 515, '2 × CFM56-5B or V2500'),
  A19N: s(111, 118, 39, '140', 4260, 515, '2 × LEAP-1A or PW1100G'),
  A20N: s(123, 118, 39, '165', 4040, 515, '2 × LEAP-1A or PW1100G'),
  A21N: s(146, 118, 39, '195', 4600, 515, '2 × LEAP-1A or PW1100G'),
  BCS1: s(115, 115, 38, '120', 3970, 520, '2 × PW1500G'),
  BCS3: s(127, 115, 38, '140', 4140, 520, '2 × PW1500G'),
  // Airbus widebody
  A306: s(177, 147, 54, '266', 4660, 540, '2 × CF6-80C2 or PW4000'),
  A332: s(193, 198, 58, '247', 8350, 540, '2 × CF6, PW4000 or Trent 700'),
  A333: s(209, 198, 55, '277', 7300, 540, '2 × CF6, PW4000 or Trent 700'),
  A339: s(209, 211, 55, '287', 8270, 540, '2 × Trent 7000'),
  A359: s(219, 212, 56, '315', 9320, 560, '2 × Trent XWB-84'),
  A35K: s(242, 212, 56, '369', 10000, 560, '2 × Trent XWB-97'),
  A388: s(239, 262, 79, '525', 9200, 560, '4 × Trent 900 or GP7200'),
  // Regional
  CRJ2: s(88, 70, 21, '50', 1900, 490, '2 × GE CF34-3B1'),
  CRJ7: s(106, 76, 25, '70', 1600, 515, '2 × GE CF34-8C'),
  CRJ9: s(119, 81, 24, '76', 1780, 515, '2 × GE CF34-8C'),
  E135: s(86, 66, 22, '37', 1990, 515, '2 × Rolls-Royce AE 3007'),
  E145: s(98, 66, 22, '50', 1860, 515, '2 × Rolls-Royce AE 3007'),
  E170: s(98, 85, 32, '70', 2470, 515, '2 × GE CF34-8E'),
  E75L: s(104, 94, 32, '76', 2530, 515, '2 × GE CF34-8E'),
  E75S: s(104, 85, 32, '76', 2530, 515, '2 × GE CF34-8E'),
  E190: s(119, 94, 34, '100', 2820, 515, '2 × GE CF34-10E'),
  E195: s(127, 94, 34, '120', 2650, 515, '2 × GE CF34-10E'),
  E290: s(119, 110, 36, '104', 3280, 515, '2 × PW1900G'),
  E295: s(136, 116, 36, '132', 2990, 515, '2 × PW1900G'),
  DH8D: s(108, 93, 27, '78', 1270, 415, '2 × PW150A turboprops'),
  AT76: s(89, 89, 25, '70', 950, 315, '2 × PW127M turboprops'),
  SB20: s(90, 81, 25, '50', 1780, 410, '2 × Rolls-Royce AE 2100'),
  // Cargo / other
  MD11: s(202, 170, 58, '293 or cargo', 7740, 545, '3 × CF6-80C2 or PW4460'),
  DC10: s(182, 165, 58, '270 or cargo', 6200, 540, '3 × GE CF6-50'),
  MD83: s(148, 108, 30, '155', 2880, 505, '2 × P&W JT8D-219'),
  B190: s(58, 58, 15, '19', 700, 320, '2 × PT6A-67D turboprops'),
  FA20: s(56, 54, 17, '10 or cargo', 2080, 535, '2 × GE CF700'),
  B350: s(47, 58, 14, '11', 2070, 360, '2 × PT6A-60A turboprops'),
  PC12: s(47, 53, 14, '9', 2070, 330, '1 × PT6A-67P turboprop'),
  A400: s(148, 139, 48, '116 troops', 3980, 485, '4 × TP400-D6 turboprops'),
  C17: s(174, 170, 55, '102 paratroopers', 2780, 520, '4 × P&W F117'),
  C130: s(98, 133, 39, '92 troops', 2050, 400, '4 × T56 or AE 2100 turboprops'),
  B703: s(153, 146, 42, '189', 5750, 600, '4 × P&W JT3D'),
  B722: s(153, 108, 34, '155', 2700, 570, '3 × P&W JT8D'),
  B734: s(120, 95, 37, '146', 2370, 495, '2 × CFM56-3'),
  B735: s(102, 95, 37, '110', 2730, 495, '2 × CFM56-3'),
  A310: s(153, 144, 52, '220', 5960, 530, '2 × CF6-80C2 or PW4000'),
  A343: s(209, 198, 55, '277', 8510, 540, '4 × CFM56-5C'),
  A346: s(247, 208, 57, '380', 9070, 550, '4 × Rolls-Royce Trent 500'),
  E55P: s(52, 53, 17, '9', 2310, 520, '2 × PW535E'),
  C208: s(38, 52, 15, '12', 1100, 215, '1 × PT6A-114A turboprop'),
};

/** The card set: one card per type, numbered in the types table's order ("No. 012/73"). */
export const CARD_TYPES = Object.keys(AIRCRAFT_TYPES);
export const CARD_SET_SIZE = CARD_TYPES.length;

/** A type's card number in the set, or null for types the app doesn't list. */
export function cardNumber(typeCode: string | null | undefined): number | null {
  const i = typeCode ? CARD_TYPES.indexOf(typeCode) : -1;
  return i < 0 ? null : i + 1;
}
