import { PLANE_PATH } from '../lib/format.ts';

/** Pastel skies for the default avatar; each pilot always gets the same one. */
const SKIES = ['#CFE1FF', '#FFE3DA', '#DDF5EC', '#FDF0D2', '#FBE4EE', '#DCE3F5'];

function pick(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return SKIES[Math.abs(h) % SKIES.length]!;
}

/**
 * Your profile picture, or by default a plane climbing out of a contrail on your own
 * pastel sky color.
 */
export function Avatar({ src, seed, size = 40, className = '' }: { src?: string | null; seed: string; size?: number; className?: string }) {
  if (src) {
    return <img src={src} alt="" width={size} height={size} className={`shrink-0 rounded-full object-cover ${className}`} style={{ width: size, height: size }} />;
  }
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} className={`shrink-0 rounded-full ${className}`} aria-hidden>
      <circle cx="20" cy="20" r="20" fill={pick(seed)} />
      <path d="M3 33 C 10 31, 15 27, 19 22" fill="none" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
      <path d={PLANE_PATH} transform="translate(13.5 6) scale(0.95) rotate(45 12 12)" fill="#1E2A4A" />
    </svg>
  );
}
