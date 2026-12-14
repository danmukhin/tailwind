import { useGSAP } from '@gsap/react';
import gsap from 'gsap';
import { useQueryClient } from '@tanstack/react-query';
import { CHAT_MAX_LENGTH, CHAT_REACTIONS, CHAT_TTL_MS, type ChatMessage, type ChatPlane, type ChatReactionEmoji, type ChatResponse, type ShareableCatch } from '@tw/shared';
import { Plane, SmilePlus } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { markChatSeen, reactChat, sendChat, useChat, useChatSeen, useShareableCatches } from '../lib/chat.ts';
import { useReducedMotion } from '../lib/motion.ts';
import { Avatar } from './Avatar.tsx';
import { Button } from './Button.tsx';
import { HEADER_PANEL } from './menu.tsx';
import { PASS_BOTTOM, PASS_FOOT, PASS_TOP, PassField, Perforation } from './Pass.tsx';
import { HereMark } from './HereMark.tsx';
import { TierTag } from './TierTag.tsx';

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

/** "2 h 10 m" until a time. */
const timeLeft = (at: number, now: number) => {
  const mins = Math.max(1, Math.ceil((at - now) / 60_000));
  const h = Math.floor(mins / 60);
  return h ? `${h} h ${mins % 60} m` : `${mins} m`;
};

/**
 * Funny lines to send with a shared plane (2026-12-13, the user picked "Banter" from an options page,
 * "make them really funny"; then "only pop up when youre sending a plane"). The ego line is always in
 * the first four ("add ego to upright position line").
 */
const EGO = 'Please return your ego to the upright position.';
// Sent with your own catch, so every line is you talking about the plane you just caught.
const BANTER = [
  'Caught it with one bar of signal and zero shame.',
  'It flew over my house, so legally it’s mine now.',
  'Pointed my phone at the sky like a lunatic. Worth it.',
  'The pilot waved. I’m choosing to believe that.',
  'Spotted it before I spotted my own car keys.',
  'Ran outside in socks for this one.',
  'Caught it mid-sentence. My friend is still waiting for me to finish.',
  'Add it to the hangar. Rent is free.',
  'It tried to hide behind a cloud. Rookie mistake.',
  'This plane has been successfully collected. Fasten your envy.',
  'Not to brag, but I looked up.',
  'Stopped in the middle of the sidewalk for this. No regrets.',
  'Another one for the hangar. My parking bill is fine, thanks.',
  'I’d like to thank the wind for blowing it my way.',
  'Caught it on the climb. It never stood a chance.',
  'My neck hurts but my collection doesn’t.',
  'Somewhere, another plane spotter just felt a disturbance.',
];

const shuffled = <T,>(list: T[]) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
};

/** A fresh deck of lines with the ego line somewhere in the first four. */
const dealLines = () => {
  const deck = shuffled(BANTER);
  deck.splice(Math.floor(Math.random() * 4), 0, EGO);
  return deck;
};

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/**
 * Header chat (2026-12-13, the user: "a global chat for everyone to talk in but it clears every 6
 * hours"; each message lasts 6 hours since). The bubble shows how many new messages there are in
 * jade, like the alerts count. The panel is a boarding pass like the others: channel, when the
 * oldest message goes, who's talking above the tear line, then the messages, a line to write in, and
 * a plane button to share one of your latest catches.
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

/** A shared catch's photo, with the photographer's credit on it (Planespotters asks for it). */
function ChatPhoto({ photo, alt, className }: { photo: ChatPlane['photo']; alt: string; className: string }) {
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading');
  return (
    <div className={`relative shrink-0 overflow-hidden rounded-[3px] bg-cloud-100 ${className}`}>
      {photo && state !== 'failed' && (
        <img src={photo.url} alt={alt} loading="lazy" className="size-full object-cover" onLoad={() => setState('loaded')} onError={() => setState('failed')} />
      )}
      {photo?.credit && state === 'loaded' && (
        <span className="card-words absolute inset-x-1 bottom-0.5 truncate text-[8px] text-white/90">© {photo.credit}</span>
      )}
    </div>
  );
}

/** A catch in the chat: its photo, then rarity, airline and type. */
function PlaneLine({ plane }: { plane: ChatPlane }) {
  const name = `${plane.airlineName ?? plane.callsign} ${plane.typeName}`;
  return (
    <div className="mt-1.5 flex items-center gap-3">
      <ChatPhoto photo={plane.photo} alt={name} className="aspect-[4/3] w-24" />
      <div className="min-w-0">
        <TierTag tier={plane.tier} />
        <p className="mt-1 truncate text-sm font-semibold leading-tight">{plane.airlineName ?? plane.callsign}</p>
        <p className="truncate text-sm text-ink-muted">{plane.typeName}</p>
      </div>
    </div>
  );
}

const ago = (iso: string, now: number) => {
  const mins = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins} m ago`;
  const h = Math.round(mins / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
};

/**
 * Sharing a plane: your latest catches; tap one, then pick a funny line to go with it (Shuffle for
 * more), or send it with what you typed, or with the server's rarity brag.
 */
function CatchPicker({ onSend, busy, now, draft }: { onSend: (c: ShareableCatch, line?: string) => void; busy: boolean; now: number; draft: string }) {
  const q = useShareableCatches(true);
  const [chosen, setChosen] = useState<ShareableCatch | null>(null);
  const [deck, setDeck] = useState(dealLines);
  const [page, setPage] = useState(0);
  const lines = deck.slice(page * 4, page * 4 + 4);

  if (chosen) {
    return (
      <div className="mb-3">
        <div className="flex items-center gap-3">
          <ChatPhoto photo={chosen.photo} alt="" className="aspect-[4/3] w-14" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold leading-tight">{chosen.airlineName ?? chosen.callsign}</span>
            <span className="block truncate text-sm text-ink-muted">{chosen.typeName}</span>
          </span>
          <TierTag tier={chosen.tier} />
        </div>
        <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">Pick a line to send with it</p>
        <ul className="mt-1">
          {lines.map((line) => (
            <li key={line}>
              <button
                type="button"
                disabled={busy}
                onClick={() => onSend(chosen, line)}
                className="group/item flex w-full items-baseline gap-2 border-b border-cloud-100 py-2.5 text-left text-[15px] leading-snug transition-colors last:border-b-0 hover:bg-cloud focus-visible:bg-cloud focus-visible:outline-none disabled:opacity-50"
              >
                <HereMark on={false} className="group-hover/item:visible group-focus-visible/item:visible" />
                {line}
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              const next = page + 1;
              if ((next + 1) * 4 > deck.length) {
                setDeck(shuffled(deck));
                setPage(0);
              } else setPage(next);
            }}
          >
            Shuffle
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setChosen(null)}>
            Back
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => onSend(chosen)}>
            {draft.trim() ? 'Send with my text' : 'Send without a line'}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mb-3">
      <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-ink-faint">Tap a catch to share it</p>
      {q.isLoading && <p className="py-3 text-sm text-ink-muted">Opening your hangar…</p>}
      {q.isError && <p className="py-3 text-sm text-ink-muted">Couldn't load your catches.</p>}
      {q.data?.length === 0 && <p className="py-3 text-sm text-ink-muted">No catches yet. Catch a plane, then show it off here.</p>}
      <ul className="mt-1">
        {q.data?.map((c) => (
          <li key={c.catchId}>
            <button
              type="button"
              disabled={busy}
              onClick={() => setChosen(c)}
              className="group/item flex w-full items-center gap-3 border-b border-cloud-100 py-2 text-left transition-colors last:border-b-0 hover:bg-cloud focus-visible:bg-cloud focus-visible:outline-none disabled:opacity-50"
            >
              <ChatPhoto photo={c.photo} alt="" className="aspect-[4/3] w-14" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold leading-tight">{c.airlineName ?? c.callsign}</span>
                <span className="block truncate text-sm text-ink-muted">{c.typeName}</span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <TierTag tier={c.tier} />
                <span className="tabular font-mono text-[10px] uppercase text-ink-faint">{ago(c.caughtAt, now)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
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
  const [picking, setPicking] = useState(false);
  /** The message whose reaction picker is open. */
  const [reacting, setReacting] = useState<number | null>(null);
  const qc = useQueryClient();
  const react = async (id: number, emoji: ChatReactionEmoji) => {
    setReacting(null);
    setError(await reactChat(qc, id, emoji));
  };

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

  const send = async (catchId?: number, quick?: string) => {
    const text = quick ?? draft.trim();
    if ((!text && !catchId) || sending) return;
    setSending(true);
    const err = await sendChat(text, catchId);
    setSending(false);
    setError(err);
    if (!err) {
      if (!quick) setDraft('');
      setPicking(false);
      onSent();
    }
    if (window.matchMedia('(pointer: fine)').matches) inputRef.current?.focus();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void send();
  };

  const left = CHAT_MAX_LENGTH - draft.length;
  // Each message lasts 6 hours, so the oldest one is the next to go.
  const oldest = messages[0];

  return (
    <div data-panel role="dialog" aria-label="Chat with everyone" className={`${HEADER_PANEL} sm:w-[380px]`}>
      <dl className={PASS_TOP}>
        <PassField label="Channel">Everyone</PassField>
        <PassField label="Next to go">{oldest ? `in ${timeLeft(Date.parse(oldest.at) + CHAT_TTL_MS, now)}` : '—'}</PassField>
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
                <li key={m.id} className={same ? 'pt-1' : 'pt-3 first:pt-1'}>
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
                  <div className="pl-[30px]">
                    <p className="break-words text-[15px] leading-snug">{m.text}</p>
                    {m.plane && <PlaneLine plane={m.plane} />}
                    <Reactions message={m} open={reacting === m.id} onOpen={(o) => setReacting(o ? m.id : null)} onReact={(e) => void react(m.id, e)} />
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
        <form onSubmit={submit} className="border-t border-cloud-200 px-3 py-3">
          {picking && <CatchPicker onSend={(c, line) => void send(c.catchId, line)} busy={sending} now={now} draft={draft} />}
          <div className="flex gap-2">
            <Button
              variant={picking ? 'dark' : 'secondary'}
              icon={Plane}
              onClick={() => setPicking((v) => !v)}
              aria-label="Share a catch"
              aria-expanded={picking}
              className="!px-2.5"
            />
            <label htmlFor="chat-input" className="sr-only">
              Message everyone
            </label>
            <input
              ref={inputRef}
              id="chat-input"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={CHAT_MAX_LENGTH}
              placeholder={picking ? 'Add a line (optional)' : 'Message everyone'}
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
        <p className={PASS_FOOT}>Public · each message lasts 6 hours</p>
      </div>
    </div>
  );
}

/**
 * Reactions under a message (2026-12-13, the user: "add reactions in the chat, like emojis to other
 * peoples chats"): the ones used, with counts (yours outlined in jade; tap to take it back), and on
 * someone else's message a faint smiley that opens the six to pick from. Your own messages show
 * their reactions but can't be reacted to.
 */
function Reactions({ message: m, open, onOpen, onReact }: { message: ChatMessage; open: boolean; onOpen: (open: boolean) => void; onReact: (e: ChatReactionEmoji) => void }) {
  const reactions = m.reactions ?? [];
  if (m.mine && reactions.length === 0) return null;
  return (
    <div className="mt-1">
      <div className="flex flex-wrap items-center gap-1">
        {reactions.map((r) => (
          <button
            key={r.emoji}
            type="button"
            disabled={m.mine}
            onClick={() => onReact(r.emoji)}
            aria-pressed={r.mine}
            aria-label={`${r.emoji} ${r.count}${r.mine ? ', yours. Tap to take it back' : ''}`}
            className={`flex h-8 min-w-[44px] items-center justify-center gap-1 rounded-[3px] px-1.5 text-sm ring-1 ring-inset transition-colors disabled:cursor-default ${
              r.mine ? 'bg-jade/10 ring-jade' : 'bg-white ring-cloud-300 enabled:hover:ring-ink'
            }`}
          >
            <span aria-hidden>{r.emoji}</span>
            <span className="tabular font-mono text-[11px] text-ink-muted">{r.count}</span>
          </button>
        ))}
        {!m.mine && (
          <button
            type="button"
            onClick={() => onOpen(!open)}
            aria-label="React"
            aria-expanded={open}
            className={`flex size-8 items-center justify-center rounded-[3px] transition-colors ${open ? 'text-ink ring-1 ring-inset ring-ink' : 'text-ink-faint hover:text-ink'}`}
          >
            <SmilePlus size={16} aria-hidden />
          </button>
        )}
      </div>
      {open && (
        <div role="group" aria-label="Pick a reaction" className="mt-1 flex w-fit gap-0.5 rounded-[3px] bg-white p-0.5 ring-1 ring-inset ring-cloud-300">
          {CHAT_REACTIONS.map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => onReact(e)}
              aria-label={`React ${e}`}
              className="flex size-9 items-center justify-center rounded-[3px] text-lg transition-transform hover:bg-cloud-100 active:scale-90"
            >
              {e}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
