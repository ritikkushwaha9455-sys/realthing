import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ChatView } from '../components/messages/ChatView';
import { ConversationList } from '../components/messages/ConversationList';
import { NewMessageModal } from '../components/messages/NewMessageModal';
import { Icon } from '../components/ui/Icon';
import { useMessages } from '../context/MessagesContext';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { usePageMeta } from '../hooks/usePageMeta';

/** Inbox on the left, conversation on the right (desktop); one screen at a time on phones. */
export function MessagesPage() {
  usePageMeta('Messages · realfeed.');
  const { conversationId = null } = useParams();
  const navigate = useNavigate();
  const { conversations, refresh } = useMessages();
  const [composeOpen, setComposeOpen] = useState(false);
  const summary = conversations.find((item) => item.id === conversationId);
  const desktop = useMediaQuery('(min-width: 1024px)');

  // A chat that isn't in the list yet (just started) → fetch the list again.
  useEffect(() => {
    if (conversationId && !summary) refresh();
  }, [conversationId, summary, refresh]);

  // Full-screen chat on phones: stop the page behind it from scrolling.
  useEffect(() => {
    if (!conversationId || desktop) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [conversationId, desktop]);

  return (
    <>
      <div className="card flex h-[calc(100dvh-8.5rem)] min-h-[28rem] overflow-hidden lg:h-[calc(100dvh-7.5rem)]">
        <div className={`w-full border-outline-variant lg:block lg:w-[340px] lg:shrink-0 lg:border-r ${conversationId ? 'hidden' : 'block'}`}>
          <ConversationList activeId={conversationId} onNewMessage={() => setComposeOpen(true)} />
        </div>
        <div className="hidden min-w-0 flex-1 lg:flex">
          {conversationId && desktop ? (
            <div className="flex min-w-0 flex-1 flex-col">
              <ChatView conversationId={conversationId} summary={summary} onBack={() => navigate('/messages')} />
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-sm p-xl text-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-on-surface">
                <Icon name="messages" className="text-[30px]" />
              </span>
              <h2 className="font-title text-title-lg text-on-surface">Your messages</h2>
              <p className="font-body text-body-md text-on-surface-variant">Send private photos and messages to a friend.</p>
              <button type="button" onClick={() => setComposeOpen(true)} className="btn-primary mt-xs py-2.5">
                New message
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Phones: the open chat covers the whole screen. */}
      {conversationId && !desktop && (
        <div className="fixed inset-0 z-50 flex flex-col bg-surface">
          <ChatView conversationId={conversationId} summary={summary} onBack={() => navigate('/messages')} />
        </div>
      )}

      <NewMessageModal open={composeOpen} onClose={() => setComposeOpen(false)} />
    </>
  );
}
