import { untilText } from '@tw/shared';
import { Crop } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router';
import { JADE, INK, INK_FAINT, SKY_200 } from '../lib/format.ts';
import { pilotId } from '../lib/pilot.ts';
import { avatarSource, forgetAvatarSource, keepAvatarSource, loadImageFile, loadImageUrl, useSaveAvatar } from '../lib/profile.ts';
import { useSpot } from '../lib/spot.tsx';
import { Avatar } from './Avatar.tsx';
import { PhotoCropper } from './PhotoCropper.tsx';
import { Button, buttonClass } from './Button.tsx';
import { HomeStatus } from './HomeStatus.tsx';

/** Pieces of the pilot section of the Hangar: photo, figures, records, home settings, XP chart. */

export function Figure({ value, label, note }: { value: number | string; label: string; note?: string }) {
  return (
    <div>
      <dt className="sr-only">{label}</dt>
      <dd className="flex items-baseline gap-2">
        <span className="tabular font-display text-3xl font-semibold leading-none">{typeof value === 'number' ? value.toLocaleString() : value}</span>
        <span className="text-ink-muted">{label}</span>
      </dd>
      {note && <dd className="text-sm text-ink-faint">{note}</dd>}
    </div>
  );
}

export function Rec({ k, v }: { k: string; v: string }) {
  return (
    <div className="contents">
      <dt className="text-ink-muted">{k}</dt>
      <dd className="min-w-0 truncate" title={v}>
        {v}
      </dd>
    </div>
  );
}

/**
 * Your photo, with upload, crop and remove. A new photo opens the crop window first; Crop reopens
 * it on the original kept in this browser (or the saved photo if there's no original here).
 * The default is a plane-themed avatar.
 */
export function PhotoEditor({ src }: { src: string | null }) {
  const save = useSaveAvatar();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cropping, setCropping] = useState<{ img: HTMLImageElement; release?: () => void; isNew: boolean } | null>(null);

  const close = () => {
    cropping?.release?.();
    setCropping(null);
  };
  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      const { img, url } = await loadImageFile(file);
      setCropping({ img, release: () => URL.revokeObjectURL(url), isNew: true });
    } catch (err) {
      setError((err as Error).message);
    }
  };
  const onRecrop = async () => {
    const from = avatarSource() ?? src;
    if (!from) return;
    setError(null);
    try {
      setCropping({ img: await loadImageUrl(from), isNew: false });
    } catch (err) {
      setError((err as Error).message);
    }
  };
  const onRemove = async () => {
    setBusy(true);
    setError(null);
    try {
      await save(null);
      forgetAvatarSource();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-3">
      <Avatar src={src} seed={pilotId()} size={112} />
      <div className="flex flex-wrap gap-1">
        <input ref={inputRef} type="file" accept="image/*" className="sr-only" onChange={(e) => void onFile(e)} aria-label="Choose a profile picture" />
        <Button size="sm" variant="secondary" loading={busy} onClick={() => inputRef.current?.click()}>
          {src ? 'Change photo' : 'Add a photo'}
        </Button>
        {src && (
          <>
            <Button size="sm" variant="ghost" icon={Crop} onClick={() => void onRecrop()} disabled={busy}>
              Crop
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void onRemove()} disabled={busy}>
              Remove
            </Button>
          </>
        )}
      </div>
      {error && <p className="max-w-[14rem] text-sm text-tier-epic-ink">{error}</p>}
      {cropping && (
        <PhotoCropper
          img={cropping.img}
          onCancel={close}
          onSave={async (dataUrl) => {
            await save(dataUrl);
            if (cropping.isNew) keepAvatarSource(cropping.img);
            close();
          }}
        />
      )}
    </div>
  );
}

export function HomeSettings({ homeChangeAt }: { homeChangeAt: string | null }) {
  const { locate, status } = useSpot();
  return (
    <div>
      <p className="font-display text-lg font-semibold tracking-tight">Home location</p>
      <p className="text-sm text-ink-muted">Centers the scope and the map; zones are placed around it. Rounded to about 1 km.</p>
      <HomeStatus className="mt-2" actions={false} />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={locate} loading={status === 'locating'}>
          Use my current location
        </Button>
        {homeChangeAt ? (
          <span className="text-sm text-ink-muted">You can pick a home on the map again {untilText(homeChangeAt)}.</span>
        ) : (
          <Link to="/map?home=pick" className={buttonClass('ghost')}>
            Pick on the map
          </Link>
        )}
      </div>
    </div>
  );
}

/** Single-series line: total XP at the end of each day, with a hover readout. */
export function XpChart({ data }: { data: { ms: number; xp: number; gained: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 460;
  const H = 170;
  const L = 36;
  const B = 22;
  const top = Math.max(10, ...data.map((d) => d.xp));
  const nice = Math.ceil(top / 10 ** Math.floor(Math.log10(top))) * 10 ** Math.floor(Math.log10(top));
  const x = (i: number) => L + (i / Math.max(1, data.length - 1)) * (W - L - 8);
  const y = (v: number) => H - B - (v / nice) * (H - B - 10);
  const path = data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(d.xp).toFixed(1)}`).join(' ');
  const h = hover != null ? data[hover]! : null;
  const fmt = (ms: number) => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  return (
    <div className="mt-4">
      <p className="tabular h-6 text-sm" aria-live="polite">
        {h ? `${fmt(h.ms)}: ${h.xp.toLocaleString()} XP total${h.gained ? `, +${h.gained} that day` : ''}` : ''}
      </p>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full touch-none"
        role="img"
        aria-label={`Total XP over the last 30 days, now ${data[data.length - 1]?.xp ?? 0}`}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * W;
          setHover(Math.max(0, Math.min(data.length - 1, Math.round(((px - L) / (W - L - 8)) * (data.length - 1)))));
        }}
        onPointerLeave={() => setHover(null)}
      >
        {[0, nice / 2, nice].map((v) => (
          <g key={v}>
            <line x1={L} x2={W - 8} y1={y(v)} y2={y(v)} stroke={SKY_200} strokeWidth="1" />
            <text x={L - 6} y={y(v) + 3.5} textAnchor="end" fontSize="11" fill={INK_FAINT} fontFamily="Barlow Semi Condensed">
              {v.toLocaleString()}
            </text>
          </g>
        ))}
        {[0, 15, data.length - 1].map((i) => (
          <text key={i} x={x(i)} y={H - 5} textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'} fontSize="11" fill={INK_FAINT} fontFamily="Barlow Semi Condensed">
            {i === data.length - 1 ? 'Today' : fmt(data[i]!.ms)}
          </text>
        ))}
        <path d={path} fill="none" stroke={JADE} strokeWidth="2" strokeLinejoin="round" />
        {h && hover != null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={8} y2={H - B} stroke="#1E2A4A" strokeOpacity="0.25" />
            <circle cx={x(hover)} cy={y(h.xp)} r="4.5" fill={JADE} stroke="#FFFFFF" strokeWidth="2" />
          </g>
        )}
      </svg>
    </div>
  );
}
