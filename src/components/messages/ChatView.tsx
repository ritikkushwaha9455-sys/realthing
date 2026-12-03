import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useOptionalCalls } from '../../context/CallContext';
import { useMessages } from '../../context/MessagesContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { acceptFor, fileProblem } from '../../lib/media';
import { supabase } from '../../lib/supabase';
import { uuid } from '../../lib/uuid';
import {
  EDIT_WINDOW_MINUTES,
  MESSAGE_LIMIT,
  blockUser,
  chatError,
  clearConversation,
  editMessage,
  fetchMessage,
  fetchMessages,
  fetchReceipt,
  hideMessage,
  markConversationRead,
  mergeMessage,
  sendMessage,
  setConversationMuted,
  signChatImages,
  unblockUser,
  unsendMessage,
  uploadChatImage,
} from '../../services/messages';
import type { ChatMessage, ChatReceipt, ConversationSummary } from '../../types/models';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { EmojiPicker } from './EmojiPicker';
import { MessageReportDialog } from './MessageReportDialog';
import { UserName } from '../ui/UserName';

const GROUP_GAP_MS = 5 * 60 * 1000;
const LONG_PRESS_MS = 450;
const time = (iso: string | null | undefined) => (iso ? Date.parse(iso) || 0 : 0);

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
const withinEditWindow = (message: ChatMessage) => Date.now() - time(message.createdAt) < EDIT_WINDOW_MINUTES * 60 * 1000;

function snippet(message: ChatMessage | null | undefined) {
  if (!message) return 'Original message unavailable';
  if (message.deletedAt) return 'Message unsent';
  if (message.body) return message.body.length > 90 ? `${message.body.slice(0, 90)}…` : message.body;
  if (message.imagePath || message.imageUrl) return 'Photo';
  return '';
}

type Confirm = null | { kind: 'unsend'; message: ChatMessage } | { kind: 'hide'; message: ChatMessage } | { kind: 'clear' } | { kind: 'block' };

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
  const { live, refresh, onMessage, onReceipt, onHidden } = useMessages();
  const other = summary?.other;
  const calls = useOptionalCalls();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [hasMore, setHasMore] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [receipt, setReceipt] = useState<ChatReceipt>({ deliveredUpTo: null, seenUpTo: null });
  const [replyCache, setReplyCache] = useState<Record<string, ChatMessage | null>>({});
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [menuDown, setMenuDown] = useState(false);
  const [headerMenu, setHeaderMenu] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [viewer, setViewer] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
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
  const pressTimer = useRef<number>();
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  useEffect(() => {
    setBlockedByMe(summary?.blockedByMe ?? false);
    setMuted(summary?.muted ?? false);
  }, [summary?.blockedByMe, summary?.muted]);

  // Close menus on outside click or Esc.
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

  /**
   * Mark as read only while this chat is actually on screen (tab visible and focused),
   * and only up to the newest message that is displayed.
   */
  const markRead = useCallback(() => {
    window.clearTimeout(readTimer.current);
    readTimer.current = window.setTimeout(() => {
      if (document.visibilityState !== 'visible' || !document.hasFocus()) return;
      const newest = [...messagesRef.current].reverse().find((message) => !message.status);
      if (!newest) return;
      markConversationRead(conversationId, newest.createdAt).then(refresh).catch(() => undefined);
    }, 500);
  }, [conversationId, refresh]);

  useEffect(() => {
    const onActive = () => markRead();
    window.addEventListener('focus', onActive);
    document.addEventListener('visibilitychange', onActive);
    return () => {
      window.removeEventListener('focus', onActive);
      document.removeEventListener('visibilitychange', onActive);
    };
  }, [markRead]);

  // Load the latest page.
  useEffect(() => {
    let active = true;
    setStatus('loading');
    setMessages([]);
    setEditing(null);
    setReplyTo(null);
    setText('');
    setImage(null);
    stickToBottom.current = true;
    fetchMessages(conversationId)
      .then((page) => {
        if (!active) return;
        setMessages(page.messages);
        setHasMore(page.hasMore);
        setStatus('ready');
      })
      .catch(() => active && setStatus('error'));
    return () => {
      active = false;
    };
  }, [conversationId]);

  useEffect(() => {
    if (status === 'ready') markRead();
  }, [status, markRead]);

  // The other person's Delivered / Seen position.
  const otherId = other?.id;
  useEffect(() => {
    if (!otherId) return;
    let active = true;
    fetchReceipt(conversationId, otherId)
      .then((next) => active && setReceipt(next))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [conversationId, otherId]);

  // Live updates: new/edited/unsent messages, receipts, and messages hidden on another device.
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
      onReceipt((row) => {
        if (row.conversation_id !== conversationId || row.user_id === me) return;
        setReceipt({ deliveredUpTo: row.delivered_up_to, seenUpTo: row.seen_up_to });
      }),
    [conversationId, me, onReceipt],
  );
  useEffect(
    () =>
      onHidden((row) => {
        if (row.user_id === me) setMessages((list) => list.filter((message) => message.id !== row.message_id));
      }),
    [me, onHidden],
  );

  // Safety net while realtime is down.
  useEffect(() => {
    if (live || status !== 'ready') return;
    const timer = window.setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const page = await fetchMessages(conversationId);
        setMessages((list) => {
          const confirmedIds = new Set(page.messages.map((message) => message.id));
          const oldest = page.messages[0];
          // Drop confirmed messages that disappeared (hidden elsewhere) within the refreshed window.
          const kept = list.filter((message) => message.status || confirmedIds.has(message.id) || (oldest && time(message.createdAt) < time(oldest.createdAt)));
          return page.messages.reduce((acc, message) => mergeMessage(acc, message), kept);
        });
        if (otherId) setReceipt(await fetchReceipt(conversationId, otherId));
        markRead();
      } catch {
        /* try again next tick */
      }
    }, 6000);
    return () => window.clearInterval(timer);
  }, [live, status, conversationId, otherId, markRead]);

  // "Typing…" over a realtime broadcast (nothing is stored).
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

  // Previews for replies whose original isn't on screen.
  useEffect(() => {
    const loaded = new Set(messages.map((message) => message.id));
    const missing = [...new Set(messages.map((message) => message.replyToId).filter((id): id is string => Boolean(id) && !loaded.has(id!) && !(id! in replyCache)))];
    if (!missing.length) return;
    let active = true;
    Promise.all(missing.map((id) => fetchMessage(id).catch(() => null))).then((found) => {
      if (!active) return;
      setReplyCache((cache) => ({ ...cache, ...Object.fromEntries(missing.map((id, index) => [id, found[index]])) }));
    });
    return () => {
      active = false;
    };
  }, [messages, replyCache]);

  const byId = useMemo(() => new Map(messages.map((message) => [message.id, message])), [messages]);
  const original = (id: string | null) => (id ? byId.get(id) ?? replyCache[id] ?? null : null);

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

  function jumpTo(id: string) {
    const target = document.getElementById(`msg-${id}`);
    if (!target) {
      toast(hasMore ? 'That message is further up. Tap “Load earlier messages”.' : 'That message isn’t available.');
      return;
    }
    stickToBottom.current = false;
    target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setHighlight(id);
    window.setTimeout(() => setHighlight((current) => (current === id ? null : current)), 1600);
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
      const saved = await sendMessage(conversationId, message.clientId, message.body, path, message.replyToId);
      setMessages((list) => mergeMessage(list, saved));
      refresh();
    } catch (failure) {
      setMessages((list) => list.map((item) => (item.clientId === message.clientId ? { ...item, status: 'failed' } : item)));
      setComposerError(chatError(failure, 'Your message didn’t send.'));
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
        setComposerError(chatError(failure, 'That edit didn’t save.'));
      }
      return;
    }
    if (!body && !image) return;
    const clientId = uuid();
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
      replyToId: replyTo?.id ?? null,
      status: 'sending',
      localFile: image,
    };
    stickToBottom.current = true;
    setMessages((list) => [...list, pending]);
    setText('');
    setImage(null);
    setReplyTo(null);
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
    if (event.key === 'Escape') {
      if (editing) {
        setEditing(null);
        setText('');
      }
      setReplyTo(null);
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
      if (confirm.kind === 'unsend') {
        const saved = await unsendMessage(confirm.message);
        setMessages((list) => mergeMessage(list, saved));
        refresh();
        toast('Message unsent');
      } else if (confirm.kind === 'hide') {
        await hideMessage(confirm.message.id);
        setMessages((list) => list.filter((message) => message.id !== confirm.message.id));
        refresh();
        toast('Deleted for you');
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
      toast(chatError(failure, 'That didn’t work. Try again.'));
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

  /** Open a message's menu below it when there isn't room above (e.g. the first message under the header). */
  function openMenu(clientId: string, anchor: Element | null) {
    const box = scroller.current?.getBoundingClientRect();
    const rect = anchor?.getBoundingClientRect();
    setMenuDown(Boolean(box && rect && rect.top - box.top < 280));
    setMenuFor(clientId);
  }

  function startReply(message: ChatMessage) {
    setMenuFor(null);
    setEditing(null);
    setReplyTo(message);
    requestAnimationFrame(() => input.current?.focus());
  }

  // Long-press on touch screens opens the message menu.
  const pressHandlers = (message: ChatMessage) => ({
    onTouchStart: (event: React.TouchEvent) => {
      const anchor = event.currentTarget;
      window.clearTimeout(pressTimer.current);
      pressTimer.current = window.setTimeout(() => {
        navigator.vibrate?.(10);
        openMenu(message.clientId, anchor);
      }, LONG_PRESS_MS);
    },
    onTouchEnd: () => window.clearTimeout(pressTimer.current),
    onTouchMove: () => window.clearTimeout(pressTimer.current),
    onContextMenu: (event: React.MouseEvent) => {
      event.preventDefault();
      openMenu(message.clientId, event.currentTarget);
    },
  });

  // Delivery status is shown only under my latest message (plus any failed ones).
  const latestMine = useMemo(() => [...messages].reverse().find((message) => message.senderId === me && !message.deletedAt && !message.call), [messages, me]);
  function statusFor(message: ChatMessage) {
    if (message.status === 'sending') return { icon: 'schedule', label: 'Sending…' };
    if (message.status === 'failed') return null;
    if (time(receipt.seenUpTo) >= time(message.createdAt)) return { icon: null, label: 'Seen' };
    if (time(receipt.deliveredUpTo) >= time(message.createdAt)) return { icon: 'delivered', label: 'Delivered' };
    return { icon: 'check', label: 'Sent' };
  }

  const menuItem =
    'flex w-full items-center gap-sm px-md py-2.5 text-left font-body text-body-md text-on-surface hover:bg-surface-secondary focus-visible:bg-surface-secondary focus-visible:outline-none';
  const otherFirst = other?.displayName.split(' ')[0] ?? 'them';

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
              <span className="flex items-center gap-1 font-label text-label-lg text-on-surface">
                <span className="truncate">{other.displayName}</span>
              </span>
              <span className="block truncate font-body text-body-sm text-on-surface-variant" aria-live="polite">
                {typing ? 'Typing…' : <UserName user={other} badgeClassName="h-[13px] w-[13px]" />}
              </span>
            </span>
          </Link>
        ) : (
          <span className="flex-1" />
        )}
        {other && calls && !blockedByMe && (
          <>
            <button type="button" onClick={() => void calls.start(conversationId, other, 'voice')} aria-label={`Voice call @${other.handle}`} className="icon-btn" disabled={Boolean(calls.active)}>
              <Icon name="phone" className="text-[21px]" />
            </button>
            <button type="button" onClick={() => void calls.start(conversationId, other, 'video')} aria-label={`Video call @${other.handle}`} className="icon-btn" disabled={Boolean(calls.active)}>
              <Icon name="video_call" className="text-[22px]" />
            </button>
          </>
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
            <p className="font-title text-title-md text-on-surface">
              <UserName user={other} />
            </p>
            <p className="font-body text-body-md text-on-surface-variant">Say hi 👋 Messages are private between the two of you.</p>
          </div>
        )}
        <ol className="flex flex-col">
          {messages.map((message, index) => {
            const previous = messages[index - 1];
            const next = messages[index + 1];
            const mine = message.senderId === me;
            const newDay = !previous || new Date(previous.createdAt).toDateString() !== new Date(message.createdAt).toDateString();
            const groupedWithNext = next && next.senderId === message.senderId && time(next.createdAt) - time(message.createdAt) < GROUP_GAP_MS;
            const confirmed = !message.status;
            const unsent = Boolean(message.deletedAt);
            const canEdit = mine && confirmed && !unsent && Boolean(message.body) && withinEditWindow(message);
            const replied = message.replyToId ? original(message.replyToId) : null;
            const delivery = mine && message.id === latestMine?.id ? statusFor(message) : null;
            const showMeta = !groupedWithNext || Boolean(message.status) || Boolean(delivery) || (Boolean(message.editedAt) && !unsent);
            if (message.call) {
              const call = message.call;
              const missedForMe = !mine && call.status === 'missed';
              const text =
                call.status === 'missed'
                  ? mine
                    ? `${call.kind === 'video' ? 'Video' : 'Voice'} call · No answer`
                    : `Missed ${call.kind} call`
                  : call.status === 'declined'
                    ? mine
                      ? `${call.kind === 'video' ? 'Video' : 'Voice'} call declined`
                      : `You declined a ${call.kind} call`
                    : message.body;
              return (
                <li key={message.clientId + message.senderId} id={`msg-${message.id}`} className="flex flex-col" data-call-line={call.status}>
                  {newDay && <p className="my-md text-center font-label text-label-sm text-on-surface-variant">{dayLabel(message.createdAt)}</p>}
                  <div className="my-1.5 flex justify-center">
                    <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-outline-variant bg-surface-secondary py-1.5 pl-3 pr-1.5 font-body text-body-sm text-on-surface">
                      <Icon name={missedForMe ? 'phone_missed' : call.kind === 'video' ? 'video_call' : 'phone'} className={`shrink-0 text-[16px] ${missedForMe ? 'text-error' : 'text-on-surface-variant'}`} />
                      <span className={`truncate ${missedForMe ? 'font-semibold text-error' : ''}`}>{text}</span>
                      <span className="shrink-0 text-on-surface-variant">{clock(message.createdAt)}</span>
                      {other && calls && !blockedByMe && (
                        <button
                          type="button"
                          onClick={() => void calls.start(conversationId, other, call.kind)}
                          disabled={Boolean(calls.active)}
                          className="shrink-0 rounded-full px-2.5 py-1 font-label text-label-sm text-primary hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          aria-label={`Call @${other.handle} back (${call.kind})`}
                        >
                          Call back
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            }
            return (
              <li key={message.clientId + message.senderId} id={confirmed ? `msg-${message.id}` : undefined} className="flex flex-col">
                {newDay && <p className="my-md text-center font-label text-label-sm text-on-surface-variant">{dayLabel(message.createdAt)}</p>}
                <div className={`group flex items-end gap-xs ${mine ? 'flex-row-reverse' : ''} ${showMeta ? 'mb-0.5' : 'mb-0.5'}`}>
                  <div className={`flex max-w-[78%] flex-col ${mine ? 'items-end' : 'items-start'}`}>
                    {message.replyToId && !unsent && (
                      <button
                        type="button"
                        onClick={() => jumpTo(message.replyToId!)}
                        className={`mb-0.5 max-w-full truncate rounded-xl border-l-2 border-outline bg-surface-secondary px-3 py-1.5 text-left font-body text-body-sm text-on-surface-variant hover:text-on-surface ${mine ? 'rounded-br-sm' : 'rounded-bl-sm'}`}
                        aria-label={`Replying to: ${snippet(replied)}. Go to message`}
                      >
                        <span className="font-label text-label-sm">{replied?.senderId === me ? 'You' : replied ? otherFirst : ''}</span>
                        {replied ? ' · ' : ''}
                        {snippet(replied)}
                      </button>
                    )}
                    <div
                      className={`relative max-w-full select-text overflow-hidden rounded-2xl transition-shadow ${
                        unsent ? 'border border-outline-variant bg-transparent' : mine ? 'bg-primary text-on-primary' : 'bg-surface-secondary text-on-surface'
                      } ${mine ? 'rounded-br-md' : 'rounded-bl-md'} ${message.status ? 'opacity-70' : ''} ${highlight === message.id ? 'ring-2 ring-primary ring-offset-2 ring-offset-surface' : ''}`}
                      {...(confirmed && !unsent ? pressHandlers(message) : {})}
                    >
                      {unsent ? (
                        <p className="px-3 py-2 font-body text-body-md italic text-on-surface-variant">{mine ? 'You unsent a message' : 'This message was unsent'}</p>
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
                  </div>
                  {confirmed && !unsent && (
                    <div className="relative" data-menu-root>
                      <button
                        type="button"
                        onClick={(event) => (menuFor === message.clientId ? setMenuFor(null) : openMenu(message.clientId, event.currentTarget))}
                        aria-label="Message options"
                        aria-haspopup="menu"
                        aria-expanded={menuFor === message.clientId}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full text-on-surface-variant opacity-0 transition-opacity hover:bg-surface-secondary focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary group-hover:opacity-100 aria-expanded:opacity-100 [@media(pointer:coarse)]:hidden"
                      >
                        <Icon name="more" className="text-[16px]" />
                      </button>
                      {menuFor === message.clientId && (
                        <div role="menu" aria-label="Message options" className={`absolute z-20 w-48 overflow-hidden rounded-md border border-outline-variant bg-surface py-xs shadow-lg ${menuDown ? 'top-full mt-1' : 'bottom-full mb-1'} ${mine ? 'right-0' : 'left-0'}`}>
                          <button type="button" role="menuitem" className={menuItem} onClick={() => startReply(message)}>
                            <Icon name="reply" className="text-[18px]" />
                            Reply
                          </button>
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
                                setReplyTo(null);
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
                          {mine && (
                            <button type="button" role="menuitem" className={`${menuItem} text-error`} onClick={() => { setMenuFor(null); setConfirm({ kind: 'unsend', message }); }}>
                              <Icon name="unsend" className="text-[18px]" />
                              Unsend
                            </button>
                          )}
                          <button type="button" role="menuitem" className={menuItem} onClick={() => { setMenuFor(null); setConfirm({ kind: 'hide', message }); }}>
                            <Icon name="delete" className="text-[18px]" />
                            Delete for me
                          </button>
                          {!mine && (
                            <button type="button" role="menuitem" className={`${menuItem} text-error`} onClick={() => { setMenuFor(null); setReporting(message.id); }}>
                              <Icon name="flag" className="text-[18px]" />
                              Report
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                {showMeta && (
                  <p className={`mb-sm flex items-center gap-1 font-body text-[11px] text-on-surface-variant ${mine ? 'justify-end' : 'justify-start'}`}>
                    {message.status === 'failed' ? (
                      <>
                        <Icon name="error" className="text-[13px] text-error" />
                        <span className="text-error">Not sent.</span>
                        <button type="button" onClick={() => retry(message)} className="font-label text-error underline">
                          Retry
                        </button>
                      </>
                    ) : message.status === 'sending' ? (
                      <>
                        <Icon name="schedule" className="animate-pulse text-[13px]" />
                        Sending…
                      </>
                    ) : (
                      <>
                        {clock(message.createdAt)}
                        {message.editedAt && !unsent && ' · Edited'}
                        {delivery && (
                          <span className="inline-flex items-center gap-0.5" aria-label={`Status: ${delivery.label}`}>
                            {' · '}
                            {delivery.icon && <Icon name={delivery.icon} className="text-[13px]" />}
                            {delivery.label}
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
            {otherFirst} is typing…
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
            {(editing || replyTo) && (
              <div className="mb-1 flex items-center justify-between gap-sm rounded-md bg-surface-secondary px-sm py-1.5">
                <p className="min-w-0 truncate font-body text-body-sm text-on-surface-variant">
                  <span className="font-label text-label-md text-on-surface">
                    {editing ? 'Editing message' : `Replying to ${replyTo?.senderId === me ? 'yourself' : otherFirst}`}
                  </span>
                  {replyTo && ` · ${snippet(replyTo)}`}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    if (editing) setText('');
                    setEditing(null);
                    setReplyTo(null);
                  }}
                  className="icon-btn h-7 w-7 shrink-0"
                  aria-label={editing ? 'Cancel editing' : 'Cancel reply'}
                >
                  <Icon name="close" className="text-[16px]" />
                </button>
              </div>
            )}
            {imagePreview && (
              <div className="relative mb-sm ml-xs inline-block">
                <img src={imagePreview} alt="Photo to send" className="h-24 w-24 rounded-md object-cover" />
                <button type="button" onClick={() => setImage(null)} aria-label="Remove photo" className="absolute -right-2 -top-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary text-on-primary">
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
        title={
          confirm?.kind === 'unsend'
            ? 'Unsend this message?'
            : confirm?.kind === 'hide'
              ? 'Delete for you?'
              : confirm?.kind === 'clear'
                ? 'Delete this conversation?'
                : `Block ${other?.displayName ?? 'this account'}?`
        }
        message={
          confirm?.kind === 'unsend'
            ? 'It will be removed for everyone in this chat. People may have already seen or copied it.'
            : confirm?.kind === 'hide'
              ? 'It disappears from your chat only. The other person still has it.'
              : confirm?.kind === 'clear'
                ? 'The chat history is removed for you only. The other person still has it.'
                : 'You won’t be able to message each other until you unblock.'
        }
        confirmLabel={confirm?.kind === 'unsend' ? 'Unsend' : confirm?.kind === 'block' ? 'Block' : 'Delete'}
        danger
        onConfirm={runConfirm}
        onClose={() => setConfirm(null)}
      />
      <MessageReportDialog messageId={reporting} onClose={() => setReporting(null)} />
    </section>
  );
}
