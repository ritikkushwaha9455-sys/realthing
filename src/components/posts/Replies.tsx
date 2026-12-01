import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { formatCount, timeAgo } from '../../lib/format';
import { addComment, deleteComment, editComment } from '../../services/comments';
import type { Comment, Post } from '../../types/models';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { VerifiedBadge } from '../ui/VerifiedBadge';

const REPLY_LIMIT = 500;
const SHOW_COUNTER_FROM = 400;

interface RepliesProps {
  post: Post;
  comments: Comment[];
  onCommentsChange: (comments: Comment[]) => void;
  onCountChange: (delta: number) => void;
  /** Inside a sheet/panel: no outer card, list scrolls, composer stays at the bottom. */
  embedded?: boolean;
}

/** Comment thread: soft bubbles, one level of replies, edit/delete your own, composer that grows as you type. */
export function Replies({ post, comments, onCommentsChange, onCountChange, embedded = false }: RepliesProps) {
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const location = useLocation();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listEndRef = useRef<HTMLDivElement>(null);
  const viewerId = user?.id ?? null;

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 144)}px`;
  }, [text]);

  const ids = new Set(comments.map((comment) => comment.id));
  const topLevel = comments.filter((comment) => !comment.parentId || !ids.has(comment.parentId));
  const repliesOf = (id: string) => comments.filter((comment) => comment.parentId === id);

  async function send(event?: FormEvent) {
    event?.preventDefault();
    if (!viewerId) return;
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      const parentId = replyTo ? replyTo.parentId ?? replyTo.id : null;
      const created = await addComment(post.id, viewerId, body, parentId);
      onCommentsChange([...comments, created]);
      onCountChange(1);
      setText('');
      setReplyTo(null);
      if (!parentId) requestAnimationFrame(() => listEndRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    } catch (failure) {
      setError(errorMessage(failure, 'Your reply didn’t send. Try again.'));
    } finally {
      setSending(false);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
    if (event.key === 'Enter' && !event.shiftKey && !coarsePointer) {
      event.preventDefault();
      void send();
    }
    if (event.key === 'Escape' && replyTo) {
      event.stopPropagation();
      setReplyTo(null);
    }
  }

  async function remove(comment: Comment) {
    try {
      await deleteComment(comment.id);
      const removed = new Set([comment.id, ...repliesOf(comment.id).map((reply) => reply.id)]);
      onCommentsChange(comments.filter((item) => !removed.has(item.id)));
      onCountChange(-removed.size);
      toast('Reply deleted');
    } catch (failure) {
      toast(errorMessage(failure, 'That reply couldn’t be deleted.'));
    }
  }

  async function saveEdit(comment: Comment) {
    const body = editText.trim();
    if (!body) return;
    try {
      await editComment(comment.id, body);
      onCommentsChange(comments.map((item) => (item.id === comment.id ? { ...item, body, editedAt: new Date().toISOString() } : item)));
      setEditingId(null);
    } catch (failure) {
      toast(errorMessage(failure, 'That edit didn’t save.'));
    }
  }

  function startReply(comment: Comment) {
    if (!viewerId) return;
    setReplyTo(comment);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  const renderComment = (comment: Comment, nested: boolean) => {
    const mine = viewerId === comment.author.id;
    const canDelete = mine || viewerId === post.author.id;
    const isAuthor = comment.author.id === post.author.id;
    const editing = editingId === comment.id;
    return (
      <li key={comment.id} className="flex items-start gap-sm">
        <Link to={`/u/${comment.author.handle}`} tabIndex={-1} aria-hidden="true" className="shrink-0">
          <Avatar name={comment.author.displayName} url={comment.author.avatarUrl} className={nested ? 'h-7 w-7' : 'h-8 w-8'} textClassName="text-label-sm" />
        </Link>
        <div className="min-w-0 flex-1">
          {editing ? (
            <div className="flex flex-col gap-xs">
              <label htmlFor={`edit-${comment.id}`} className="sr-only">
                Edit your reply
              </label>
              <textarea
                id={`edit-${comment.id}`}
                rows={2}
                maxLength={REPLY_LIMIT}
                value={editText}
                onChange={(event) => setEditText(event.target.value)}
                className="input resize-y py-2"
                autoFocus
              />
              <div className="flex gap-xs">
                <button type="button" onClick={() => saveEdit(comment)} disabled={!editText.trim()} className="btn-primary px-md py-1.5 text-label-md">
                  Save
                </button>
                <button type="button" onClick={() => setEditingId(null)} className="btn-secondary px-md py-1.5 text-label-md">
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="inline-block max-w-full rounded-lg rounded-tl-sm bg-surface-secondary px-3 py-2">
              <p className="flex flex-wrap items-baseline gap-x-xs">
                <Link to={`/u/${comment.author.handle}`} className="font-label text-label-md text-on-surface hover:underline">
                  {comment.author.displayName}
                </Link>
                {comment.author.isVerified && <VerifiedBadge className="h-[15px] w-[15px]" />}
                {isAuthor && <span className="font-label text-label-sm text-on-surface-variant">Author</span>}
              </p>
              <p className="whitespace-pre-line break-words font-body text-body-md text-on-surface">{comment.body}</p>
            </div>
          )}
          {!editing && (
            <div className="mt-1 flex flex-wrap items-center gap-x-md gap-y-1 px-3 font-body text-body-sm text-on-surface-variant">
              <time dateTime={comment.createdAt} title={new Date(comment.createdAt).toLocaleString()}>
                {timeAgo(comment.createdAt)}
              </time>
              {comment.editedAt && <span>Edited</span>}
              {viewerId && (
                <button type="button" onClick={() => startReply(comment)} className="rounded-sm font-label text-label-sm hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" aria-label={`Reply to ${comment.author.displayName}`}>
                  Reply
                </button>
              )}
              {mine && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(comment.id);
                    setEditText(comment.body);
                  }}
                  className="rounded-sm font-label text-label-sm hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  aria-label={`Edit your reply: ${comment.body.slice(0, 40)}`}
                >
                  Edit
                </button>
              )}
              {canDelete && (
                <button
                  type="button"
                  onClick={() => remove(comment)}
                  className="rounded-sm font-label text-label-sm hover:text-error focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  aria-label={`Delete reply from ${comment.author.displayName}`}
                >
                  Delete
                </button>
              )}
            </div>
          )}
          {!nested && repliesOf(comment.id).length > 0 && (
            <ul className="mt-sm flex flex-col gap-sm">{repliesOf(comment.id).map((reply) => renderComment(reply, true))}</ul>
          )}
        </div>
      </li>
    );
  };

  return (
    <section
      id="comments"
      aria-labelledby="comments-heading"
      className={embedded ? 'flex h-full min-h-0 flex-col' : 'card mx-auto w-full max-w-2xl overflow-hidden'}
    >
      <header className="flex items-center justify-between border-b border-outline-variant px-md py-3">
        <h2 id="comments-heading" className="font-title text-title-md text-on-surface">
          {embedded ? 'Comments' : 'Replies'}
          <span className="ml-xs font-body text-body-sm text-on-surface-variant">{formatCount(post.commentCount)}</span>
        </h2>
      </header>

      <div className={embedded ? 'min-h-0 flex-1 overflow-y-auto' : ''}>
        {comments.length === 0 ? (
          <p className="px-md py-lg text-center font-body text-body-md text-on-surface-variant">No replies yet. Be the first to say something.</p>
        ) : (
          <ul className="flex flex-col gap-md px-md py-md">{topLevel.map((comment) => renderComment(comment, false))}</ul>
        )}
        <div ref={listEndRef} aria-hidden="true" />
      </div>

      <div className="border-t border-outline-variant px-md py-3">
        {viewerId ? (
          <form onSubmit={send} className="flex flex-col gap-xs">
            {replyTo && (
              <div className="flex items-center justify-between gap-sm pl-10">
                <p className="truncate font-body text-body-sm text-on-surface-variant">
                  Replying to <span className="font-label text-on-surface">@{replyTo.author.handle}</span>
                </p>
                <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply" className="icon-btn h-7 w-7">
                  <Icon name="close" className="text-[14px]" />
                </button>
              </div>
            )}
            <div className="flex items-end gap-sm">
              <Avatar name={profile?.displayName ?? 'You'} url={profile?.avatarUrl ?? null} className="h-8 w-8" textClassName="text-label-sm" />
              <div className="flex min-w-0 flex-1 items-end gap-xs rounded-lg border border-outline-variant bg-surface-secondary py-1 pl-md pr-1 transition-colors duration-state-change focus-within:border-primary focus-within:bg-surface">
                <label htmlFor="reply-text" className="sr-only">
                  Write a reply
                </label>
                <textarea
                  id="reply-text"
                  ref={inputRef}
                  rows={1}
                  maxLength={REPLY_LIMIT}
                  value={text}
                  disabled={sending}
                  onChange={(event) => setText(event.target.value)}
                  onKeyDown={onKeyDown}
                  placeholder={replyTo ? `Reply to @${replyTo.author.handle}…` : 'Add a reply…'}
                  className="block max-h-36 min-w-0 flex-1 resize-none border-0 bg-transparent px-0 py-1.5 font-body text-body-md text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-0"
                />
                <button
                  type="submit"
                  disabled={sending || !text.trim()}
                  aria-label="Send reply"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary transition-opacity duration-state-change hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-30"
                >
                  <Icon name={sending ? 'progress_activity' : 'arrow_upward'} className={`text-[18px] ${sending ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>
            {(error || text.length >= SHOW_COUNTER_FROM) && (
              <div className="flex items-center justify-between gap-sm pl-10">
                <p role={error ? 'alert' : undefined} className="font-body text-body-sm text-error">
                  {error}
                </p>
                {text.length >= SHOW_COUNTER_FROM && <span className="font-body text-body-sm tabular-nums text-on-surface-variant">{REPLY_LIMIT - text.length} left</span>}
              </div>
            )}
          </form>
        ) : (
          <p className="text-center font-body text-body-md text-on-surface-variant">
            <Link to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} className="link-accent">
              Log in
            </Link>{' '}
            to join the conversation.
          </p>
        )}
      </div>
    </section>
  );
}
