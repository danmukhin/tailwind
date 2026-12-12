import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ProfileResponse } from '@tw/shared';
import { useCallback } from 'react';
import { ensureRegistered, pilotId } from './pilot.ts';

/** Your server-side profile: photo, verified XP and catches, join date. */
export function useProfile() {
  return useQuery({
    queryKey: ['profile', pilotId()],
    queryFn: async () => {
      await ensureRegistered();
      const res = await fetch(`/api/pilots/${pilotId()}`);
      if (!res.ok) throw new Error(`profile → ${res.status}`);
      return (await res.json()) as ProfileResponse;
    },
    staleTime: 30_000,
  });
}

/** Saved photo size: sharp at the 112 px it's shown in Settings, even on high-DPI screens. */
const SIZE = 192;

/** Open an image file for cropping (the caller revokes the URL when done). */
export async function loadImageFile(file: File): Promise<{ img: HTMLImageElement; url: string }> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("That image couldn't be read."));
      i.src = url;
    });
    return { img, url };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

/** Cut a square (sx, sy, side, in the image's own pixels) out of an image as a small JPEG data URL. */
export function cropToAvatar(img: HTMLImageElement, sx: number, sy: number, side: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#FFFFFF'; // transparent PNGs get a white background, not black
  g.fillRect(0, 0, SIZE, SIZE);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, sx, sy, side, side, 0, 0, SIZE, SIZE);
  return canvas.toDataURL('image/jpeg', 0.86);
}

const SOURCE_KEY = 'tailwind.avatarSource.v1';

/**
 * Keep a medium-size copy of the whole photo in this browser (never sent anywhere), so the crop can
 * be changed later without choosing the file again. Skipped quietly if storage is full.
 */
export function keepAvatarSource(img: HTMLImageElement) {
  const scale = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#FFFFFF';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(img, 0, 0, canvas.width, canvas.height);
  try {
    localStorage.setItem(SOURCE_KEY, canvas.toDataURL('image/jpeg', 0.85));
  } catch {
    localStorage.removeItem(SOURCE_KEY);
  }
}

export function avatarSource(): string | null {
  try {
    return localStorage.getItem(SOURCE_KEY);
  } catch {
    return null;
  }
}

export function forgetAvatarSource() {
  try {
    localStorage.removeItem(SOURCE_KEY);
  } catch {
    // nothing kept
  }
}

/** Load an image from a URL (a data URL here). */
export function loadImageUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error("That image couldn't be read."));
    i.src = url;
  });
}

/** Save (or with null, remove) your profile picture. */
export function useSaveAvatar() {
  const qc = useQueryClient();
  return useCallback(
    async (avatar: string | null) => {
      await ensureRegistered();
      const res = await fetch('/api/pilots/avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pilotId: pilotId(), avatar }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'Could not save that picture.');
      qc.setQueryData<ProfileResponse>(['profile', pilotId()], (p) => (p ? { ...p, avatar } : p));
    },
    [qc],
  );
}
