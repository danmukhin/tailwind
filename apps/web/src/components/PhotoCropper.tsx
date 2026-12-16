import { X, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { cropToAvatar } from '../lib/profile.ts';
import { Button } from './Button.tsx';

/** The crop window's square, in CSS px (smaller on narrow phones). */
const VIEW = 280;
const MAX_ZOOM = 4;

/**
 * Crop a new profile picture before it's saved: drag to move it, zoom with the slider, the mouse
 * wheel or a pinch, and the round guide shows what will show. Arrow keys move it too.
 */
export function PhotoCropper({
  img,
  onCancel,
  onSave,
}: {
  img: HTMLImageElement;
  onCancel: () => void;
  /** Gets the cropped photo as a data URL; reject to show the error here. */
  onSave: (dataUrl: string) => Promise<void>;
}) {
  const view = Math.min(VIEW, Math.round(window.innerWidth * 0.78));
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  // At zoom 1 the photo just covers the square.
  const fit = view / Math.min(w, h);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);

  /** Keep the photo covering the whole square at any zoom. */
  const clamp = (p: { x: number; y: number }, z: number) => {
    const mx = (w * fit * z - view) / 2;
    const my = (h * fit * z - view) / 2;
    return { x: Math.max(-mx, Math.min(mx, p.x)), y: Math.max(-my, Math.min(my, p.y)) };
  };
  const zoomTo = (z: number) => {
    const next = Math.max(1, Math.min(MAX_ZOOM, z));
    setZoom(next);
    // Zoom around the middle of the square.
    setPos((p) => clamp({ x: (p.x * next) / zoom, y: (p.y * next) / zoom }, next));
  };

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && !busy && onCancel();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel, busy]);

  const down = (e: ReactPointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a!.x - b!.x, a!.y - b!.y), zoom };
    }
  };
  const move = (e: ReactPointerEvent) => {
    const last = pointers.current.get(e.pointerId);
    if (!last) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      zoomTo((pinch.current.zoom * Math.hypot(a!.x - b!.x, a!.y - b!.y)) / pinch.current.dist);
      return;
    }
    setPos((p) => clamp({ x: p.x + e.clientX - last.x, y: p.y + e.clientY - last.y }, zoom));
  };
  const up = (e: ReactPointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };
  const key = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 30 : 8;
    const d = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (d) {
      e.preventDefault();
      setPos((p) => clamp({ x: p.x + d[0]!, y: p.y + d[1]! }, zoom));
    } else if (e.key === '+' || e.key === '=') zoomTo(zoom + 0.2);
    else if (e.key === '-') zoomTo(zoom - 0.2);
  };

  const save = async () => {
    const scale = fit * zoom;
    const side = view / scale;
    const sx = (w * scale) / 2 - view / 2 - pos.x;
    const sy = (h * scale) / 2 - view / 2 - pos.y;
    setBusy(true);
    setError(null);
    try {
      await onSave(cropToAvatar(img, sx / scale, sy / scale, side));
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="crop-title">
      <div className="absolute inset-0 bg-ink/30 dark:bg-black/60 backdrop-blur-sm" onClick={() => !busy && onCancel()} />
      <div className="relative w-full max-w-sm rounded-xl bg-paper p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="crop-title" className="text-2xl">
              Crop your photo
            </h2>
            <p className="mt-1 text-sm text-ink-muted">Drag to move it, zoom to fit. The circle is what everyone sees.</p>
          </div>
          <Button variant="ghost" size="sm" icon={X} onClick={onCancel} disabled={busy} aria-label="Cancel" className="-mr-2 !px-2" />
        </div>

        <div
          tabIndex={0}
          role="application"
          aria-label="Photo position. Drag, or use the arrow keys to move and + or − to zoom."
          className="relative mx-auto mt-4 cursor-grab touch-none select-none overflow-hidden rounded-md bg-cloud-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink active:cursor-grabbing"
          style={{ width: view, height: view }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onWheel={(e) => zoomTo(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))}
          onKeyDown={key}
        >
          <img
            src={img.src}
            alt=""
            draggable={false}
            className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
            style={{
              width: w * fit * zoom,
              height: h * fit * zoom,
              transform: `translate(calc(-50% + ${pos.x}px), calc(-50% + ${pos.y}px))`,
            }}
          />
          {/* Outside the circle is dimmed; a thin white ring marks the edge. */}
          <div aria-hidden className="pointer-events-none absolute inset-0 rounded-full ring-[1.5px] ring-white" style={{ boxShadow: '0 0 0 999px rgb(30 42 74 / 0.55)' }} />
        </div>

        <div className="mt-4 flex items-center gap-3">
          <Button variant="ghost" size="sm" icon={ZoomOut} onClick={() => zoomTo(zoom - 0.25)} disabled={zoom <= 1} aria-label="Zoom out" className="!px-2" />
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={zoom}
            onChange={(e) => zoomTo(Number(e.target.value))}
            aria-label="Zoom"
            className="h-1 flex-1 cursor-pointer accent-jade"
          />
          <Button variant="ghost" size="sm" icon={ZoomIn} onClick={() => zoomTo(zoom + 0.25)} disabled={zoom >= MAX_ZOOM} aria-label="Zoom in" className="!px-2" />
        </div>

        {error && <p className="mt-3 text-sm text-tier-epic-ink">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={busy}>
            Save photo
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
