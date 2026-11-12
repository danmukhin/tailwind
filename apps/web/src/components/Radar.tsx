import { bearingDeg, haversineKm, type NearbyAircraft } from '@tw/shared';
import gsap from 'gsap';
import { useEffect, useRef } from 'react';
import { CORAL, CORAL_DARK, INK, INK_FAINT, PLANE_PATH, SKY_200, TIER_HEX } from '../lib/format.ts';
import { useCaughtToday } from '../lib/catches.ts';
import { useGlide } from '../lib/glide.ts';
import { CAUGHT } from './CaughtMark.tsx';
import { useReducedMotion } from '../lib/motion.ts';

interface RadarProps {
  planes: NearbyAircraft[];
  center: { lat: number; lon: number };
  radiusKm: number;
  selected?: string | null;
  onSelect?: (hex: string) => void;
  /** Your detection zones; settling ones are dashed. */
  zones?: { id: number; lat: number; lon: number; radiusKm: number; active: boolean; label?: string }[];
}

/** Top-down scope around you. North is up; coral circles are your detection zones. */
export function Radar({ planes: live, center, radiusKm, selected, onSelect, zones = [] }: RadarProps) {
  const reduceMotion = useReducedMotion();
  // Planes glide between updates; only the scope re-renders each second, not the whole page.
  const planes = useGlide(live);
  const caught = useCaughtToday();
  const R = 96;
  const scale = (km: number) => (km / radiusKm) * R;
  const place = (lat: number, lon: number) => {
    const km = haversineKm(center.lat, center.lon, lat, lon);
    const a = (bearingDeg(center.lat, center.lon, lat, lon) * Math.PI) / 180;
    return { x: scale(km) * Math.sin(a), y: -scale(km) * Math.cos(a) };
  };
  // Three evenly spaced rings, whatever the range (20/40/60 km close up, wider when zoomed out).
  const rings = [1, 2, 3].map((k) => Math.round((radiusKm / 3) * k));

  // Lock-on: when the target changes, a ring sweeps from the old plane to the new one, then the
  // new selection pops in (CSS, delayed to land as the sweep arrives).
  const sel = planes.find((p) => p.hex === selected);
  const selPos = sel ? place(sel.lat, sel.lon) : null;
  const transitRef = useRef<SVGGElement>(null);
  const last = useRef<{ hex: string; x: number; y: number } | null>(null);
  useEffect(() => {
    const prev = last.current;
    const cur = sel && selPos ? { hex: sel.hex, x: selPos.x, y: selPos.y } : null;
    if (cur && prev && prev.hex !== cur.hex && !reduceMotion && transitRef.current) {
      gsap.killTweensOf(transitRef.current);
      gsap
        .timeline()
        .fromTo(transitRef.current, { x: prev.x, y: prev.y, opacity: 1, scale: 1 }, { x: cur.x, y: cur.y, duration: 0.42, ease: 'power3.inOut' })
        .to(transitRef.current, { opacity: 0, duration: 0.18 });
    }
    last.current = cur;
  });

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
      </defs>

      <circle r={R} fill="#FFFFFF" stroke={SKY_200} strokeWidth="0.8" />
      {rings.map((km) => (
        <g key={km}>
          <circle r={scale(km)} fill="none" stroke={SKY_200} strokeWidth="0.8" />
          <text x={scale(km) * 0.7071 + 1.5} y={-scale(km) * 0.7071 - 1.5} fill={INK_FAINT} fontSize="5" fontFamily="Barlow">
            {km} km
          </text>
        </g>
      ))}
      <line x1={-R} y1="0" x2={R} y2="0" stroke={SKY_200} strokeWidth="0.5" />
      <line x1="0" y1={-R} x2="0" y2={R} stroke={SKY_200} strokeWidth="0.5" />
      <g clipPath="url(#scope-clip)">
        {zones.map((z) => {
          const p = place(z.lat, z.lon);
          return (
            <circle
              key={z.id}
              cx={p.x}
              cy={p.y}
              r={scale(z.radiusKm)}
              fill={CORAL}
              fillOpacity={z.active ? 0.12 : 0.05}
              stroke={CORAL}
              strokeWidth="1.2"
              strokeDasharray={z.active ? undefined : '3 2'}
            />
          );
        })}
      </g>
      {/* Zone numbers, matching the zones list */}
      {zones.map((z) => {
        if (!z.label) return null;
        const p = place(z.lat, z.lon);
        const y = p.y - scale(z.radiusKm) - 2.5;
        if (Math.hypot(p.x, y) > R - 4) return null;
        return (
          <text key={`label-${z.id}`} x={p.x} y={y} textAnchor="middle" fill={CORAL_DARK} fontSize="6" fontWeight="700" fontFamily="Barlow Semi Condensed" className="pointer-events-none">
            Zone {z.label}
          </text>
        );
      })}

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
      <text x="0" y={-R + 9} textAnchor="middle" fill={INK_FAINT} fontSize="6.5" fontWeight="600" fontFamily="Barlow Semi Condensed">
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
            {p.catchable && !caught.has(p.hex) && !reduceMotion && (
              <circle r="5" fill="none" stroke={CORAL} strokeWidth="1.2">
                <animate attributeName="r" values="5;13" dur="1.8s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.8;0" dur="1.8s" repeatCount="indefinite" />
              </circle>
            )}
            {p.hex === selected && (
              <circle
                key={selected}
                data-radar-selected
                r="8.5"
                fill="#FFFFFF"
                stroke={INK}
                strokeWidth="1.2"
                className="motion-safe:animate-lockpop"
                style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
              />
            )}
            <path
              d={PLANE_PATH}
              transform={`rotate(${p.trackDeg ?? 0}) translate(${-size / 2} ${-size / 2}) scale(${size / 24})`}
              fill={p.tier === 'common' ? INK : TIER_HEX[p.tier]}
              fillOpacity={p.onGround || caught.has(p.hex) ? 0.4 : 1}
            />
            {caught.has(p.hex) && (
              <g transform="translate(5 -5)">
                <circle r="3.4" fill={CAUGHT} stroke="#FFFFFF" strokeWidth="0.9" />
                <path d="M-1.6 0 L-0.5 1.1 L1.7 -1.2" fill="none" stroke="#FFFFFF" strokeWidth="0.9" strokeLinecap="round" strokeLinejoin="round" />
              </g>
            )}
          </g>
        );
      })}

      <circle r="2.6" fill={INK} />
      <circle r="5.5" fill="none" stroke={INK} strokeOpacity="0.3" strokeWidth="0.8" />

      {/* The lock-on ring in flight between targets */}
      <g ref={transitRef} opacity="0" className="pointer-events-none" aria-hidden>
        <circle r="9" fill="none" stroke={INK} strokeWidth="1.4" />
        <path d="M-13 -5 V-13 H-5 M5 -13 H13 V-5 M13 5 V13 H5 M-5 13 H-13 V5" fill="none" stroke={CORAL_DARK} strokeWidth="1.4" strokeLinecap="round" />
      </g>

      {/* The target's callsign, drawn last so no blip covers it */}
      {(() => {
        const p = planes.find((q) => q.hex === selected);
        if (!p) return null;
        const km = Math.min(haversineKm(center.lat, center.lon, p.lat, p.lon), radiusKm);
        const a = (bearingDeg(center.lat, center.lon, p.lat, p.lon) * Math.PI) / 180;
        const x = scale(km) * Math.sin(a);
        const y = -scale(km) * Math.cos(a);
        const w = p.callsign.length * 3.6 + 6;
        const right = x + 11 + w <= R + 2;
        const tx = right ? x + 11 : x - 11 - w;
        return (
          <g key={p.hex} className="pointer-events-none motion-safe:animate-lockpop" style={{ transformBox: 'fill-box', transformOrigin: right ? 'left center' : 'right center' }} aria-hidden>
            <line x1={right ? x + 8.5 : x - 8.5} y1={y} x2={right ? tx : tx + w} y2={y} stroke={INK} strokeWidth="0.8" />
            <rect data-radar-tag={right ? 'right' : 'left'} x={tx} y={y - 4.5} width={w} height="9" rx="1.5" fill={INK} />
            <text x={tx + w / 2} y={y + 2} textAnchor="middle" fill="#FFFFFF" fontSize="6" fontWeight="600" fontFamily="Barlow Semi Condensed">
              {p.callsign}
            </text>
          </g>
        );
      })()}
    </svg>
  );
}
