import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useMessages } from '../../context/MessagesContext';
import { useToast } from '../../context/ToastContext';
import { uuid } from '../../lib/uuid';
import { chatError, sendMessage } from '../../services/messages';
import type { Post } from '../../types/models';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { VerifiedBadge } from '../ui/VerifiedBadge';

export const reelLink = (post: Post) => `${window.location.origin}/reels?id=${post.id}`;

/** Copy link, the phone's share menu, or send to a chat. Private accounts' reels only open for people allowed to see them. */
export function ReelShareSheet({ post, onClose }: { post: Post | null; onClose: () => void }) {
  const { user } = useAuth();
  const { conversations } = useMessages();
  const { toast } = useToast();
  const [sentTo, setSentTo] = useState<Set<string>>(new Set());
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  async function copy() {
    if (!post) return;
    try {
      await navigator.clipboard.writeText(reelLink(post));
      toast('Link copied');
      onClose();
    } catch {
      toast('Couldn’t copy. Long-press the address bar instead.');
    }
  }

  async function nativeShare() {
    if (!post) return;
    try {
      await navigator.share({ title: `${post.author.displayName} on Realfeed`, text: post.body.slice(0, 100), url: reelLink(post) });
      onClose();
    } catch {
      /* closed the share menu */
    }
  }

  async function sendTo(conversationId: string, name: string) {
    if (!post) return;
    try {
      await sendMessage(conversationId, uuid(), reelLink(post), null);
      setSentTo((current) => new Set(current).add(conversationId));
      toast(`Sent to ${name}`);
    } catch (failure) {
      toast(chatError(failure, 'That didn’t send. Try again.'));
    }
  }

  const recent = conversations.filter((item) => !item.blockedByMe).slice(0, 6);

  return (
    <Modal open={Boolean(post)} onClose={onClose} title="Share reel" size="md">
      <div className="flex flex-col gap-md">
        <div className="grid grid-cols-2 gap-sm">
          <button type="button" onClick={copy} className="btn-secondary flex-col gap-1 py-md">
            <Icon name="link" className="text-[22px]" />
            Copy link
          </button>
          <button type="button" onClick={nativeShare} disabled={!canNativeShare} className="btn-secondary flex-col gap-1 py-md disabled:opacity-40" title={canNativeShare ? undefined : 'Not available in this browser'}>
            <Icon name="ios_share" className="text-[22px]" />
            Share to…
          </button>
        </div>
        {user && recent.length > 0 && (
          <div className="flex flex-col gap-xs">
            <p className="font-label text-label-md text-on-surface-variant">Send in Messages</p>
            <ul className="flex flex-col">
              {recent.map((item) => (
                <li key={item.id} className="flex items-center gap-sm py-1.5">
                  <Avatar name={item.other.displayName} url={item.other.avatarUrl} className="h-9 w-9" />
                  <span className="flex min-w-0 flex-1 items-center gap-1 font-label text-label-lg text-on-surface">
                    <span className="truncate">{item.other.displayName}</span>
                    {item.other.isVerified && <VerifiedBadge />}
                  </span>
                  <button type="button" onClick={() => sendTo(item.id, item.other.displayName)} disabled={sentTo.has(item.id)} className="pill-outline py-1 disabled:opacity-60">
                    {sentTo.has(item.id) ? 'Sent' : 'Send'}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}
