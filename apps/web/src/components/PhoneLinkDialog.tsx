import type { LinkCodeResponse } from '@tw/shared';
import { RefreshCw, X } from 'lucide-react';
import QRCode from 'qrcode';
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ensureRegistered, pilotId } from '../lib/pilot.ts';
import { Button } from './Button.tsx';
import { useInviteLink } from './InviteDialog.tsx';

/**
 * Play on your phone (or any other device) as you: a one-time code, good for 10 minutes. Scanning
 * the QR opens /link with the code filled in; or type the code on the other device's /link page.
 * Needed once per device: after that it remembers you, and catches show up everywhere.
 */
export function PhoneLinkDialog({ onClose }: { onClose: () => void }) {
  const { url: base } = useInviteLink();
  const [code, setCode] = useState<LinkCodeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  const fresh = useCallback(async () => {
    setError(null);
    try {
      await ensureRegistered();
      const res = await fetch('/api/pilots/link-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pilotId: pilotId() }),
      });
      const data = (await res.json()) as LinkCodeResponse & { error?: string };
      if (!res.ok) throw new Error(data.error);
      setCode(data);
    } catch {
      setError('Couldn’t make a code. Check your connection and try again.');
    }
  }, []);

  useEffect(() => void fresh(), [fresh]);

  const link = code && base ? `${base}/link?code=${code.code}` : null;
  useEffect(() => {
    if (!link) return setQr(null);
    void QRCode.toString(link, { type: 'svg', margin: 1, color: { dark: '#1E2A4A', light: '#FFFFFF' } }).then(setQr);
  }, [link]);

  // The countdown, once a second.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const left = code ? Math.max(0, Math.round((Date.parse(code.expiresAt) - now) / 1000)) : 0;
  const expired = code != null && left === 0;
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="phone-title">
      <div className="absolute inset-0 bg-ink/30 dark:bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md rounded-xl bg-paper p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 id="phone-title" className="text-2xl">
            Play on your phone
          </h2>
          <Button variant="ghost" size="sm" icon={X} onClick={onClose} aria-label="Close" className="-mr-2 !px-2" />
        </div>
        <p className="mt-1 text-ink-muted">Scan this with your phone’s camera. Your phone becomes you: same catches, zones and XP.</p>

        {error ? (
          <p className="mt-4 text-sm text-tier-epic-ink">{error}</p>
        ) : !code ? (
          <p className="mt-4 text-ink-muted">Making a code…</p>
        ) : (
          <>
            {qr && !expired && (
              <div className="mx-auto mt-4 w-48 [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} aria-label="QR code to sign your phone in" role="img" />
            )}
            <p className="mt-4 text-center text-sm text-ink-muted">{base ? (
                <>
                  Or on your phone, go to <span className="break-all text-ink">{base.replace(/^https?:\/\//, '')}/link</span> and enter:
                </>
              ) : (
                'Or on your phone, open Tailwind’s /link page and enter:'
              )}</p>
            <p className={`tabular mt-1 text-center font-mono text-4xl tracking-[0.12em] ${expired ? 'text-ink-faint line-through' : ''}`}>{code.code}</p>
            <p className="tabular mt-1 text-center text-xs text-ink-faint" aria-live="polite">
              {expired ? 'This code has expired.' : `Works once, for ${clock}`}
            </p>
          </>
        )}

        <div className="mt-4 flex justify-center">
          <Button variant={expired || error ? 'primary' : 'secondary'} size="sm" icon={RefreshCw} onClick={() => void fresh()}>
            New code
          </Button>
        </div>
        <p className="mt-5 border-t border-cloud-200 pt-4 text-xs text-ink-faint">
          You only do this once per phone: it stays signed in after that. Anyone with the code can play as you, so only scan it yourself.
        </p>
      </div>
    </div>,
    document.body,
  );
}
