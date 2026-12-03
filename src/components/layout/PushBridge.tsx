import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { syncPush } from '../../lib/push';

/** Keeps this device's notifications registered, and opens the right screen when one is tapped. */
export function PushBridge() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    void syncPush(userId);
    // Realfeed Android app: Firebase gave the phone a (new) push token.
    const onToken = () => void syncPush(userId);
    window.addEventListener('realfeed-push-token', onToken);
    return () => window.removeEventListener('realfeed-push-token', onToken);
  }, [userId]);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const message = event.data as { type?: string; url?: string } | null;
      if ((message?.type === 'realfeed-open' || message?.type === 'realfeed-call') && typeof message.url === 'string' && message.url.startsWith('/')) {
        navigate(message.url.split('?')[0]);
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [navigate]);

  return null;
}
