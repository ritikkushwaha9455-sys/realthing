import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useMessages } from '../../context/MessagesContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { startConversation } from '../../services/messages';
import { Icon } from '../ui/Icon';

/** "Message" on someone's profile: opens your chat with them (or tells you why you can't). */
export function MessageButton({ userId, name }: { userId: string; name: string }) {
  const { user } = useAuth();
  const { refresh } = useMessages();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  async function open() {
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(window.location.pathname)}`);
      return;
    }
    setBusy(true);
    try {
      const id = await startConversation(userId);
      refresh();
      navigate(`/messages/${id}`);
    } catch (failure) {
      toast(errorMessage(failure, `You can’t message ${name} right now.`));
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" onClick={open} disabled={busy} className="pill-outline py-2.5">
      <Icon name="messages" className="text-[18px]" />
      Message
    </button>
  );
}
