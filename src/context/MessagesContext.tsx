import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import { ackDelivered, isChatNotSetUp, listConversations, type MessageRow } from '../services/messages';
import type { ConversationSummary } from '../types/models';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

export interface ReceiptRow {
  conversation_id: string;
  user_id: string;
  delivered_up_to: string | null;
  seen_up_to: string | null;
}
type MessageListener = (event: 'INSERT' | 'UPDATE', row: MessageRow) => void;
type ReceiptListener = (row: ReceiptRow) => void;
type HiddenListener = (row: { message_id: string; user_id: string }) => void;

interface MessagesContextValue {
  conversations: ConversationSummary[];
  status: 'idle' | 'loading' | 'ready' | 'error' | 'unavailable';
  unread: number;
  /** Realtime is connected; when false the app polls instead. */
  live: boolean;
  refresh: () => void;
  onMessage: (listener: MessageListener) => () => void;
  onReceipt: (listener: ReceiptListener) => () => void;
  onHidden: (listener: HiddenListener) => () => void;
}

const MessagesContext = createContext<MessagesContextValue | null>(null);

/** Inbox data, the unread badge, "Delivered" acknowledgements and one live connection for the whole app. */
export function MessagesProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const userId = user?.id ?? null;
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [status, setStatus] = useState<MessagesContextValue['status']>('idle');
  const [live, setLive] = useState(false);
  const messageListeners = useRef(new Set<MessageListener>());
  const receiptListeners = useRef(new Set<ReceiptListener>());
  const hiddenListeners = useRef(new Set<HiddenListener>());
  const toasted = useRef(new Set<string>());
  const delivered = useRef(new Map<string, string>());
  const refreshTimer = useRef<number>();
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;

  /** This device has the messages up to `at`: tell the sender ("Delivered"), once per new position. */
  const acknowledge = useCallback((conversationId: string, at: string) => {
    const previous = delivered.current.get(conversationId);
    if (previous && Date.parse(previous) >= Date.parse(at)) return;
    delivered.current.set(conversationId, at);
    ackDelivered(conversationId, at).catch(() => delivered.current.delete(conversationId));
  }, []);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const list = await listConversations();
      setConversations(list);
      setStatus('ready');
      // The newest messages have reached this device.
      for (const item of list) if (item.lastSenderId && item.lastSenderId !== userId) acknowledge(item.id, item.lastAt);
    } catch (error) {
      setStatus(isChatNotSetUp(error) ? 'unavailable' : 'error');
    }
  }, [userId, acknowledge]);

  const refresh = useCallback(() => {
    window.clearTimeout(refreshTimer.current);
    refreshTimer.current = window.setTimeout(() => void load(), 250);
  }, [load]);

  useEffect(() => {
    setConversations([]);
    delivered.current.clear();
    if (!userId) {
      setStatus('idle');
      return;
    }
    setStatus('loading');
    void load();
  }, [userId, load]);

  // One realtime channel. Row-level security means only your own conversations come through.
  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`messages-inbox-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, (payload) => {
        const row = (payload.new ?? {}) as MessageRow;
        if (!row.id) return;
        const event = payload.eventType === 'INSERT' ? 'INSERT' : 'UPDATE';
        messageListeners.current.forEach((listener) => listener(event, row));
        refresh();
        if (event === 'INSERT' && row.sender_id !== userId) {
          acknowledge(row.conversation_id, row.created_at);
          if (!toasted.current.has(row.id)) {
            toasted.current.add(row.id);
            const viewing = window.location.pathname === `/messages/${row.conversation_id}` && document.visibilityState === 'visible';
            const summary = conversationsRef.current.find((item) => item.id === row.conversation_id);
            if (!viewing && !summary?.muted) toast(summary ? `New message from ${summary.other.displayName}` : 'New message');
          }
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'read_receipts' }, (payload) => {
        const row = payload.new as ReceiptRow;
        if (row?.conversation_id) receiptListeners.current.forEach((listener) => listener(row));
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'message_hidden' }, (payload) => {
        const row = payload.new as { message_id: string; user_id: string };
        if (row?.message_id) hiddenListeners.current.forEach((listener) => listener(row));
        refresh();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversation_members' }, () => refresh())
      .subscribe((state) => setLive(state === 'SUBSCRIBED'));
    return () => {
      setLive(false);
      void supabase.removeChannel(channel);
    };
  }, [userId, refresh, toast, acknowledge]);

  // Safety net: refresh when the tab comes back, and poll while the live connection is down.
  useEffect(() => {
    if (!userId) return;
    const onVisible = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(() => document.visibilityState === 'visible' && refresh(), live ? 60_000 : 12_000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [userId, live, refresh]);

  const subscribe = <T,>(set: Set<T>) => (listener: T) => {
    set.add(listener);
    return () => {
      set.delete(listener);
    };
  };

  const value = useMemo<MessagesContextValue>(
    () => ({
      conversations,
      status,
      unread: conversations.reduce((sum, item) => sum + (item.muted ? 0 : item.unread), 0),
      live,
      refresh,
      onMessage: subscribe(messageListeners.current),
      onReceipt: subscribe(receiptListeners.current),
      onHidden: subscribe(hiddenListeners.current),
    }),
    [conversations, status, live, refresh],
  );

  return <MessagesContext.Provider value={value}>{children}</MessagesContext.Provider>;
}

export function useMessages() {
  const value = useContext(MessagesContext);
  if (!value) throw new Error('useMessages must be used inside MessagesProvider');
  return value;
}
