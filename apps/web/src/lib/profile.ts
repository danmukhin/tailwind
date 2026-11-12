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

const SIZE = 128;

/** Center-crop an image file to a 128 px square JPEG data URL (done in the browser). */
export async function fileToAvatar(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("That image couldn't be read."));
      i.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    canvas.getContext('2d')!.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, SIZE, SIZE);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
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
