import { bearingDeg, CATCH_RADIUS_KM, haversineKm, type NearbyAircraft } from '@tw/shared';
import { INK, PLANE_PATH, TIER_HEX, WINDSOCK } from '../lib/format.ts';

interface RadarProps {
  planes: NearbyAircraft[];
  center: { lat: number; lon: number };
  radiusKm: number;
  onSelect?: (hex: string) => void;
}

/** Top-down view around you: north is up, the orange circle is the catch zone. */
export function Radar({ planes, center, radiusKm, onSelect }: RadarProps) {
  const R = 92;
  const scale = (km: number) => (km / radiusKm) * R;
  const catchR = scale(CATCH_RADIUS_KM);

  return (
    <svg viewBox="-100 -100 200 200" className="size-full" role="img" aria-label={`Map of ${planes.length} airliners around you`}>
      <circle r={R} fill="#FFFFFF" />
      <circle r={R * 0.5} fill="none" stroke="#D9E2EC" strokeWidth="0.6" />
      <circle r={R} fill="none" stroke="#D9E2EC" strokeWidth="0.8" />
      <circle r={catchR} fill={WINDSOCK} fillOpacity="0.1" stroke={WINDSOCK} strokeWidth="0.9" />
      <text x="0" y={-R + 8} textAnchor="middle" fill="#627D98" fontSize="7" fontWeight="700">
        N
      </text>
      <text x={R * 0.5 + 2} y="-2.5" fill="#829AB1" fontSize="6">
        {Math.round(radiusKm / 2)} km
      </text>

      {planes.map((p) => {
        // Recompute from the glided position so blips move between updates.
        const km = Math.min(haversineKm(center.lat, center.lon, p.lat, p.lon), radiusKm);
        const a = (bearingDeg(center.lat, center.lon, p.lat, p.lon) * Math.PI) / 180;
        const x = scale(km) * Math.sin(a);
        const y = -scale(km) * Math.cos(a);
        const size = p.tier === 'common' ? 7 : 9;
        return (
          <g
            key={p.hex}
            transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${p.trackDeg ?? 0})`}
            className="cursor-pointer"
            onClick={() => onSelect?.(p.hex)}
          >
            <title>{`${p.airlineName ?? p.airlineIcao} ${p.typeName}, ${Math.round(km)} km`}</title>
            <path
              d={PLANE_PATH}
              transform={`translate(${-size / 2} ${-size / 2}) scale(${size / 24})`}
              fill={p.tier === 'common' ? INK : TIER_HEX[p.tier]}
              fillOpacity={p.tier === 'common' ? 0.55 : 1}
            />
          </g>
        );
      })}

      <circle r="3" fill={INK} />
      <circle r="6" fill="none" stroke={INK} strokeOpacity="0.25" strokeWidth="1" />
    </svg>
  );
}
