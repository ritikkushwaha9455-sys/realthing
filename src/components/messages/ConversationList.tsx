import { useState } from 'react';
import { PushPrompt } from './PushPrompt';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useMessages } from '../../context/MessagesContext';
import { timeAgo } from '../../lib/format';
import { previewText } from '../../services/messages';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { UserName } from '../ui/UserName';

export function ConversationList({ activeId, onNewMessage }: { activeId: string | null; onNewMessage: () => void }) {
  const { user } = useAuth();
  const { conversations, status } = useMessages();
  const [filter, setFilter] = useState('');
  const term = filter.trim().toLowerCase();
  const shown = term
    ? conversations.filter((item) => item.other.displayName.toLowerCase().includes(term) || item.other.handle.includes(term.replace(/^@/, '')))
    : conversations;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-sm px-md pb-sm pt-md">
        <h1 className="font-headline text-headline-md text-on-surface">Messages</h1>
        <button type="button" onClick={onNewMessage} aria-label="New message" title="New message" className="icon-btn">
          <Icon name="new_message" className="text-[22px]" />
        </button>
      </div>
      <div className="relative mx-md mb-sm flex items-center">
        <label htmlFor="conversation-search" className="sr-only">
          Search conversations
        </label>
        <Icon name="search" className="input-icon" />
        <input
          id="conversation-search"
          type="search"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          placeholder="Search"
          className="input rounded-full bg-surface-secondary py-2 pl-10 focus:bg-surface"
        />
      </div>
      <PushPrompt />

      <div className="min-h-0 flex-1 overflow-y-auto">
        {status === 'loading' && <p className="px-md py-lg text-center font-body text-body-md text-on-surface-variant">Loading…</p>}
        {status === 'error' && <p className="px-md py-lg text-center font-body text-body-md text-error">Messages didn’t load. Check your connection.</p>}
        {status === 'unavailable' && (
          <p className="px-md py-lg text-center font-body text-body-md text-on-surface-variant">
            Messages aren’t switched on yet. Run <code>supabase/upgrade-messages.sql</code> in the Supabase SQL Editor.
          </p>
        )}
        {status === 'ready' && conversations.length === 0 && (
          <div className="flex flex-col items-center gap-sm px-md py-xl text-center">
            <Icon name="messages" className="text-[40px] text-on-surface-variant" />
            <p className="font-title text-title-md text-on-surface">No messages yet</p>
            <p className="font-body text-body-md text-on-surface-variant">Start a private chat with someone you know.</p>
            <button type="button" onClick={onNewMessage} className="btn-primary mt-xs py-2.5">
              New message
            </button>
          </div>
        )}
        {status === 'ready' && conversations.length > 0 && shown.length === 0 && (
          <p className="px-md py-lg text-center font-body text-body-md text-on-surface-variant">No chats match “{filter}”.</p>
        )}
        <ul>
          {shown.map((item) => {
            const unread = item.unread > 0 && !item.muted;
            return (
              <li key={item.id}>
                <Link
                  to={`/messages/${item.id}`}
                  aria-current={item.id === activeId ? 'page' : undefined}
                  className="flex items-center gap-sm px-md py-2.5 transition-colors duration-state-change hover:bg-surface-secondary aria-[current=page]:bg-surface-secondary"
                >
                  <Avatar name={item.other.displayName} url={item.other.avatarUrl} className="h-12 w-12" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-sm">
                      <span className={`flex min-w-0 items-center gap-1 text-on-surface ${unread ? 'font-title text-title-md' : 'font-label text-label-lg'}`}>
                        <span className="truncate">{item.other.displayName}</span>
                        <UserName user={item.other} className="shrink font-body text-body-sm font-normal text-on-surface-variant" badgeClassName="h-[14px] w-[14px]" />
                      </span>
                      <span className="shrink-0 font-body text-body-sm text-on-surface-variant">{timeAgo(item.lastAt)}</span>
                    </span>
                    <span className="flex items-center justify-between gap-sm">
                      <span className={`truncate font-body text-body-sm ${unread ? 'font-semibold text-on-surface' : 'text-on-surface-variant'}`}>
                        {item.blockedByMe ? 'Blocked' : previewText(item, user?.id ?? null)}
                      </span>
                      <span className="flex shrink-0 items-center gap-1">
                        {item.muted && <Icon name="notifications_off" className="text-[14px] text-on-surface-variant" />}
                        {unread && (
                          <span className="badge-count" aria-label={`${item.unread} unread`}>
                            {item.unread > 99 ? '99+' : item.unread}
                          </span>
                        )}
                      </span>
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
