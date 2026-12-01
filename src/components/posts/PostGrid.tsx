import type { ReactNode } from 'react';
import { useToast } from '../../context/ToastContext';
import type { Post } from '../../types/models';
import { LoadingCard, StatusCard } from '../ui/StatusCard';
import { PostCard } from './PostCard';

interface PostGridProps {
  label: string;
  posts: Post[];
  status: 'idle' | 'loading' | 'ready' | 'error';
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => Promise<void>;
  onRetry: () => void;
  onChange: (post: Post) => void;
  onDeleted: (post: Post) => void;
  empty: ReactNode;
  badgeFor?: (post: Post) => string | undefined;
}

/** Two-column post grid with loading, error, empty and "load more" states. */
export function PostGrid({ label, posts, status, hasMore, loadingMore, onLoadMore, onRetry, onChange, onDeleted, empty, badgeFor }: PostGridProps) {
  const { toast } = useToast();

  if (status === 'loading' || status === 'idle') return <LoadingCard label="Loading moments…" />;
  if (status === 'error') {
    return (
      <StatusCard
        icon="cloud_off"
        title="These posts didn’t load."
        text="Check your connection, then try again."
        action={
          <button type="button" onClick={onRetry} className="btn-secondary px-md py-2">
            Try again
          </button>
        }
      />
    );
  }
  if (posts.length === 0) return <>{empty}</>;

  return (
    <>
      <h2 className="sr-only">{label}</h2>
      <section aria-label={label} className="grid grid-cols-1 items-start gap-lg md:grid-cols-2">
        {posts.map((post) => (
          <PostCard key={post.id} post={post} onChange={onChange} onDeleted={onDeleted} badge={badgeFor?.(post)} />
        ))}
      </section>
      {hasMore && (
        <div className="flex justify-center">
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => onLoadMore().catch(() => toast('More posts didn’t load. Try again.'))}
            className="btn-secondary"
          >
            {loadingMore ? 'Loading…' : 'Load more'}
          </button>
        </div>
      )}
    </>
  );
}
