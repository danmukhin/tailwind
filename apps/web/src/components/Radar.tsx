import { bearingDeg, CATCH_RADIUS_KM, haversineKm, type NearbyAircraft } from '@tw/shared';
import { AERO, INK, MAGENTA, PLANE_PATH, TIER_HEX } from '../lib/format.ts';

interface RadarProps {
  planes: NearbyAircraft[];
  center: { lat: number; lon: number };
  radiusKm: number;
  selected?: string | null;
  onSelect?: (hex: string) => void;
}

/**
 * Top-down scope drawn like a sectional chart: graticule, blue range rings,
 * and the catch zone as a magenta ring (how charts mark airspace around an airport).
 */
export function Radar({ planes, center, radiusKm, selected, onSelect }: RadarProps) {
  const R = 96;
  const scale = (km: number) => (km / radiusKm) * R;
  const catchR = scale(CATCH_RADIUS_KM);
  const rings = [20, 40, 60].filter((km) => km <= radiusKm);

  return (
    <svg viewBox="-100 -100 200 200" className="size-full" role="img" aria-label={`${planes.length} airliners within ${radiusKm} km`}>
      <defs>
        <clipPath id="scope-clip">
          <circle r={R} />
        </clipPath>
      </defs>

      {/* Graticule */}
      <g clipPath="url(#scope-clip)" stroke={AERO} strokeOpacity="0.14" strokeWidth="0.4">
        {Array.from({ length: 11 }, (_, i) => -100 + i * 20).map((v) => (
          <g key={v}>
            <line x1={v} y1={-100} x2={v} y2={100} />
            <line x1={-100} y1={v} x2={100} y2={v} />
          </g>
        ))}
      </g>

      {rings.map((km) => (
        <g key={km}>
          <circle r={scale(km)} fill="none" stroke={AERO} strokeWidth={km === radiusKm ? 1.2 : 0.6} />
          <text x={scale(km) * 0.7071 + 1.5} y={-scale(km) * 0.7071 - 1.5} fill={AERO} fontSize="5.5" fontFamily="IBM Plex Mono">
            {km}
          </text>
        </g>
      ))}
      <circle r={catchR} fill={MAGENTA} fillOpacity="0.08" stroke={MAGENTA} strokeWidth="1.6" />

      {/* Compass ticks */}
      {Array.from({ length: 36 }, (_, i) => i * 10).map((deg) => {
        const a = (deg * Math.PI) / 180;
        const inner = deg % 90 === 0 ? R - 5 : R - 2.5;
        return (
          <line
            key={deg}
            x1={inner * Math.sin(a)}
            y1={-inner * Math.cos(a)}
            x2={R * Math.sin(a)}
            y2={-R * Math.cos(a)}
            stroke={AERO}
            strokeWidth="0.6"
          />
        );
      })}
      <text x="0" y={-R + 11} textAnchor="middle" fill={AERO} fontSize="7" fontWeight="700">
        N
      </text>

      {planes.map((p) => {
        // Recomputed from the glided position so planes move between updates.
        const km = Math.min(haversineKm(center.lat, center.lon, p.lat, p.lon), radiusKm);
        const a = (bearingDeg(center.lat, center.lon, p.lat, p.lon) * Math.PI) / 180;
        const x = scale(km) * Math.sin(a);
        const y = -scale(km) * Math.cos(a);
        const size = p.tier === 'common' ? 7 : 9;
        const isSelected = p.hex === selected;
        return (
          <g key={p.hex} transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`} className="cursor-pointer" onClick={() => onSelect?.(p.hex)}>
            <title>{`${p.callsign}, ${p.airlineName ?? p.airlineIcao} ${p.typeName}`}</title>
            {isSelected && <rect x="-7.5" y="-7.5" width="15" height="15" fill="none" stroke={MAGENTA} strokeWidth="1.2" />}
            <path
              d={PLANE_PATH}
              transform={`rotate(${p.trackDeg ?? 0}) translate(${-size / 2} ${-size / 2}) scale(${size / 24})`}
              fill={p.tier === 'common' ? INK : TIER_HEX[p.tier]}
            />
          </g>
        );
      })}

      <circle r="2.6" fill={INK} />
      <circle r="5" fill="none" stroke={INK} strokeWidth="0.8" />
    </svg>
  );
}
