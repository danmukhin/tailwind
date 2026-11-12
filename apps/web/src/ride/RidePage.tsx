import { useGSAP } from '@gsap/react';
import { useQuery } from '@tanstack/react-query';
import { AIRCRAFT_TYPES, haversineKm, type AircraftDetail } from '@tw/shared';
import gsap from 'gsap';
import { AppWindow, MapPin, Moon, Orbit, Plane, Sun, Volume2, VolumeX, X, type LucideIcon } from 'lucide-react';
import maplibregl, { type Map as MlMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { RarityMark } from '../components/RarityMark.tsx';
import { fmtKm } from '../lib/format.ts';
import { useReducedMotion } from '../lib/motion.ts';
import { useSpot } from '../lib/spot.tsx';
import { FOV, placeCamera, type CamControls, type CamMode } from './camera.ts';
import { EngineAudio } from './engineAudio.ts';
import { FlightTracker, type FlightPose } from './flight.ts';
import { AltitudeTape, glass, HeadingRibbon, RouteBar, SpeedTape } from './Hud.tsx';
import { brandFor, liveryFor } from './liveries.ts';
import { PlaneLayer } from './planeLayer.ts';
import { sizeForType, type PlaneSize } from './planeModel.ts';
import { daylightAt, lightingAt, RIDE_STYLE, type Lighting } from './scene.ts';
import { useNarrator } from './useNarrator.ts';

gsap.registerPlugin(useGSAP);

const MODES: { id: CamMode; label: string; icon: LucideIcon; key: string }[] = [
  { id: 'chase', label: 'Chase', icon: Plane, key: '1' },
  { id: 'window', label: 'Window seat', icon: AppWindow, key: '2' },
  { id: 'orbit', label: 'Orbit', icon: Orbit, key: '3' },
  { id: 'ground', label: 'From the ground', icon: MapPin, key: '4' },
];

/** Default chase distance, meters (about 3.5 plane lengths for a 737/A320). */
const CHASE_DIST = 90;

interface Telemetry {
  pose: FlightPose;
  distanceKm: number;
  modelScale: number;
  route: { from: string; to: string; progress: number; kmLeft: number; eta: string } | null;
}

/** Ride Along: a full-screen, live 3D flight following one real plane. */
export function RidePage() {
  const { hex = '' } = useParams();
  const navigate = useNavigate();
  const { spot } = useSpot();
  const reduceMotion = useReducedMotion();

  const detail = useQuery({
    queryKey: ['ride', hex],
    queryFn: async () => {
      const res = await fetch(`/api/aircraft/${hex}`);
      if (!res.ok) throw new Error(`aircraft ${res.status}`);
      return (await res.json()) as AircraftDetail;
    },
    refetchInterval: 5000,
  });
  const d = detail.data;

  const rootRef = useRef<HTMLDivElement>(null);
  const mapEl = useRef<HTMLDivElement>(null);
  const fadeRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const layerRef = useRef<PlaneLayer | null>(null);
  const tracker = useRef(new FlightTracker());
  const audio = useRef(new EngineAudio());
  const cam = useRef<CamControls>({ dist: 9000, yaw: 150, tilt: 22 });
  const detailRef = useRef<AircraftDetail | undefined>(undefined);
  const sizeRef = useRef<PlaneSize>({ length: 39, span: 35, quad: false });
  detailRef.current = d;
  // The ride map has no terrain, so its ground is at sea level everywhere.
  // "From the ground" needs a real viewer location, so it's only offered once you have a home.
  const spotRef = useRef({ lat: spot?.lat ?? 0, lon: spot?.lon ?? 0, groundM: 0 });
  const modes = spot ? MODES : MODES.filter((m) => m.id !== 'ground');
  const reticleRef = useRef<HTMLDivElement>(null);

  const [ready, setReady] = useState(false);
  const [phase, setPhase] = useState<'boarding' | 'flying' | 'lost'>('boarding');
  const [mode, setModeState] = useState<CamMode>('chase');
  const modeRef = useRef<CamMode>('chase');
  const [muted, setMuted] = useState(false);
  const [hud, setHud] = useState<Telemetry | null>(null);
  const [light, setLight] = useState<Lighting | null>(null);
  const [hint, setHint] = useState(true);
  // "Daylight" shows the flight as if it were mid-afternoon (handy at night).
  const [daylight, setDaylight] = useState(false);
  const daylightRef = useRef(false);
  daylightRef.current = daylight;
  const lightFor = (lat: number, lon: number) => (daylightRef.current ? daylightAt : lightingAt)(lat, lon);

  // ── Feed live positions into the smoother ──
  useEffect(() => {
    const live = d?.live;
    if (!live) return;
    tracker.current.update({
      lat: live.lat,
      lon: live.lon,
      altFt: live.altitudeFt,
      track: live.trackDeg ?? 0,
      gsKt: live.groundSpeedKt ?? 0,
      vrFpm: live.verticalRateFpm ?? 0,
      onGround: live.onGround,
      seenAt: live.seenAt,
    });
  }, [d?.live?.seenAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lost the plane (left coverage, landed and stopped transmitting).
  useEffect(() => {
    if (d && !d.live && tracker.current.hasData) setPhase('lost');
  }, [d]);

  // ── Build the map and the 3D plane once we know which plane it is ──
  useEffect(() => {
    if (!d?.live || mapRef.current || !mapEl.current) return;
    const live = d.live;
    const map = new maplibregl.Map({
      container: mapEl.current,
      style: RIDE_STYLE,
      center: [live.lon, live.lat],
      zoom: 11,
      pitch: 70,
      interactive: false,
      maxZoom: 24,
      maxPitch: 150,
      // The camera looks at a plane 10 km up; by default MapLibre pins the look-at point to the terrain.
      centerClampedToGround: false,
      fadeDuration: 0,
      // A tilted 3D view touches many tiles out to the horizon; a small cache thrashes.
      maxTileCacheSize: 1200,
      attributionControl: { compact: true },
      canvasContextAttributes: { antialias: true },
    });
    mapRef.current = map;
    // Dev-only handle for automated UI checks; stripped from production builds.
    if (import.meta.env.DEV) Object.assign(window, { __rideMap: map, __rideCam: cam.current });

    // Start as soon as the style is ready; waiting for every tile ('load') can take ages in 3D.
    map.once('style.load', () => {
      const l = lightFor(live.lat, live.lon);
      applyLighting(map, l);
      setLight(l);
      const widebody = Boolean(live.typeCode && AIRCRAFT_TYPES[live.typeCode]?.widebody);
      sizeRef.current = sizeForType(live.typeCode, widebody);
      const layer = new PlaneLayer(sizeRef.current, liveryFor(d.airlineIcao, live.tier), brandFor(d.airlineName, live.callsign));
      layer.setLighting(l);
      map.addLayer(layer);
      layerRef.current = layer;
      setReady(true);
    });

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, [d?.live != null]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Render loop: smooth pose → camera → HUD (rAF only; paused when hidden) ──
  useEffect(() => {
    if (!ready) return;
    const start = performance.now();
    let raf = 0;
    let lastHud = 0;
    let lastAudio = 0;
    let lens: CamMode | null = null;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const map = mapRef.current;
      const layer = layerRef.current;
      const pose = tracker.current.pose();
      if (!map || !layer || !pose) return;
      if (pose.staleS > 75) setPhase('lost');
      if (lens !== modeRef.current) {
        lens = modeRef.current;
        map.setVerticalFieldOfView(FOV[lens]);
      }
      layer.pose = pose;
      const res = placeCamera(map, modeRef.current, pose, cam.current, spotRef.current, (performance.now() - start) / 1000, sizeRef.current);
      layer.visible = res.showModel;
      layer.scale = res.modelScale;
      layer.cameraAltM = res.cameraAltM;
      map.jumpTo(res.options);

      // Spotter's reticle follows the plane on screen (from the previous rendered frame).
      const ret = reticleRef.current;
      if (ret) {
        const p = layer.screen;
        ret.style.opacity = p.onScreen ? '1' : '0';
        ret.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
      }

      const now = performance.now();
      if (now - lastHud > 120) {
        lastHud = now;
        setHud({ pose, distanceKm: res.distanceKm, modelScale: res.modelScale, route: routeProgress(detailRef.current, pose) });
      }
      if (now - lastAudio > 300) {
        lastAudio = now;
        audio.current.set(pose.gsKt, modeRef.current, res.distanceKm);
      }
    };
    raf = requestAnimationFrame(frame);
    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) {
        audio.current.resume();
        raf = requestAnimationFrame(frame);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [ready]);

  // Sky and sunlight follow the real sun; refresh every 20 s.
  useEffect(() => {
    if (!ready) return;
    const id = setInterval(() => {
      const pose = tracker.current.pose();
      const map = mapRef.current;
      if (!pose || !map) return;
      const l = lightFor(pose.lat, pose.lon);
      applyLighting(map, l);
      layerRef.current?.setLighting(l);
      setLight(l);
    }, 20_000);
    return () => clearInterval(id);
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // Apply the Daylight toggle right away.
  useEffect(() => {
    const map = mapRef.current;
    const pose = tracker.current.pose();
    if (!ready || !map || !pose) return;
    const l = lightFor(pose.lat, pose.lon);
    applyLighting(map, l);
    layerRef.current?.setLighting(l);
    setLight(l);
  }, [daylight, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // Engine sound for the whole ride.
  useEffect(() => {
    const a = audio.current;
    if (ready) a.start();
    return () => a.dispose();
  }, [ready]);

  // ── Cinematic entrance: boarding card, then the camera swoops down behind the plane ──
  const { contextSafe } = useGSAP(
    () => {
      if (!ready) {
        gsap.from('[data-board-line]', { y: 18, opacity: 0, duration: 0.7, stagger: 0.12, ease: 'power3.out' });
        return;
      }
      const tl = gsap.timeline();
      tl.to('[data-boarding]', {
        opacity: 0,
        duration: reduceMotion ? 0.01 : 1,
        delay: reduceMotion ? 0 : 1.2,
        ease: 'power2.inOut',
        onComplete: () => setPhase((p) => (p === 'boarding' ? 'flying' : p)),
      }).to(
        cam.current,
        { dist: CHASE_DIST, yaw: 0, tilt: 0, duration: reduceMotion ? 0.01 : 4.6, ease: 'power3.inOut' },
        '<-0.4',
      );
      tl.from('[data-hud]', { opacity: 0, y: 12, duration: 0.6, stagger: 0.08, ease: 'power2.out' }, '-=1.4');
    },
    { scope: rootRef, dependencies: [ready] },
  );

  // Camera cuts dip briefly to black, like a film edit.
  const setMode = contextSafe((m: CamMode) => {
    if (m === modeRef.current) return;
    const cut = () => {
      modeRef.current = m;
      setModeState(m);
      cam.current.yaw = 0;
      cam.current.tilt = 0;
      cam.current.dist = CHASE_DIST;
    };
    if (reduceMotion) return cut();
    gsap.timeline().to(fadeRef.current, { opacity: 1, duration: 0.18, ease: 'power1.in' }).add(cut).to(fadeRef.current, { opacity: 0, duration: 0.5, ease: 'power2.out' });
  });

  // Narrator, with a cabin chime for each new place.
  const getPose = useCallback(() => tracker.current.pose(), []);
  const caption = useNarrator(getPose, phase === 'flying', () => audio.current.chime());
  useGSAP(
    () => {
      if (caption && !reduceMotion) gsap.from('[data-caption]', { y: 24, opacity: 0, duration: 0.6, ease: 'power3.out' });
    },
    { scope: rootRef, dependencies: [caption?.id] },
  );

  // ── Controls: drag to look around, scroll to zoom, keys for modes ──
  const drag = useRef<{ x: number; y: number } | null>(null);
  const exit = useCallback(() => navigate(-1), [navigate]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const m = modes.find((x) => x.key === e.key);
      if (m) setMode(m.id);
      else if (e.key === 'm' || e.key === 'M') setMuted((v) => !v);
      else if (e.key === 'Escape') exit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setMode, exit, modes]);
  useEffect(() => audio.current.setMuted(muted), [muted]);

  const onPointerDown = (e: ReactPointerEvent) => {
    audio.current.resume();
    drag.current = { x: e.clientX, y: e.clientY };
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setHint(false);
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    if (!drag.current) return;
    const c = cam.current;
    const inCabin = modeRef.current === 'window';
    c.yaw = clamp(c.yaw + (e.clientX - drag.current.x) * 0.3 * (inCabin ? -1 : 1), inCabin ? -55 : -180, inCabin ? 55 : 180);
    c.tilt = clamp(c.tilt + (e.clientY - drag.current.y) * (inCabin ? -0.12 : 0.12), inCabin ? -30 : -12, inCabin ? 14 : 55);
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const onWheel = (e: ReactWheelEvent) => {
    cam.current.dist = clamp(cam.current.dist * Math.exp(e.deltaY * 0.0012), 55, 4000);
    setHint(false);
  };

  const live = d?.live;
  const type = d?.typeCode ? d.typeName : 'Airliner';
  const cabin = cabinColor(light?.phase);

  return (
    <div ref={rootRef} className="fixed inset-0 z-50 overflow-hidden bg-[#0B1020] text-white" role="application" aria-label="Ride along">
      <div ref={mapEl} className="absolute inset-0" />

      {/* Input surface for look-around (HUD sits above it) */}
      <div
        className="absolute inset-0 cursor-grab touch-none active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onWheel={onWheel}
        onDoubleClick={() => Object.assign(cam.current, { yaw: 0, tilt: 0 })}
      />

      {/* Cabin window frame */}
      {mode === 'window' && <WindowFrame wall={cabin} />}

      {/* Spotter's reticle: brackets around the plane when you watch from the ground */}
      {mode === 'ground' && (
        <div ref={reticleRef} className="pointer-events-none absolute left-0 top-0 opacity-0 transition-opacity duration-300" aria-hidden>
          <div className="absolute -left-8 -top-8 size-16">
            <span className="absolute left-0 top-0 size-3.5 border-l-2 border-t-2 border-white/90" />
            <span className="absolute right-0 top-0 size-3.5 border-r-2 border-t-2 border-white/90" />
            <span className="absolute bottom-0 left-0 size-3.5 border-b-2 border-l-2 border-white/90" />
            <span className="absolute bottom-0 right-0 size-3.5 border-b-2 border-r-2 border-white/90" />
          </div>
          <p className="tabular absolute left-1/2 top-10 -translate-x-1/2 whitespace-nowrap rounded bg-black/35 px-1.5 py-0.5 text-xs font-medium text-white backdrop-blur">
            {live?.callsign ?? 'Your flight'}
            {hud ? `, ${fmtKm(hud.distanceKm)}` : ''}
          </p>
        </div>
      )}

      {/* Letterbox shading keeps the HUD readable over bright imagery */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/45 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/55 to-transparent" />

      {/* ── HUD ── */}
      {d && (
        <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div data-hud className={`${glass} pointer-events-auto max-w-[min(360px,60vw)] px-4 py-3`}>
              <div className="flex items-center gap-2">
                <p className="truncate font-display text-lg font-semibold">{d.airlineName ?? live?.callsign}</p>
                {live && <RarityMark tier={live.tier} className="shrink-0" />}
              </div>
              <p className="truncate text-sm text-white/80">{type}</p>
              <p className="tabular mt-0.5 text-xs text-white/60">
                {[live?.callsign, d.registration, d.registry?.yearBuilt ? `built ${d.registry.yearBuilt}` : null].filter(Boolean).join(', ')}
              </p>
            </div>

            {(mode === 'chase' || mode === 'orbit') && hud && (
              <div data-hud className="hidden md:block">
                <HeadingRibbon deg={hud.pose.heading} />
              </div>
            )}

            <div data-hud className="pointer-events-auto flex items-center gap-2">
              <div className={`${glass} flex gap-1 p-1`} role="radiogroup" aria-label="Camera">
                {modes.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={mode === m.id}
                    title={`${m.label} (${m.key})`}
                    onClick={() => setMode(m.id)}
                    className={`flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                      mode === m.id ? 'bg-white text-ink' : 'text-white/80 hover:bg-white/10'
                    }`}
                  >
                    <m.icon size={17} strokeWidth={2.25} aria-hidden />
                    <span className="hidden lg:inline">{m.label}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setDaylight((v) => !v)}
                aria-pressed={daylight}
                aria-label={daylight ? 'Use the real time of day' : 'Show in daylight'}
                title={daylight ? 'Use the real time of day' : 'Show in daylight'}
                className={`${glass} flex size-11 items-center justify-center transition-colors hover:bg-black/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white`}
              >
                {daylight ? <Moon size={19} aria-hidden /> : <Sun size={19} aria-hidden />}
              </button>
              <button
                type="button"
                onClick={() => setMuted((v) => !v)}
                aria-label={muted ? 'Turn sound on' : 'Mute'}
                className={`${glass} flex size-11 items-center justify-center transition-colors hover:bg-black/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white`}
              >
                {muted ? <VolumeX size={19} aria-hidden /> : <Volume2 size={19} aria-hidden />}
              </button>
              <button
                type="button"
                onClick={exit}
                aria-label="Leave the flight"
                className={`${glass} flex size-11 items-center justify-center transition-colors hover:bg-black/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white`}
              >
                <X size={19} aria-hidden />
              </button>
            </div>
          </div>

          {/* Instrument tapes */}
          {hud && (mode === 'chase' || mode === 'orbit') && (
            <div className="hidden items-center justify-between md:flex">
              <div data-hud>
                <SpeedTape kt={hud.pose.gsKt} />
              </div>
              <div data-hud>
                <AltitudeTape ft={hud.pose.altFt} vrFpm={hud.pose.vrFpm} />
              </div>
            </div>
          )}

          <div className="flex flex-col items-center gap-3">
            {caption && (
              <div data-caption key={caption.id} className={`${glass} flex w-[min(560px,92vw)] gap-3 p-3`}>
                {caption.thumb && <img src={caption.thumb} alt="" className="size-20 shrink-0 rounded-lg object-cover" />}
                <div className="min-w-0">
                  <p className="text-xs font-medium text-coral">{caption.where}</p>
                  <p className="font-display text-lg font-semibold leading-tight">{caption.title}</p>
                  <p className="mt-1 line-clamp-2 text-sm text-white/80">{caption.extract}</p>
                </div>
              </div>
            )}

            {mode === 'ground' && hud && (
              <p data-hud className={`${glass} px-4 py-2 text-center text-sm`}>
                Seen from {spot?.label ?? 'your home'}: {fmtKm(hud.distanceKm)} away, {Math.round(hud.pose.altFt).toLocaleString()} ft up.
                {hud.modelScale > 1.5 && <span className="text-white/70"> Drawn {Math.round(hud.modelScale)}× larger so you can find it.</span>}
              </p>
            )}

            {mode === 'window' && hud && (
              <p data-hud className="tabular rounded-lg bg-black/25 px-3 py-1.5 text-sm text-white/90 backdrop-blur">
                {Math.round(hud.pose.altFt).toLocaleString()} ft, {Math.round(hud.pose.gsKt)} kt over the ground
              </p>
            )}

            {hud?.route && (
              <div data-hud className="pointer-events-auto">
                <RouteBar {...hud.route} />
              </div>
            )}

            <div data-hud className="flex w-full items-end justify-between text-xs text-white/70">
              <p className="flex items-center gap-2">
                <span className={`size-2 rounded-full ${hud && hud.pose.staleS < 30 ? 'bg-tier-uncommon' : 'bg-tier-legendary'}`} aria-hidden />
                {daylight ? 'Daylight view' : (light?.phase ?? 'Live')}
                {hud ? `, position ${Math.round(hud.pose.staleS)}s old` : ''}
              </p>
              {hint && phase === 'flying' && (
                <p className="hidden rounded-lg bg-black/30 px-3 py-1.5 backdrop-blur sm:block">
                  Drag to look around. Scroll to zoom. Keys 1 to 4 switch cameras, M mutes.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Dip-to-black for camera cuts */}
      <div ref={fadeRef} className="pointer-events-none absolute inset-0 bg-black opacity-0" />

      {/* Boarding card */}
      {phase === 'boarding' && (
        <div data-boarding className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#05070F] px-6 text-center">
          <p data-board-line className="text-sm text-white/60">
            Now boarding
          </p>
          <p data-board-line className="font-display text-4xl font-semibold sm:text-6xl">
            {d ? `${d.airlineName ?? live?.callsign ?? ''} ${live?.callsign ?? ''}`.trim() : 'Finding your flight'}
          </p>
          {d?.route && (
            <p data-board-line className="font-display text-2xl text-coral sm:text-3xl">
              {d.route.from.iata ?? d.route.from.icao} → {d.route.to.iata ?? d.route.to.icao}
            </p>
          )}
          <p data-board-line className="text-white/60">
            {d && live
              ? `${type}, ${Math.round(live.altitudeFt).toLocaleString()} ft`
              : detail.isError || (d && !live)
                ? 'This plane is no longer in our live coverage. Pick another one from the scope.'
                : ''}
          </p>
          {(detail.isError || (d && !live)) && (
            <button type="button" onClick={exit} className="pointer-events-auto mt-4 rounded-xl bg-white px-5 py-2.5 font-display font-semibold text-ink">
              Go back
            </button>
          )}
        </div>
      )}

      {/* Signal lost */}
      {phase === 'lost' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className={`${glass} max-w-sm px-6 py-5 text-center`}>
            <p className="font-display text-2xl font-semibold">Signal lost</p>
            <p className="mt-2 text-white/80">This plane has left our coverage area or stopped transmitting.</p>
            <button type="button" onClick={exit} className="mt-4 rounded-xl bg-white px-5 py-2.5 font-display font-semibold text-ink">
              Back to the scope
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** A cabin window: the wall covers the screen except a rounded pane. */
function WindowFrame({ wall }: { wall: string }) {
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      <div
        className="relative h-[min(74vh,120vw)] w-[min(52vh,84vw)]"
        style={{
          borderRadius: '46% / 34%',
          boxShadow: `0 0 0 200vmax ${wall}, inset 0 0 0 14px ${shade(wall, -18)}, inset 0 0 0 22px ${shade(wall, 6)}, inset 0 10px 60px rgba(0,0,0,0.45)`,
        }}
      >
        {/* Faint reflection on the inner pane */}
        <div
          className="absolute inset-[22px] opacity-40"
          style={{ borderRadius: '44% / 32%', background: 'linear-gradient(130deg, rgba(255,255,255,0.22), transparent 35%, transparent 70%, rgba(255,255,255,0.08))' }}
        />
      </div>
    </div>
  );
}

function routeProgress(d: AircraftDetail | undefined, pose: FlightPose): Telemetry['route'] {
  const r = d?.route;
  if (!r || r.from.lat == null || r.from.lon == null || r.to.lat == null || r.to.lon == null) return null;
  const flown = haversineKm(r.from.lat, r.from.lon, pose.lat, pose.lon);
  const left = haversineKm(pose.lat, pose.lon, r.to.lat, r.to.lon);
  const hours = left / Math.max(150, pose.gsKt * 1.852);
  const eta = new Date(Date.now() + hours * 3600_000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return { from: r.from.iata ?? r.from.icao ?? '?', to: r.to.iata ?? r.to.icao ?? '?', progress: flown / (flown + left), kmLeft: left, eta };
}

function applyLighting(map: MlMap, l: Lighting) {
  map.setSky(l.sky);
  map.setPaintProperty('satellite', 'raster-brightness-max', l.groundBrightness);
  map.setPaintProperty('satellite', 'raster-saturation', l.cityLights > 0.5 ? -0.6 : l.cityLights > 0.1 ? -0.25 : 0.08);
  map.setPaintProperty('satellite', 'raster-contrast', l.cityLights > 0.1 ? 0 : 0.08);
  map.setPaintProperty('night-lights', 'raster-opacity', l.cityLights);
}

function cabinColor(phase: Lighting['phase'] | undefined) {
  return phase === 'Night' ? '#2B2A31' : phase === 'Twilight' ? '#4E4757' : phase === 'Golden hour' ? '#DCCBB6' : '#E7E2D8';
}

function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = (s: number) => Math.max(0, Math.min(255, ((n >> s) & 255) + amt));
  return `#${((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0')}`;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
