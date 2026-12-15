import { bearingDeg, haversineKm, projectPosition, type NearbyAircraft } from '@tw/shared';
import gsap from 'gsap';
import { useEffect, useId, useRef } from 'react';
import { planePath, TIER_HEX, TIER_INK } from '../lib/format.ts';
import { SCOPE_PALETTES, useRadarSkin } from '../lib/radarSkin.ts';
import { useCaughtToday } from '../lib/catches.ts';
import { useGlide } from '../lib/glide.ts';
import { CAUGHT } from './CaughtMark.tsx';
import { FRAME } from './PlaneCard.tsx';
import { useReducedMotion } from '../lib/motion.ts';

interface RadarProps {
  planes: NearbyAircraft[];
  center: { lat: number; lon: number };
  radiusKm: number;
  selected?: string | null;
  onSelect?: (hex: string) => void;
  /** The plane the countdown is waiting for: its path into your zone is drawn, dashed. */
  watch?: { hex: string; arriveAt: number } | null;
  /** A plane being pointed at here or in the hand of cards: it gets a ring in its card's colour. */
  hovered?: string | null;
  onHover?: (hex: string | null) => void;
  /** Your detection zones; settling ones are dashed. */
  zones?: { id: number; lat: number; lon: number; radiusKm: number; active: boolean; label?: string }[];
  /** A thumbnail scope (the phone page's corner radar): no labels, bigger planes, not tappable. */
  compact?: boolean;
}

/** Top-down scope around you. North is up; jade circles are your detection zones. */
export function Radar({ planes: live, center, radiusKm, selected, onSelect, hovered, onHover, zones = [], watch, compact = false }: RadarProps) {
  // Unique ids: a page can show two scopes (the phone's corner radar and the full-screen one).
  const uid = useId().replace(/:/g, '');
  const sweepId = `sweep-${uid}`;
  const clipId = `clip-${uid}`;
  const reduceMotion = useReducedMotion();
  // Your radar skin (unlocked by level, picked in Settings).
  const pal = SCOPE_PALETTES[useRadarSkin()];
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
  // Planes keep the same size relative to the zones: full size close up (60 km), smaller as the
  // scope zooms out to show far zones, with a floor so they stay visible and tappable.
  const k = Math.min(1, Math.max(0.42, 60 / radiusKm)) * (compact ? 2.4 : 1);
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
    <svg viewBox="-100 -100 200 200" className={`size-full ${compact ? 'pointer-events-none' : ''}`} role="img" aria-label={`${planes.filter((p) => haversineKm(center.lat, center.lon, p.lat, p.lon) <= radiusKm).length} airliners within ${radiusKm} km`}>
      <defs>
        <linearGradient id={sweepId} x1="1" y1="0" x2="0" y2="0.4">
          <stop offset="0%" stopColor={pal.accent} stopOpacity="0.42" />
          <stop offset="100%" stopColor={pal.accent} stopOpacity="0" />
        </linearGradient>
        <clipPath id={clipId}>
          <circle r={R} />
        </clipPath>
      </defs>

      <circle r={R} fill={pal.bg} stroke={pal.line} strokeWidth={compact ? 3 : 0.8} />
      {rings.map((km) => (
        <g key={km}>
          <circle r={scale(km)} fill="none" stroke={pal.line} strokeWidth={compact ? 2 : 0.8} />
          {!compact && <text x={scale(km) * 0.7071 + 1.5} y={-scale(km) * 0.7071 - 1.5} fill={pal.text} fontSize="5" fontFamily="Barlow Semi Condensed">
            {km} km
          </text>}
        </g>
      ))}
      <line x1={-R} y1="0" x2={R} y2="0" stroke={pal.line} strokeWidth="0.5" />
      <line x1="0" y1={-R} x2="0" y2={R} stroke={pal.line} strokeWidth="0.5" />
      <g clipPath={`url(#${clipId})`}>
        {zones.map((z) => {
          const p = place(z.lat, z.lon);
          return (
            <circle
              key={z.id}
              cx={p.x}
              cy={p.y}
              r={scale(z.radiusKm)}
              fill={pal.accent}
              fillOpacity={z.active ? 0.12 : 0.05}
              stroke={pal.accent}
              strokeWidth={compact ? 3.5 : 1.2}
              strokeDasharray={z.active ? undefined : '3 2'}
            />
          );
        })}
      </g>
      {/* Zone numbers, matching the zones list */}
      {zones.map((z) => {
        if (!z.label || compact) return null;
        const p = place(z.lat, z.lon);
        const y = p.y - scale(z.radiusKm) - 2.5;
        if (Math.hypot(p.x, y) > R - 4) return null;
        return (
          <text key={`label-${z.id}`} x={p.x} y={y} textAnchor="middle" fill={pal.ink} fontSize="6" fontWeight="700" fontFamily="Barlow Semi Condensed" className="pointer-events-none">
            Zone {z.label}
          </text>
        );
      })}

      {/* Rotating sweep around the center (0,0). SVG-native rotation, so the pivot is exact;
          clipped to the scope; not rendered at all under prefers-reduced-motion. */}
      {!reduceMotion && (
      <g className="pointer-events-none" clipPath={`url(#${clipId})`} aria-hidden>
        <g>
        <animateTransform attributeName="transform" type="rotate" from="0 0 0" to="360 0 0" dur="5s" repeatCount="indefinite" />
        <path d={`M0 0 L0 ${-R} A${R} ${R} 0 0 0 ${(-R * Math.sin(Math.PI / 4)).toFixed(2)} ${(-R * Math.cos(Math.PI / 4)).toFixed(2)} Z`} fill={`url(#${sweepId})`} />
        <line x1="0" y1="0" x2="0" y2={-R} stroke={pal.accent} strokeOpacity="0.55" strokeWidth="0.8" />
        </g>
      </g>
      )}
      {!compact && <text x="0" y={-R + 9} textAnchor="middle" fill={pal.text} fontSize="6.5" fontWeight="600" fontFamily="Barlow Semi Condensed">
        N
      </text>}

      {/* The countdown's plane: where it's headed, a dashed line to where it enters your zone */}
      {(() => {
        const w = watch ? planes.find((p) => p.hex === watch.hex) : null;
        if (!watch || !w || w.trackDeg == null || !w.groundSpeedKt) return null;
        const secs = Math.max(0, (watch.arriveAt - Date.now()) / 1000);
        const at = projectPosition(w.lat, w.lon, w.trackDeg, w.groundSpeedKt, secs);
        const from = place(w.lat, w.lon);
        const to = place(at.lat, at.lon);
        return (
          <g className="pointer-events-none" clipPath={`url(#${clipId})`} aria-hidden>
            <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={TIER_INK[w.tier]} strokeWidth="1" strokeDasharray="2.5 2" strokeLinecap="round" />
            <circle cx={to.x} cy={to.y} r="2.2" fill={pal.bg} stroke={TIER_INK[w.tier]} strokeWidth="1" />
          </g>
        );
      })()}

      {planes.map((p) => {
        // Recomputed from the glided position so planes move between updates.
        const km = haversineKm(center.lat, center.lon, p.lat, p.lon);
        // Zoomed in: planes past the edge aren't drawn (the page still has them, for your zones).
        if (km > radiusKm) return null;
        const a = (bearingDeg(center.lat, center.lon, p.lat, p.lon) * Math.PI) / 180;
        const x = scale(km) * Math.sin(a);
        const y = -scale(km) * Math.cos(a);
        const size = p.tier === 'common' ? 7.5 : 9.5;
        return (
          <g
            key={p.hex}
            transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`}
            className="cursor-pointer"
            onClick={() => onSelect?.(p.hex)}
            onPointerEnter={(e) => e.pointerType === 'mouse' && onHover?.(p.hex)}
            onPointerLeave={(e) => e.pointerType === 'mouse' && onHover?.(null)}
          >
            <title>{`${p.callsign}, ${p.airlineName ?? p.airlineIcao} ${p.typeName}`}</title>
            {/* A tap target that doesn't shrink with the planes */}
            <circle r="6" fill="transparent" />
            <g transform={`scale(${k})`}>
            {p.catchable && !caught.has(p.hex) && !reduceMotion && (
              <circle r="5" fill="none" stroke={pal.accent} strokeWidth="1.2">
                <animate attributeName="r" values="5;13" dur="1.8s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.8;0" dur="1.8s" repeatCount="indefinite" />
              </circle>
            )}
            {/* Selected: a white disc ringed in its card's frame colour (so the plane and its card
                match at a glance), with a thin ink ring outside so light frames still show.
                Pointed at, here or in the hand: the same ring without the disc. */}
            {(p.hex === selected || p.hex === hovered) && (
              <g
                key={p.hex === selected ? `sel-${selected}` : 'hover'}
                data-radar-selected={p.hex === selected ? '' : undefined}
                className={p.hex === selected ? 'motion-safe:animate-lockpop' : undefined}
                style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
              >
                <circle r="8.5" fill={p.hex === selected ? '#FFFFFF' : 'none'} stroke={FRAME[p.tier]} strokeWidth="2.4" />
                <circle r="10.2" fill="none" stroke={pal.ink} strokeWidth="0.6" />
              </g>
            )}
            <path
              d={planePath(p.typeCode)}
              transform={`rotate(${p.trackDeg ?? 0}) translate(${-size / 2} ${-size / 2}) scale(${size / 24})`}
              fill={p.tier === 'common' ? pal.ink : TIER_HEX[p.tier]}
              fillOpacity={p.onGround || caught.has(p.hex) ? 0.4 : 1}
            />
            {caught.has(p.hex) && (
              <g transform="translate(5 -5)">
                <circle r="3.4" fill={CAUGHT} stroke="#FFFFFF" strokeWidth="0.9" />
                <path d="M-1.6 0 L-0.5 1.1 L1.7 -1.2" fill="none" stroke="#FFFFFF" strokeWidth="0.9" strokeLinecap="round" strokeLinejoin="round" />
              </g>
            )}
            </g>
          </g>
        );
      })}

      <circle r="2.6" fill={pal.ink} />
      <circle r="5.5" fill="none" stroke={pal.ink} strokeOpacity="0.3" strokeWidth="0.8" />

      {/* The lock-on ring in flight between targets */}
      <g ref={transitRef} opacity="0" className="pointer-events-none" aria-hidden>
        <g transform={`scale(${k})`}>
          <circle r="9" fill="none" stroke={pal.ink} strokeWidth="1.4" />
          <path d="M-13 -5 V-13 H-5 M5 -13 H13 V-5 M13 5 V13 H5 M-5 13 H-13 V5" fill="none" stroke={pal.ink} strokeWidth="1.4" strokeLinecap="round" />
        </g>
      </g>

    </svg>
  );
}
