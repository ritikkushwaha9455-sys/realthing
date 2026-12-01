import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { formatCount, timeAgo } from '../../lib/format';
import { addComment, deleteComment } from '../../services/comments';
import type { Comment, Post } from '../../types/models';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';

const REPLY_LIMIT = 500;
const SHOW_COUNTER_FROM = 400;

interface RepliesProps {
  post: Post;
  comments: Comment[];
  onCommentsChange: (comments: Comment[]) => void;
  onCountChange: (delta: number) => void;
}

/** Compact reply thread: soft bubbles, small avatars, one-line composer that grows as you type. */
export function Replies({ post, comments, onCommentsChange, onCountChange }: RepliesProps) {
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const location = useLocation();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listEndRef = useRef<HTMLDivElement>(null);
  const viewerId = user?.id ?? null;

  // Grow the input with its text (up to ~6 lines).
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 144)}px`;
  }, [text]);

  async function send(event?: FormEvent) {
    event?.preventDefault();
    if (!viewerId) return;
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      const created = await addComment(post.id, viewerId, body);
      onCommentsChange([...comments, created]);
      onCountChange(1);
      setText('');
      requestAnimationFrame(() => listEndRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    } catch (failure) {
      setError(errorMessage(failure, 'Your reply didn’t send. Try again.'));
    } finally {
      setSending(false);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends on computers; Shift+Enter adds a new line. On phones the keyboard's Enter adds a line.
    const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
    if (event.key === 'Enter' && !event.shiftKey && !coarsePointer) {
      event.preventDefault();
      void send();
    }
  }

  async function remove(comment: Comment) {
    try {
      await deleteComment(comment.id);
      onCommentsChange(comments.filter((item) => item.id !== comment.id));
      onCountChange(-1);
      toast('Reply deleted');
    } catch (failure) {
      toast(errorMessage(failure, 'That reply couldn’t be deleted.'));
    }
  }

  return (
    <section id="comments" aria-labelledby="comments-heading" className="card mx-auto w-full max-w-2xl overflow-hidden">
      <header className="flex items-center justify-between border-b border-outline-variant px-md py-3">
        <h2 id="comments-heading" className="font-title text-title-md text-on-surface">
          Replies
          <span className="ml-xs font-body text-body-sm text-on-surface-variant">{formatCount(post.commentCount)}</span>
        </h2>
      </header>

      {comments.length === 0 ? (
        <p className="px-md py-lg text-center font-body text-body-md text-on-surface-variant">No replies yet. Be the first to say something.</p>
      ) : (
        <ul className="flex flex-col gap-md px-md py-md">
          {comments.map((comment) => {
            const mine = viewerId === comment.author.id;
            const canDelete = mine || viewerId === post.author.id;
            const isAuthor = comment.author.id === post.author.id;
            return (
              <li key={comment.id} className="flex items-start gap-sm">
                <Link to={`/u/${comment.author.handle}`} tabIndex={-1} aria-hidden="true" className="shrink-0">
                  <Avatar name={comment.author.displayName} url={comment.author.avatarUrl} className="h-8 w-8" textClassName="text-label-sm" />
                </Link>
                <div className="min-w-0 flex-1">
                  <div className="inline-block max-w-full rounded-lg rounded-tl-sm bg-surface-secondary px-3 py-2">
                    <p className="flex flex-wrap items-baseline gap-x-xs">
                      <Link to={`/u/${comment.author.handle}`} className="font-label text-label-md text-on-surface hover:underline">
                        {comment.author.displayName}
                      </Link>
                      {isAuthor && <span className="font-label text-label-sm text-accent">Author</span>}
                    </p>
                    <p className="whitespace-pre-line break-words font-body text-body-md text-on-surface">{comment.body}</p>
                  </div>
                  <div className="mt-1 flex items-center gap-md px-3 font-body text-body-sm text-on-surface-variant">
                    <time dateTime={comment.createdAt} title={new Date(comment.createdAt).toLocaleString()}>
                      {timeAgo(comment.createdAt)}
                    </time>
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
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div ref={listEndRef} aria-hidden="true" />

      <div className="border-t border-outline-variant px-md py-3">
        {viewerId ? (
          <form onSubmit={send} className="flex flex-col gap-xs">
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
                  placeholder="Add a reply…"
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
                {text.length >= SHOW_COUNTER_FROM && (
                  <span className="font-body text-body-sm tabular-nums text-on-surface-variant">{REPLY_LIMIT - text.length} left</span>
                )}
              </div>
            )}
          </form>
        ) : (
          <p className="text-center font-body text-body-md text-on-surface-variant">
            <Link to={`/login?next=${encodeURIComponent(location.pathname)}`} className="link-accent">
              Log in
            </Link>{' '}
            to join the conversation.
          </p>
        )}
      </div>
    </section>
  );
}
