import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import { listConversations, type MessageRow } from '../services/messages';
import type { ConversationSummary } from '../types/models';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

type MessageListener = (event: 'INSERT' | 'UPDATE', row: MessageRow) => void;
type MemberListener = (row: { conversation_id: string; user_id: string; last_read_at: string; muted: boolean }) => void;

interface MessagesContextValue {
  conversations: ConversationSummary[];
  status: 'idle' | 'loading' | 'ready' | 'error' | 'unavailable';
  unread: number;
  /** Realtime is connected; when false the app polls instead. */
  live: boolean;
  refresh: () => void;
  onMessage: (listener: MessageListener) => () => void;
  onMember: (listener: MemberListener) => () => void;
}

const MessagesContext = createContext<MessagesContextValue | null>(null);

/** Inbox data, the unread badge and one live connection shared by the whole app. */
export function MessagesProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const userId = user?.id ?? null;
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [status, setStatus] = useState<MessagesContextValue['status']>('idle');
  const [live, setLive] = useState(false);
  const messageListeners = useRef(new Set<MessageListener>());
  const memberListeners = useRef(new Set<MemberListener>());
  const toasted = useRef(new Set<string>());
  const refreshTimer = useRef<number>();
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const list = await listConversations();
      setConversations(list);
      setStatus('ready');
    } catch (error) {
      const code = (error as { code?: string }).code;
      // PGRST202 / 42883: the messages SQL hasn't been run on this project yet.
      setStatus(code === 'PGRST202' || code === '42883' || code === '42P01' ? 'unavailable' : 'error');
    }
  }, [userId]);

  const refresh = useCallback(() => {
    window.clearTimeout(refreshTimer.current);
    refreshTimer.current = window.setTimeout(() => void load(), 250);
  }, [load]);

  useEffect(() => {
    setConversations([]);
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
        if (event === 'INSERT' && row.sender_id !== userId && !toasted.current.has(row.id)) {
          toasted.current.add(row.id);
          const viewing = window.location.pathname === `/messages/${row.conversation_id}` && document.visibilityState === 'visible';
          const summary = conversationsRef.current.find((item) => item.id === row.conversation_id);
          if (!viewing && !summary?.muted) toast(summary ? `New message from ${summary.other.displayName}` : 'New message');
        }
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'conversation_members' }, (payload) => {
        const row = payload.new as Parameters<MemberListener>[0];
        if (!row?.conversation_id) return;
        memberListeners.current.forEach((listener) => listener(row));
        if (row.user_id === userId) refresh();
      })
      .subscribe((state) => setLive(state === 'SUBSCRIBED'));
    return () => {
      setLive(false);
      void supabase.removeChannel(channel);
    };
  }, [userId, refresh, toast]);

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

  const value = useMemo<MessagesContextValue>(
    () => ({
      conversations,
      status,
      unread: conversations.reduce((sum, item) => sum + (item.muted ? 0 : item.unread), 0),
      live,
      refresh,
      onMessage: (listener) => {
        messageListeners.current.add(listener);
        return () => messageListeners.current.delete(listener);
      },
      onMember: (listener) => {
        memberListeners.current.add(listener);
        return () => memberListeners.current.delete(listener);
      },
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
