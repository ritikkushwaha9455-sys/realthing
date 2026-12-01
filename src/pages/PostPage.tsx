import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { PostCard } from '../components/posts/PostCard';
import { Replies } from '../components/posts/Replies';
import { Icon } from '../components/ui/Icon';
import { LoadingCard, StatusCard } from '../components/ui/StatusCard';
import { useAuth } from '../context/AuthContext';
import { usePageMeta } from '../hooks/usePageMeta';
import { fetchComments } from '../services/comments';
import { fetchPost } from '../services/posts';
import type { Comment, Post } from '../types/models';

/** A single post with its replies. Opened from a card's time stamp, reply icon or a shared link. */
export function PostPage() {
  const { postId = '' } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [post, setPost] = useState<Post | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const viewerId = user?.id ?? null;

  usePageMeta(post ? `${post.author.displayName} on realfeed.` : 'Post · realfeed.', post?.body.slice(0, 150) || undefined);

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

      <Replies
        post={post}
        comments={comments}
        onCommentsChange={setComments}
        onCountChange={(delta) => setPost((current) => (current ? { ...current, commentCount: Math.max(0, current.commentCount + delta) } : current))}
      />
    </>
  );
}
