import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { FormAlert } from '../components/auth/FormAlert';
import { PostCard } from '../components/posts/PostCard';
import { Avatar } from '../components/ui/Avatar';
import { Icon } from '../components/ui/Icon';
import { LoadingCard, StatusCard } from '../components/ui/StatusCard';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { usePageMeta } from '../hooks/usePageMeta';
import { errorMessage } from '../lib/errors';
import { formatCount, pluralize, timeAgo } from '../lib/format';
import { addComment, deleteComment, fetchComments } from '../services/comments';
import { fetchPost } from '../services/posts';
import type { Comment, Post } from '../types/models';

const REPLY_LIMIT = 500;

/** A single post with its replies. Opened from a card's time stamp, reply icon or a shared link. */
export function PostPage() {
  const { postId = '' } = useParams();
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [post, setPost] = useState<Post | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [reply, setReply] = useState('');
  const [replyError, setReplyError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const viewerId = user?.id ?? null;

  usePageMeta(post ? `${post.author.displayName} on realfeed.` : 'Post · realfeed.', post?.body.slice(0, 150));

  useEffect(() => {
    let active = true;
    setStatus('loading');
    Promise.all([fetchPost(postId, viewerId), fetchComments(postId)])
      .then(([nextPost, nextComments]) => {
        if (!active) return;
        setPost(nextPost);
        setComments(nextComments);
        setStatus(nextPost ? 'ready' : 'missing');
      })
      .catch((error) => {
        console.error('Could not load post', error);
        if (active) setStatus(error?.code === '22P02' ? 'missing' : 'error'); // 22P02 = not a valid id
      });
    return () => {
      active = false;
    };
  }, [postId, viewerId]);

  useEffect(() => {
    if (status === 'ready' && location.hash === '#comments') {
      document.getElementById('comments')?.scrollIntoView({ block: 'start' });
    }
  }, [status, location.hash]);

  async function sendReply(event: FormEvent) {
    event.preventDefault();
    if (!viewerId || !post) return;
    const text = reply.trim();
    if (!text) {
      setReplyError('Write a reply first.');
      return;
    }
    setSending(true);
    setReplyError(null);
    try {
      const created = await addComment(post.id, viewerId, text);
      setComments((list) => [...list, created]);
      setPost((current) => (current ? { ...current, commentCount: current.commentCount + 1 } : current));
      setReply('');
    } catch (error) {
      setReplyError(errorMessage(error, 'Your reply didn’t send. Try again.'));
    } finally {
      setSending(false);
    }
  }

  async function removeComment(comment: Comment) {
    try {
      await deleteComment(comment.id);
      setComments((list) => list.filter((item) => item.id !== comment.id));
      setPost((current) => (current ? { ...current, commentCount: Math.max(0, current.commentCount - 1) } : current));
      toast('Reply deleted');
    } catch (error) {
      toast(errorMessage(error, 'That reply couldn’t be deleted.'));
    }
  }

  if (status === 'loading') return <LoadingCard label="Loading post…" />;
  if (status === 'error') {
    return <StatusCard icon="cloud_off" title="This post didn’t load." text="Check your connection, then refresh the page." />;
  }
  if (status === 'missing' || !post) {
    return (
      <StatusCard
        icon="visibility_off"
        title="This post isn’t available."
        text="It may have been deleted, or it’s from a private account."
        action={<Link to="/" className="btn-primary py-2.5">Go to the feed</Link>}
      />
    );
  }

  return (
    <>
      <button type="button" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))} className="text-link inline-flex w-fit items-center gap-xs">
        <Icon name="arrow_back" className="text-[16px]" />
        Back
      </button>

      <h1 className="sr-only">Post by {post.author.displayName}</h1>
      <div className="mx-auto w-full max-w-2xl">
        <h2 className="sr-only">The post</h2>
        <PostCard post={post} onChange={setPost} onDeleted={() => navigate('/', { replace: true })} />
      </div>

      <section id="comments" aria-labelledby="comments-heading" className="card-section mx-auto w-full max-w-2xl">
        <h2 id="comments-heading" className="font-title text-title-lg text-on-surface">
          {formatCount(post.commentCount)} {pluralize(post.commentCount, 'reply', 'replies')}
        </h2>

        {comments.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant">No replies yet. Start the conversation.</p>
        ) : (
          <ul className="divide-y divide-outline-variant">
            {comments.map((comment) => {
              const canDelete = viewerId === comment.author.id || viewerId === post.author.id;
              return (
                <li key={comment.id} className="flex items-start gap-sm py-md">
                  <Link to={`/u/${comment.author.handle}`} tabIndex={-1} aria-hidden="true">
                    <Avatar name={comment.author.displayName} url={comment.author.avatarUrl} />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <p className="font-body text-body-sm text-on-surface-variant">
                      <Link to={`/u/${comment.author.handle}`} className="font-label text-label-lg text-on-surface hover:underline">
                        {comment.author.displayName}
                      </Link>{' '}
                      · <time dateTime={comment.createdAt}>{timeAgo(comment.createdAt)}</time>
                    </p>
                    <p className="whitespace-pre-line break-words font-body text-body-md text-on-surface">{comment.body}</p>
                  </div>
                  {canDelete && (
                    <button type="button" onClick={() => removeComment(comment)} aria-label="Delete reply" className="icon-btn h-8 w-8 shrink-0">
                      <Icon name="delete" className="text-[18px]" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {viewerId ? (
          <form onSubmit={sendReply} noValidate className="flex flex-col gap-sm border-t border-outline-variant pt-md">
            <div className="flex items-start gap-sm">
              <Avatar name={profile?.displayName ?? 'You'} url={profile?.avatarUrl ?? null} />
              <div className="field flex-1">
                <label htmlFor="reply-text" className="sr-only">
                  Your reply
                </label>
                <textarea
                  id="reply-text"
                  rows={2}
                  maxLength={REPLY_LIMIT}
                  value={reply}
                  disabled={sending}
                  onChange={(event) => setReply(event.target.value)}
                  placeholder="Say something kind and real…"
                  className="input resize-y bg-surface-secondary focus:bg-surface"
                />
              </div>
            </div>
            <FormAlert message={replyError} />
            <div className="flex items-center justify-end gap-sm">
              <span className="font-body text-body-sm tabular-nums text-on-surface-variant">
                {reply.length}/{REPLY_LIMIT}
              </span>
              <button type="submit" disabled={sending} className="btn-primary px-md py-2.5">
                {sending ? 'Sending…' : 'Reply'}
              </button>
            </div>
          </form>
        ) : (
          <p className="border-t border-outline-variant pt-md font-body text-body-md text-on-surface-variant">
            <Link to={`/login?next=${encodeURIComponent(location.pathname)}`} className="link-accent">
              Log in
            </Link>{' '}
            to reply.
          </p>
        )}
      </section>
    </>
  );
}
