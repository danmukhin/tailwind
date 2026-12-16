import { useQuery } from '@tanstack/react-query';
import { Check, Copy, Share2, X } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './Button.tsx';

/** The link friends can use right now: this page's own address if it's already public, else the one `npm run share` published. */
export function useInviteLink() {
  const here = window.location.origin;
  const isPublic = !/^(https?:\/\/)(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(here);
  const shared = useQuery({
    queryKey: ['share'],
    queryFn: async () => ((await (await fetch('/api/share')).json()) as { url: string | null }).url,
    refetchInterval: 5000,
    enabled: !isPublic,
  });
  return { url: isPublic ? here : (shared.data ?? null), loading: !isPublic && shared.isLoading };
}

/** Invite friends: the link, a QR code to scan with a phone, and what they'll do when they open it. */
export function InviteDialog({ onClose }: { onClose: () => void }) {
  const { url, loading } = useInviteLink();
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!url) return setQr(null);
    void QRCode.toString(url, { type: 'svg', margin: 1, color: { dark: '#1E2A4A', light: '#FFFFFF' } }).then(setQr);
  }, [url]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const copy = async () => {
    if (!url) return;
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="invite-title">
      <div className="absolute inset-0 bg-ink/30 dark:bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md rounded-xl bg-paper p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 id="invite-title" className="text-2xl">
            Invite friends
          </h2>
          <Button variant="ghost" size="sm" icon={X} onClick={onClose} aria-label="Close" className="-mr-2 !px-2" />
        </div>

        {url ? (
          <>
            <p className="mt-1 text-ink-muted">Send them this link, or have them scan the code with their phone camera.</p>
            {qr && <div className="mx-auto mt-4 w-48 [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} aria-label="QR code for the invite link" role="img" />}
            <p className="tabular mt-4 break-all rounded-md bg-cloud-100 px-3 py-2 text-sm">{url}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button icon={copied ? Check : Copy} onClick={copy}>
                {copied ? 'Copied' : 'Copy link'}
              </Button>
              {'share' in navigator && (
                <Button variant="secondary" icon={Share2} onClick={() => void navigator.share({ title: 'Tailwind', text: 'Catch planes with me on Tailwind', url }).catch(() => {})}>
                  Share
                </Button>
              )}
            </div>
            <ol className="mt-5 grid gap-1 border-t border-cloud-200 pt-4 text-sm text-ink-muted">
              <li>1. They open the link and pick a pilot name.</li>
              <li>2. They allow location (or pick their home on the map). Their first zone goes there.</li>
              <li>3. That's it: you'll see each other on the leaderboard.</li>
            </ol>
            <p className="mt-3 text-xs text-ink-faint">The link works while your computer is running Tailwind and sharing. It changes each time sharing starts.</p>
          </>
        ) : loading ? (
          <p className="mt-2 text-ink-muted">Checking…</p>
        ) : (
          <>
            <p className="mt-2">Sharing is off right now.</p>
            <p className="mt-1 text-ink-muted">On the computer running Tailwind, open a second terminal in the project folder and run:</p>
            <pre className="mt-3 rounded-md bg-cloud-100 px-3 py-2 text-sm">npm run share</pre>
            <p className="mt-3 text-sm text-ink-muted">
              This window updates by itself with the link and a QR code. First time? Install the tunnel tool once with{' '}
              <code className="rounded bg-cloud-100 px-1">winget install --id Cloudflare.cloudflared</code>.
            </p>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
