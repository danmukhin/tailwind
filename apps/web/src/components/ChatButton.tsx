import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { CHAT_MAX_LENGTH, type ChatResponse } from '@tw/shared';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { markChatSeen, sendChat, useChat, useChatSeen } from '../lib/chat.ts';
import { useReducedMotion } from '../lib/motion.ts';
import { Avatar } from './Avatar.tsx';
import { Button } from './Button.tsx';
import { HEADER_PANEL } from './menu.tsx';
import { PASS_BOTTOM, PASS_FOOT, PASS_TOP, PassField, Perforation } from './Pass.tsx';

gsap.registerPlugin(useGSAP);

/** The chat icon: a speech bubble with two lines of talk, drawn like the alerts beacon beside it. */
export function ChatIcon({ size, className = '', style }: { size?: number; className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} style={style} aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5.5 4.5h13a2.5 2.5 0 0 1 2.5 2.5v7.5a2.5 2.5 0 0 1-2.5 2.5h-7l-4.5 3.5v-3.5H5.5A2.5 2.5 0 0 1 3 14.5V7a2.5 2.5 0 0 1 2.5-2.5Z" />
        <path data-talk d="M7.5 9h9M7.5 12.5h5.5" />
      </g>
    </svg>
  );
}

const clearsIn = (iso: string, now: number) => {
  const mins = Math.max(0, Math.ceil((Date.parse(iso) - now) / 60_000));
  const h = Math.floor(mins / 60);
  return h ? `${h} h ${mins % 60} m` : `${mins} m`;
};

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/**
 * Header chat (2026-12-13, the user: "a global chat for everyone to talk in but it clears every 6
 * hours"). The bubble shows how many new messages there are in jade, like the alerts count. The
 * panel is a boarding pass like the others: channel, when it clears, who's talking above the tear
 * line, then the messages and a line to write in.
 */
export function ChatButton() {
  const [open, setOpen] = useState(false);
  const chat = useChat(open);
  const seen = useChatSeen();
  const data = chat.data;
  const messages = data?.messages ?? [];
  const unread = messages.filter((m) => m.id > seen && !m.mine).length;
  const rootRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  // While it's open, everything in it counts as read.
  useEffect(() => {
    if (open && data) markChatSeen(data.latest);
  }, [open, data]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !rootRef.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useGSAP(
    () => {
      if (open && !reduce) gsap.from('[data-panel]', { y: -6, opacity: 0, duration: 0.2, ease: 'power2.out' });
    },
    { scope: rootRef, dependencies: [open] },
  );

  // The talk lines wiggle once when someone new writes.
  const prev = useRef(unread);
  useGSAP(
    () => {
      if (unread > prev.current && !reduce) gsap.fromTo('[data-talk]', { x: -1.5 }, { x: 0, duration: 0.5, ease: 'elastic.out(1, 0.4)' });
      prev.current = unread;
    },
    { scope: rootRef, dependencies: [unread] },
  );

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={unread ? `Chat, ${unread} new` : 'Chat'}
        className={`flex h-11 min-w-11 items-center justify-center gap-1 rounded-[3px] px-1.5 transition-[color,transform] duration-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink active:scale-95 sm:h-10 sm:min-w-10 ${open ? 'text-ink' : 'text-ink-muted'}`}
      >
        <ChatIcon className="size-[22px]" />
        {unread > 0 && <span className="tabular font-mono text-[13px] text-jade">{unread > 99 ? '99+' : unread}</span>}
      </button>

      {open && <ChatPanel data={data} failed={chat.isError} onSent={() => void chat.refetch()} />}
    </div>
  );
}

function ChatPanel({ data, failed, onSent }: { data: ChatResponse | undefined; failed: boolean; onSent: () => void }) {
  const messages = data?.messages ?? [];
  const pilots = new Set(messages.map((m) => m.author)).size;
  const [now, setNow] = useState(Date.now);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  // Start at the newest message, and follow new ones.
  const latest = data?.latest ?? 0;
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [latest]);

  // Ready to type on a computer; on a phone the keyboard waits for a tap.
  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) inputRef.current?.focus();
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    const err = await sendChat(text);
    setSending(false);
    setError(err);
    if (!err) {
      setDraft('');
      onSent();
    }
    inputRef.current?.focus();
  };

  const left = CHAT_MAX_LENGTH - draft.length;

  return (
    <div data-panel role="dialog" aria-label="Chat with everyone" className={`${HEADER_PANEL} sm:w-[380px]`}>
      <dl className={PASS_TOP}>
        <PassField label="Channel">Everyone</PassField>
        <PassField label="Clears in">{data ? clearsIn(data.clearsAt, now) : '—'}</PassField>
        <PassField label="Pilots talking">{data ? pilots : '—'}</PassField>
        <PassField label="Messages">{data ? messages.length : '—'}</PassField>
      </dl>
      <Perforation />
      <div className={PASS_BOTTOM}>
        <div ref={listRef} className="max-h-[min(46dvh,380px)] overflow-y-auto overscroll-contain px-4 py-2" aria-live="polite">
          {!data && !failed && <p className="py-6 text-center text-sm text-ink-muted">Tuning in…</p>}
          {failed && !data && <p className="py-6 text-center text-sm text-ink-muted">Can't reach the chat right now.</p>}
          {data && messages.length === 0 && <p className="py-6 text-center text-sm text-ink-muted">Nobody's talking yet. Say hi.</p>}
          <ol>
            {messages.map((m, i) => {
              const who = data!.authors[m.author];
              const before = messages[i - 1];
              // Several lines in a row from one pilot sit under one name.
              const same = before && before.author === m.author && Date.parse(m.at) - Date.parse(before.at) < 5 * 60_000;
              return (
                <li key={m.id} className={same ? 'pt-0.5' : 'pt-3 first:pt-1'}>
                  {!same && (
                    <div className="flex items-center gap-2">
                      <Avatar src={who?.avatar} seed={m.author} size={22} />
                      <span className="min-w-0 truncate text-sm font-semibold">
                        {who?.name ?? 'A pilot'}
                        {m.mine && <span className="font-normal text-ink-muted"> (you)</span>}
                      </span>
                      {who && <span className="shrink-0 font-mono text-[10px] uppercase tracking-[0.05em] text-ink-faint">Lvl {who.level}</span>}
                      <time dateTime={m.at} className="tabular ml-auto shrink-0 font-mono text-[10px] uppercase text-ink-faint">
                        {timeOf(m.at)}
                      </time>
                    </div>
                  )}
                  <p className="break-words pl-[30px] text-[15px] leading-snug">{m.text}</p>
                </li>
              );
            })}
          </ol>
        </div>
        <form onSubmit={submit} className="border-t border-cloud-200 px-3 py-3">
          <div className="flex gap-2">
            <label htmlFor="chat-input" className="sr-only">
              Message everyone
            </label>
            <input
              ref={inputRef}
              id="chat-input"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={CHAT_MAX_LENGTH}
              placeholder="Message everyone"
              autoComplete="off"
              enterKeyHint="send"
              className="h-10 min-w-0 flex-1 rounded-[3px] bg-white px-3 text-base outline-none ring-1 ring-inset ring-cloud-300 placeholder:text-ink-faint focus:ring-2 focus:ring-ink sm:text-[15px]"
            />
            <Button type="submit" variant="dark" loading={sending} disabled={!draft.trim()}>
              Send
            </Button>
          </div>
          {(error || left <= 40) && (
            <p role={error ? 'alert' : undefined} className="mt-2 flex justify-between gap-3 text-xs text-ink-muted">
              <span>{error}</span>
              {left <= 40 && <span className="tabular font-mono">{left}</span>}
            </p>
          )}
        </form>
        <p className={PASS_FOOT}>Public · clears every 6 hours</p>
      </div>
    </div>
  );
}
