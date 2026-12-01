import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useMessages } from '../../context/MessagesContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { fileProblem, acceptFor } from '../../lib/media';
import { supabase } from '../../lib/supabase';
import {
  MESSAGE_LIMIT,
  blockUser,
  clearConversation,
  deleteMessage,
  editMessage,
  fetchMessages,
  fetchOtherLastRead,
  markConversationRead,
  mergeMessage,
  sendMessage,
  setConversationMuted,
  signChatImages,
  unblockUser,
  uploadChatImage,
} from '../../services/messages';
import type { ChatMessage, ConversationSummary } from '../../types/models';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { EmojiPicker } from './EmojiPicker';

const GROUP_GAP_MS = 5 * 60 * 1000;

function dayLabel(iso: string) {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

interface ChatViewProps {
  conversationId: string;
  summary: ConversationSummary | undefined;
  onBack: () => void;
}

export function ChatView({ conversationId, summary, onBack }: ChatViewProps) {
  const { user } = useAuth();
  const me = user?.id ?? '';
  const { toast } = useToast();
  const navigate = useNavigate();
  const { live, refresh, onMessage, onMember } = useMessages();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [hasMore, setHasMore] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [otherLastRead, setOtherLastRead] = useState<string | null>(summary?.otherLastRead ?? null);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [headerMenu, setHeaderMenu] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [viewer, setViewer] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | { kind: 'delete-message'; message: ChatMessage } | { kind: 'clear' } | { kind: 'block' }>(null);
  const [blockedByMe, setBlockedByMe] = useState(summary?.blockedByMe ?? false);
  const [muted, setMuted] = useState(summary?.muted ?? false);

  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const stickToBottom = useRef(true);
  const typingTimer = useRef<number>();
  const lastTypingSent = useRef(0);
  const typingChannel = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const readTimer = useRef<number>();

  const other = summary?.other;

  useEffect(() => {
    if (!menuFor && !headerMenu) return;
    const close = () => {
      setMenuFor(null);
      setHeaderMenu(false);
    };
    const onPointer = (event: PointerEvent) => {
      if (!(event.target as HTMLElement).closest('[data-menu-root]')) close();
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuFor, headerMenu]);

  useEffect(() => {
    setBlockedByMe(summary?.blockedByMe ?? false);
    setMuted(summary?.muted ?? false);
    if (summary?.otherLastRead) setOtherLastRead((current) => (current && Date.parse(current) > Date.parse(summary.otherLastRead!) ? current : summary.otherLastRead));
  }, [summary?.blockedByMe, summary?.muted, summary?.otherLastRead]);

  const markRead = useCallback(() => {
    window.clearTimeout(readTimer.current);
    readTimer.current = window.setTimeout(() => {
      if (document.visibilityState !== 'visible') return;
      markConversationRead(conversationId).then(refresh).catch(() => undefined);
    }, 400);
  }, [conversationId, refresh]);

  // Load the latest page, the other person's "read up to" time, and mark as read.
  useEffect(() => {
    let active = true;
    setStatus('loading');
    setMessages([]);
    setEditing(null);
    setText('');
    setImage(null);
    stickToBottom.current = true;
    Promise.all([fetchMessages(conversationId), fetchOtherLastRead(conversationId, me)])
      .then(([page, lastRead]) => {
        if (!active) return;
        setMessages(page.messages);
        setHasMore(page.hasMore);
        setOtherLastRead(lastRead);
        setStatus('ready');
        markRead();
      })
      .catch(() => active && setStatus('error'));
    return () => {
      active = false;
    };
  }, [conversationId, me, markRead]);

  // Live: new messages, edits and deletions for this conversation; "Seen" updates.
  useEffect(
    () =>
      onMessage(async (_event, row) => {
        if (row.conversation_id !== conversationId) return;
        const [message] = await signChatImages([row]);
        setMessages((list) => mergeMessage(list, message));
        if (row.sender_id !== me) {
          setTyping(false);
          markRead();
        }
      }),
    [conversationId, me, onMessage, markRead],
  );
  useEffect(
    () =>
      onMember((row) => {
        if (row.conversation_id === conversationId && row.user_id !== me) setOtherLastRead(row.last_read_at);
      }),
    [conversationId, me, onMember],
  );

  // Safety net while realtime is down: check for new messages every few seconds.
  useEffect(() => {
    if (live || status !== 'ready') return;
    const timer = window.setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const [page, lastRead] = await Promise.all([fetchMessages(conversationId), fetchOtherLastRead(conversationId, me)]);
        setMessages((list) => page.messages.reduce((acc, message) => mergeMessage(acc, message), list));
        setOtherLastRead(lastRead);
      } catch {
        /* try again next tick */
      }
    }, 6000);
    return () => window.clearInterval(timer);
  }, [live, status, conversationId, me]);

  // "Typing…" over a realtime broadcast channel (nothing is stored).
  useEffect(() => {
    const channel = supabase.channel(`typing-${conversationId}`, { config: { broadcast: { self: false } } });
    channel
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if ((payload as { user?: string })?.user === me) return;
        setTyping(true);
        window.clearTimeout(typingTimer.current);
        typingTimer.current = window.setTimeout(() => setTyping(false), 4000);
      })
      .subscribe();
    typingChannel.current = channel;
    return () => {
      window.clearTimeout(typingTimer.current);
      setTyping(false);
      typingChannel.current = null;
      void supabase.removeChannel(channel);
    };
  }, [conversationId, me]);

  function announceTyping() {
    const now = Date.now();
    if (now - lastTypingSent.current < 2500) return;
    lastTypingSent.current = now;
    void typingChannel.current?.send({ type: 'broadcast', event: 'typing', payload: { user: me } });
  }

  // Keep the view pinned to the newest message unless the person scrolled up.
  useLayoutEffect(() => {
    const element = scroller.current;
    if (element && stickToBottom.current) element.scrollTop = element.scrollHeight;
  }, [messages, typing]);

  function onScroll() {
    const element = scroller.current;
    if (!element) return;
    stickToBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
  }

  async function loadEarlier() {
    const oldest = messages.find((message) => !message.status);
    if (!oldest) return;
    const element = scroller.current;
    const before = element ? element.scrollHeight - element.scrollTop : 0;
    setLoadingEarlier(true);
    try {
      const page = await fetchMessages(conversationId, oldest.createdAt);
      stickToBottom.current = false;
      setMessages((list) => page.messages.reduce((acc, message) => mergeMessage(acc, message), list));
      setHasMore(page.hasMore);
      requestAnimationFrame(() => {
        if (element) element.scrollTop = element.scrollHeight - before;
      });
    } catch {
      toast('Earlier messages didn’t load. Try again.');
    } finally {
      setLoadingEarlier(false);
    }
  }

  useEffect(() => {
    if (!image) {
      setImagePreview(null);
      return;
    }
    const url = URL.createObjectURL(image);
    setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  // Grow the input with its text.
  useEffect(() => {
    const element = input.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 140)}px`;
  }, [text]);

  async function deliver(message: ChatMessage) {
    try {
      let path = message.imagePath;
      if (message.localFile && !path) {
        path = await uploadChatImage(conversationId, me, message.localFile);
        setMessages((list) => list.map((item) => (item.clientId === message.clientId ? { ...item, imagePath: path } : item)));
      }
      const saved = await sendMessage(conversationId, message.clientId, message.body, path);
      setMessages((list) => mergeMessage(list, saved));
      refresh();
    } catch (failure) {
      setMessages((list) => list.map((item) => (item.clientId === message.clientId ? { ...item, status: 'failed' } : item)));
      setComposerError(errorMessage(failure, 'Your message didn’t send.'));
    }
  }

  async function submit() {
    const body = text.trim();
    setComposerError(null);
    if (editing) {
      if (!body) return;
      try {
        const saved = await editMessage(editing.id, body);
        setMessages((list) => mergeMessage(list, saved));
        setEditing(null);
        setText('');
      } catch (failure) {
        setComposerError(errorMessage(failure, 'That edit didn’t save.'));
      }
      return;
    }
    if (!body && !image) return;
    const clientId = crypto.randomUUID();
    const pending: ChatMessage = {
      id: `local-${clientId}`,
      conversationId,
      senderId: me,
      clientId,
      body,
      imagePath: null,
      imageUrl: imagePreview,
      createdAt: new Date().toISOString(),
      editedAt: null,
      deletedAt: null,
      status: 'sending',
      localFile: image,
    };
    stickToBottom.current = true;
    setMessages((list) => [...list, pending]);
    setText('');
    setImage(null);
    setEmojiOpen(false);
    input.current?.focus();
    await deliver(pending);
  }

  function retry(message: ChatMessage) {
    setComposerError(null);
    setMessages((list) => list.map((item) => (item.clientId === message.clientId ? { ...item, status: 'sending' } : item)));
    void deliver({ ...message, status: 'sending' });
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    const touch = window.matchMedia('(pointer: coarse)').matches;
    if (event.key === 'Enter' && !event.shiftKey && !touch) {
      event.preventDefault();
      void submit();
    }
    if (event.key === 'Escape' && editing) {
      setEditing(null);
      setText('');
    }
  }

  function pickImage(file: File | null) {
    if (!file) return;
    const problem = fileProblem('chat', file);
    if (problem) {
      setComposerError(problem);
      return;
    }
    setComposerError(null);
    setImage(file);
    input.current?.focus();
  }

  function insertEmoji(emoji: string) {
    const element = input.current;
    const start = element?.selectionStart ?? text.length;
    const end = element?.selectionEnd ?? text.length;
    const next = text.slice(0, start) + emoji + text.slice(end);
    if (next.length > MESSAGE_LIMIT) return;
    setText(next);
    requestAnimationFrame(() => {
      element?.focus();
      element?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  }

  async function runConfirm() {
    if (!confirm) return;
    try {
      if (confirm.kind === 'delete-message') {
        const saved = await deleteMessage(confirm.message.id);
        setMessages((list) => mergeMessage(list, saved));
        refresh();
      } else if (confirm.kind === 'clear') {
        await clearConversation(conversationId);
        refresh();
        toast('Conversation deleted for you');
        navigate('/messages');
      } else if (confirm.kind === 'block' && other) {
        await blockUser(me, other.id);
        setBlockedByMe(true);
        refresh();
        toast(`You blocked ${other.displayName}`);
      }
      setConfirm(null);
    } catch (failure) {
      toast(errorMessage(failure, 'That didn’t work. Try again.'));
    }
  }

  async function toggleMute() {
    setHeaderMenu(false);
    try {
      await setConversationMuted(conversationId, !muted);
      setMuted(!muted);
      refresh();
      toast(muted ? 'Notifications on' : 'Muted. You won’t get notified about this chat.');
    } catch (failure) {
      toast(errorMessage(failure, 'That didn’t work.'));
    }
  }

  async function unblock() {
    if (!other) return;
    try {
      await unblockUser(me, other.id);
      setBlockedByMe(false);
      refresh();
      toast(`${other.displayName} unblocked`);
    } catch (failure) {
      toast(errorMessage(failure, 'That didn’t work.'));
    }
  }

  // The last message I sent that the other person has read → "Seen".
  const seenId = useMemo(() => {
    if (!otherLastRead) return null;
    const mine = messages.filter((message) => message.senderId === me && !message.status && !message.deletedAt);
    const readUntil = Date.parse(otherLastRead);
    const read = mine.filter((message) => Date.parse(message.createdAt) <= readUntil);
    return read.length ? read[read.length - 1].id : null;
  }, [messages, otherLastRead, me]);
  const lastMineId = useMemo(() => [...messages].reverse().find((message) => message.senderId === me)?.id, [messages, me]);

  const menuItem =
    'flex w-full items-center gap-sm px-md py-2.5 text-left font-body text-body-md text-on-surface hover:bg-surface-secondary focus-visible:bg-surface-secondary focus-visible:outline-none';

  return (
    <section aria-label={other ? `Chat with ${other.displayName}` : 'Chat'} className="flex h-full min-h-0 flex-col bg-surface">
      {/* Header */}
      <header className="flex items-center gap-sm border-b border-outline-variant px-sm py-2" style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top, 0px))' }}>
        <button type="button" onClick={onBack} aria-label="Back to messages" className="icon-btn lg:hidden">
          <Icon name="arrow_back" className="text-[22px]" />
        </button>
        {other ? (
          <Link to={`/u/${other.handle}`} className="flex min-w-0 flex-1 items-center gap-sm rounded-md px-xs py-1 hover:bg-surface-secondary">
            <Avatar name={other.displayName} url={other.avatarUrl} className="h-9 w-9" />
            <span className="min-w-0">
              <span className="block truncate font-label text-label-lg text-on-surface">{other.displayName}</span>
              <span className="block truncate font-body text-body-sm text-on-surface-variant" aria-live="polite">
                {typing ? 'Typing…' : `@${other.handle}`}
              </span>
            </span>
          </Link>
        ) : (
          <span className="flex-1" />
        )}
        <div className="relative" data-menu-root>
          <button type="button" onClick={() => setHeaderMenu((value) => !value)} aria-haspopup="menu" aria-expanded={headerMenu} aria-label="Chat options" className="icon-btn">
            <Icon name="more" className="text-[22px]" />
          </button>
          {headerMenu && (
            <div role="menu" aria-label="Chat options" className="absolute right-0 top-full z-20 mt-1 w-56 overflow-hidden rounded-md border border-outline-variant bg-surface py-xs shadow-lg">
              {other && (
                <Link role="menuitem" to={`/u/${other.handle}`} className={menuItem}>
                  <Icon name="person" className="text-[18px]" />
                  View profile
                </Link>
              )}
              <button type="button" role="menuitem" onClick={toggleMute} className={menuItem}>
                <Icon name={muted ? 'notifications' : 'notifications_off'} className="text-[18px]" />
                {muted ? 'Unmute notifications' : 'Mute notifications'}
              </button>
              {blockedByMe ? (
                <button type="button" role="menuitem" onClick={() => { setHeaderMenu(false); void unblock(); }} className={menuItem}>
                  <Icon name="block" className="text-[18px]" />
                  Unblock
                </button>
              ) : (
                <button type="button" role="menuitem" onClick={() => { setHeaderMenu(false); setConfirm({ kind: 'block' }); }} className={`${menuItem} text-error`}>
                  <Icon name="block" className="text-[18px]" />
                  Block
                </button>
              )}
              <button type="button" role="menuitem" onClick={() => { setHeaderMenu(false); setConfirm({ kind: 'clear' }); }} className={`${menuItem} text-error`}>
                <Icon name="delete" className="text-[18px]" />
                Delete conversation
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Messages */}
      <div ref={scroller} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto px-md py-md" role="log" aria-label="Messages" aria-live="polite">
        {status === 'loading' && <p className="py-xl text-center font-body text-body-md text-on-surface-variant">Loading messages…</p>}
        {status === 'error' && <p className="py-xl text-center font-body text-body-md text-error">Messages didn’t load. Check your connection.</p>}
        {status === 'ready' && hasMore && (
          <div className="mb-md flex justify-center">
            <button type="button" onClick={loadEarlier} disabled={loadingEarlier} className="pill-outline py-1.5">
              {loadingEarlier ? 'Loading…' : 'Load earlier messages'}
            </button>
          </div>
        )}
        {status === 'ready' && messages.length === 0 && other && (
          <div className="flex flex-col items-center gap-sm py-xl text-center">
            <Avatar name={other.displayName} url={other.avatarUrl} className="h-16 w-16" textClassName="text-title-lg" />
            <p className="font-title text-title-md text-on-surface">{other.displayName}</p>
            <p className="font-body text-body-md text-on-surface-variant">Say hi 👋 Messages are private between the two of you.</p>
          </div>
        )}
        <ol className="flex flex-col">
          {messages.map((message, index) => {
            const previous = messages[index - 1];
            const next = messages[index + 1];
            const mine = message.senderId === me;
            const newDay = !previous || new Date(previous.createdAt).toDateString() !== new Date(message.createdAt).toDateString();
            const groupedWithNext = next && next.senderId === message.senderId && new Date(next.createdAt).getTime() - new Date(message.createdAt).getTime() < GROUP_GAP_MS;
            const canEdit = mine && !message.status && !message.deletedAt && Boolean(message.body);
            const canDelete = mine && !message.status && !message.deletedAt;
            return (
              <li key={message.clientId + message.senderId} className="flex flex-col">
                {newDay && (
                  <p className="my-md text-center font-label text-label-sm text-on-surface-variant">{dayLabel(message.createdAt)}</p>
                )}
                <div className={`group flex items-end gap-xs ${mine ? 'flex-row-reverse' : ''} ${groupedWithNext ? 'mb-0.5' : 'mb-sm'}`}>
                  <div
                    className={`relative max-w-[78%] overflow-hidden rounded-2xl ${
                      message.deletedAt
                        ? 'border border-outline-variant bg-transparent'
                        : mine
                          ? 'bg-primary text-on-primary'
                          : 'bg-surface-secondary text-on-surface'
                    } ${mine ? 'rounded-br-md' : 'rounded-bl-md'} ${message.status ? 'opacity-70' : ''}`}
                    onContextMenu={(event) => {
                      if (canEdit || canDelete || message.body) {
                        event.preventDefault();
                        setMenuFor(message.clientId);
                      }
                    }}
                  >
                    {message.deletedAt ? (
                      <p className="px-3 py-2 font-body text-body-md italic text-on-surface-variant">Message deleted</p>
                    ) : (
                      <>
                        {(message.imageUrl || message.imagePath) && (
                          <button type="button" onClick={() => message.imageUrl && setViewer(message.imageUrl)} className="block" aria-label="Open photo">
                            {message.imageUrl ? (
                              <img src={message.imageUrl} alt="Photo in chat" className="max-h-72 w-full min-w-[10rem] object-cover" />
                            ) : (
                              <span className="flex h-40 w-56 items-center justify-center bg-black/20 font-body text-body-sm">Photo</span>
                            )}
                          </button>
                        )}
                        {message.body && <p className="whitespace-pre-wrap break-words px-3 py-2 font-body text-body-md">{message.body}</p>}
                      </>
                    )}
                  </div>
                  {!message.status && !message.deletedAt && (
                    <div className="relative" data-menu-root>
                      <button
                        type="button"
                        onClick={() => setMenuFor(menuFor === message.clientId ? null : message.clientId)}
                        aria-label="Message options"
                        aria-haspopup="menu"
                        aria-expanded={menuFor === message.clientId}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full text-on-surface-variant opacity-0 transition-opacity hover:bg-surface-secondary focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary group-hover:opacity-100 aria-expanded:opacity-100 [@media(pointer:coarse)]:opacity-60"
                      >
                        <Icon name="more" className="text-[16px]" />
                      </button>
                      {menuFor === message.clientId && (
                        <div role="menu" aria-label="Message options" className={`absolute bottom-full z-20 mb-1 w-44 overflow-hidden rounded-md border border-outline-variant bg-surface py-xs shadow-lg ${mine ? 'right-0' : 'left-0'}`}>
                          {message.body && (
                            <button
                              type="button"
                              role="menuitem"
                              className={menuItem}
                              onClick={async () => {
                                setMenuFor(null);
                                try {
                                  await navigator.clipboard.writeText(message.body);
                                  toast('Copied');
                                } catch {
                                  toast('Couldn’t copy');
                                }
                              }}
                            >
                              <Icon name="content_copy" className="text-[18px]" />
                              Copy
                            </button>
                          )}
                          {canEdit && (
                            <button
                              type="button"
                              role="menuitem"
                              className={menuItem}
                              onClick={() => {
                                setMenuFor(null);
                                setEditing(message);
                                setText(message.body);
                                setImage(null);
                                requestAnimationFrame(() => input.current?.focus());
                              }}
                            >
                              <Icon name="edit" className="text-[18px]" />
                              Edit
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              role="menuitem"
                              className={`${menuItem} text-error`}
                              onClick={() => {
                                setMenuFor(null);
                                setConfirm({ kind: 'delete-message', message });
                              }}
                            >
                              <Icon name="delete" className="text-[18px]" />
                              Delete for everyone
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                {(!groupedWithNext || message.status || message.id === seenId || (message.editedAt && !message.deletedAt)) && (
                  <p className={`mb-sm -mt-0.5 flex items-center gap-1 font-body text-[11px] text-on-surface-variant ${mine ? 'justify-end' : 'justify-start'}`}>
                    {message.status === 'sending' && 'Sending…'}
                    {message.status === 'failed' && (
                      <>
                        <span className="text-error">Not sent.</span>
                        <button type="button" onClick={() => retry(message)} className="font-label text-error underline">
                          Retry
                        </button>
                      </>
                    )}
                    {!message.status && (
                      <>
                        {clock(message.createdAt)}
                        {message.editedAt && !message.deletedAt && ' · edited'}
                        {message.id === seenId && message.id === lastMineId && (
                          <span className="inline-flex items-center gap-0.5">
                            {' · '}
                            <Icon name="seen" className="text-[13px]" />
                            Seen
                          </span>
                        )}
                      </>
                    )}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
        {typing && (
          <p className="mt-xs font-body text-body-sm text-on-surface-variant" aria-hidden="true">
            {other?.displayName.split(' ')[0]} is typing…
          </p>
        )}
      </div>

      {/* Composer */}
      <div className="border-t border-outline-variant bg-surface px-sm py-2" style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom, 0px))' }}>
        {blockedByMe ? (
          <div className="flex items-center justify-between gap-sm px-xs py-1">
            <p className="font-body text-body-md text-on-surface-variant">You blocked this account.</p>
            <button type="button" onClick={unblock} className="pill-outline py-1.5">
              Unblock
            </button>
          </div>
        ) : (
          <>
            {editing && (
              <div className="mb-1 flex items-center justify-between gap-sm px-xs">
                <p className="font-label text-label-md text-on-surface-variant">Editing message</p>
                <button type="button" onClick={() => { setEditing(null); setText(''); }} className="icon-btn h-7 w-7" aria-label="Cancel editing">
                  <Icon name="close" className="text-[16px]" />
                </button>
              </div>
            )}
            {imagePreview && (
              <div className="relative mb-sm ml-xs inline-block">
                <img src={imagePreview} alt="Photo to send" className="h-24 w-24 rounded-md object-cover" />
                <button
                  type="button"
                  onClick={() => setImage(null)}
                  aria-label="Remove photo"
                  className="absolute -right-2 -top-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-on-primary"
                >
                  <Icon name="close" className="text-[14px]" />
                </button>
              </div>
            )}
            {composerError && (
              <p role="alert" className="mb-1 px-xs font-body text-body-sm text-error">
                {composerError}
              </p>
            )}
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
              className="flex items-end gap-1"
            >
              {!editing && (
                <button type="button" onClick={() => fileInput.current?.click()} aria-label="Attach a photo" className="icon-btn shrink-0">
                  <Icon name="attach" className="text-[22px]" />
                </button>
              )}
              <div className="relative">
                <button type="button" onClick={() => setEmojiOpen((value) => !value)} aria-label="Emoji" aria-expanded={emojiOpen} className="icon-btn shrink-0">
                  <Icon name="emoji" className="text-[22px]" />
                </button>
                {emojiOpen && <EmojiPicker onPick={insertEmoji} onClose={() => setEmojiOpen(false)} />}
              </div>
              <label htmlFor={`message-${conversationId}`} className="sr-only">
                Message
              </label>
              <textarea
                id={`message-${conversationId}`}
                ref={input}
                rows={1}
                value={text}
                maxLength={MESSAGE_LIMIT}
                onChange={(event) => {
                  setText(event.target.value);
                  announceTyping();
                }}
                onKeyDown={onKeyDown}
                placeholder={editing ? 'Edit your message' : 'Message…'}
                className="max-h-36 min-w-0 flex-1 resize-none rounded-2xl border border-outline-variant bg-surface-secondary px-md py-2 font-body text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:bg-surface focus:outline-none focus:ring-0"
              />
              <button
                type="submit"
                disabled={!text.trim() && !image}
                aria-label={editing ? 'Save edit' : 'Send message'}
                className="mb-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-30"
              >
                <Icon name={editing ? 'check' : 'arrow_upward'} className="text-[18px]" />
              </button>
            </form>
            <input
              ref={fileInput}
              type="file"
              accept={acceptFor('chat')}
              className="hidden"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => {
                pickImage(event.target.files?.[0] ?? null);
                event.target.value = '';
              }}
            />
          </>
        )}
      </div>

      <Modal open={Boolean(viewer)} onClose={() => setViewer(null)} title="Photo" size="lg">
        {viewer && <img src={viewer} alt="Photo in chat, full size" className="mx-auto max-h-[75vh] w-auto rounded-md object-contain" />}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.kind === 'delete-message' ? 'Delete for everyone?' : confirm?.kind === 'clear' ? 'Delete this conversation?' : `Block ${other?.displayName ?? 'this account'}?`}
        message={
          confirm?.kind === 'delete-message'
            ? 'The message will be removed for both of you.'
            : confirm?.kind === 'clear'
              ? 'The chat history is removed for you only. The other person still has it.'
              : 'You won’t be able to message each other until you unblock.'
        }
        confirmLabel={confirm?.kind === 'block' ? 'Block' : 'Delete'}
        danger
        onConfirm={runConfirm}
        onClose={() => setConfirm(null)}
      />
    </section>
  );
}
