import { useQuery } from '@tanstack/react-query';
import { ExternalLink, TriangleAlert, X } from 'lucide-react';
import { useState } from 'react';
import { buttonClass } from './Button.tsx';

/** The public repository; its README walks through running Tailwind on your own computer. */
const REPO_URL = 'https://github.com/danmukhin/tailwind#readme';

/**
 * Outage banner (2026-12-16): a loud strip under the header on every page while live plane data
 * is down (the collector stopped) or the server doesn't answer at all, pointing people at the
 * public repository so they can run Tailwind locally meanwhile. It goes away by itself once data
 * is back. Closing it hides it until the next outage.
 */
export function OutageBanner() {
  const status = useQuery({
    queryKey: ['status'],
    queryFn: async () => {
      const res = await fetch('/api/status');
      if (!res.ok) throw new Error(`status → ${res.status}`);
      return (await res.json()) as { collectorOnline: boolean };
    },
    refetchInterval: 20_000,
    retry: 1,
  });
  const [closed, setClosed] = useState(false);

  const serverDown = status.isError;
  const dataDown = status.data?.collectorOnline === false;
  const down = serverDown || dataDown;
  // Closed during one outage: show it again for the next one.
  if (!down && closed) setClosed(false);
  if (!down || closed) return null;

  return (
    <div role="alert" className="theme-light relative z-10 border-b-2 border-ink bg-tier-legendary text-ink">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 py-3 pl-[max(1rem,env(safe-area-inset-left))] pr-12 sm:flex-row sm:items-center sm:gap-5 lg:px-8 lg:pr-14">
        <TriangleAlert size={28} strokeWidth={2.25} className="hidden shrink-0 sm:block" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 font-display text-lg font-bold leading-tight sm:text-xl">
            <TriangleAlert size={20} strokeWidth={2.5} className="shrink-0 sm:hidden" aria-hidden />
            {serverDown ? 'Tailwind is down right now' : 'Live planes are down right now'}
          </p>
          <p className="mt-0.5 text-sm leading-snug sm:text-[15px]">
            {serverDown ? "The server isn't answering" : "The server isn't getting plane data, so radars are empty"}. We're on it. For
            now you can set Tailwind up on your own computer from the public repository.
          </p>
        </div>
        <a href={REPO_URL} target="_blank" rel="noreferrer" className={buttonClass('dark', 'md', 'shrink-0 self-start sm:self-auto')}>
          Set up locally
          <ExternalLink size={16} aria-hidden />
        </a>
      </div>
      <button
        type="button"
        onClick={() => setClosed(true)}
        aria-label="Hide this notice"
        className="absolute right-2 top-2 grid size-10 place-items-center rounded-[3px] text-ink transition-colors duration-100 hover:bg-ink/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink sm:top-1/2 sm:-translate-y-1/2"
      >
        <X size={20} aria-hidden />
      </button>
    </div>
  );
}
