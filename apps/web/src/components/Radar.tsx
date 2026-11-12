import { bearingDeg, CATCH_RADIUS_KM, haversineKm, type NearbyAircraft } from '@tw/shared';
import { CORAL, INK, INK_FAINT, PLANE_PATH, SKY_100, SKY_200, TIER_HEX } from '../lib/format.ts';
import { useReducedMotion } from '../lib/motion.ts';

interface RadarProps {
  planes: NearbyAircraft[];
  center: { lat: number; lon: number };
  radiusKm: number;
  selected?: string | null;
  onSelect?: (hex: string) => void;
}

/** Top-down scope around you. North is up; the coral ring is the catch zone. */
export function Radar({ planes, center, radiusKm, selected, onSelect }: RadarProps) {
  const reduceMotion = useReducedMotion();
  const R = 96;
  const scale = (km: number) => (km / radiusKm) * R;
  const catchR = scale(CATCH_RADIUS_KM);
  const rings = [20, 40, 60].filter((km) => km <= radiusKm);

  return (
    <svg viewBox="-100 -100 200 200" className="size-full" role="img" aria-label={`${planes.length} airliners within ${radiusKm} km`}>
      <defs>
        <linearGradient id="sweep-fill" x1="1" y1="0" x2="0" y2="0.4">
          <stop offset="0%" stopColor={CORAL} stopOpacity="0.42" />
          <stop offset="100%" stopColor={CORAL} stopOpacity="0" />
        </linearGradient>
        <clipPath id="scope-clip">
          <circle r={R} />
        </clipPath>
        <radialGradient id="scope-bg">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor={SKY_100} />
        </radialGradient>
      </defs>

      <circle r={R} fill="url(#scope-bg)" />
      {rings.map((km) => (
        <g key={km}>
          <circle r={scale(km)} fill="none" stroke={SKY_200} strokeWidth="0.8" />
          <text x={scale(km) * 0.7071 + 1.5} y={-scale(km) * 0.7071 - 1.5} fill={INK_FAINT} fontSize="5" fontFamily="Work Sans">
            {km} km
          </text>
        </g>
      ))}
      <line x1={-R} y1="0" x2={R} y2="0" stroke={SKY_200} strokeWidth="0.5" />
      <line x1="0" y1={-R} x2="0" y2={R} stroke={SKY_200} strokeWidth="0.5" />
      <circle r={catchR} fill={CORAL} fillOpacity="0.12" stroke={CORAL} strokeWidth="1.2" />

      {/* Rotating sweep around the center (0,0). SVG-native rotation, so the pivot is exact;
          clipped to the scope; not rendered at all under prefers-reduced-motion. */}
      {!reduceMotion && (
      <g className="pointer-events-none" clipPath="url(#scope-clip)" aria-hidden>
        <g>
        <animateTransform attributeName="transform" type="rotate" from="0 0 0" to="360 0 0" dur="5s" repeatCount="indefinite" />
        <path d={`M0 0 L0 ${-R} A${R} ${R} 0 0 0 ${(-R * Math.sin(Math.PI / 4)).toFixed(2)} ${(-R * Math.cos(Math.PI / 4)).toFixed(2)} Z`} fill="url(#sweep-fill)" />
        <line x1="0" y1="0" x2="0" y2={-R} stroke={CORAL} strokeOpacity="0.55" strokeWidth="0.8" />
        </g>
      </g>
      )}
      <text x="0" y={-R + 9} textAnchor="middle" fill={INK_FAINT} fontSize="6.5" fontWeight="600" fontFamily="Outfit">
        N
      </text>

      {planes.map((p) => {
        // Recomputed from the glided position so planes move between updates.
        const km = Math.min(haversineKm(center.lat, center.lon, p.lat, p.lon), radiusKm);
        const a = (bearingDeg(center.lat, center.lon, p.lat, p.lon) * Math.PI) / 180;
        const x = scale(km) * Math.sin(a);
        const y = -scale(km) * Math.cos(a);
        const size = p.tier === 'common' ? 7.5 : 9.5;
        return (
          <g key={p.hex} transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`} className="cursor-pointer" onClick={() => onSelect?.(p.hex)}>
            <title>{`${p.callsign}, ${p.airlineName ?? p.airlineIcao} ${p.typeName}`}</title>
            {p.catchable && !reduceMotion && (
              <circle r="5" fill="none" stroke={CORAL} strokeWidth="1.2">
                <animate attributeName="r" values="5;13" dur="1.8s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.8;0" dur="1.8s" repeatCount="indefinite" />
              </circle>
            )}
            {p.hex === selected && <circle r="8.5" fill="#FFFFFF" stroke={INK} strokeWidth="1.2" />}
            <path
              d={PLANE_PATH}
              transform={`rotate(${p.trackDeg ?? 0}) translate(${-size / 2} ${-size / 2}) scale(${size / 24})`}
              fill={p.tier === 'common' ? INK : TIER_HEX[p.tier]}
              fillOpacity={p.onGround ? 0.35 : 1}
            />
          </g>
        );
      })}

      <circle r="2.6" fill={INK} />
      <circle r="5.5" fill="none" stroke={INK} strokeOpacity="0.3" strokeWidth="0.8" />
    </svg>
  );
}
