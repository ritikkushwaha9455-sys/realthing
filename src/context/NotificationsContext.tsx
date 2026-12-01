import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { fetchUnreadCount } from '../services/notifications';
import { useAuth } from './AuthContext';

interface NotificationsContextValue {
  unreadCount: number;
  refreshUnread: () => void;
  clearUnread: () => void;
}

const NotificationsContext = createContext<NotificationsContextValue | null>(null);
const POLL_MS = 60_000;

/** Keeps the Activity badge up to date (on navigation, on focus, and every minute). */
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const location = useLocation();
  const [unreadCount, setUnreadCount] = useState(0);
  const userId = user?.id ?? null;

  const refreshUnread = useCallback(() => {
    if (!userId) {
      setUnreadCount(0);
      return;
    }
    fetchUnreadCount()
      .then(setUnreadCount)
      .catch((error) => console.error('Could not load activity count', error));
  }, [userId]);

  useEffect(refreshUnread, [refreshUnread, location.pathname]);

  useEffect(() => {
    if (!userId) return;
    const onVisible = () => document.visibilityState === 'visible' && refreshUnread();
    const interval = window.setInterval(onVisible, POLL_MS);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [userId, refreshUnread]);

  const value = useMemo(
    () => ({ unreadCount, refreshUnread, clearUnread: () => setUnreadCount(0) }),
    [unreadCount, refreshUnread],
  );
  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications() {
  const context = useContext(NotificationsContext);
  if (!context) throw new Error('useNotifications must be used inside <NotificationsProvider>');
  return context;
}
