import { useCallback, useEffect, useRef, useState } from 'react';
import type { Post } from '../types/models';

interface Page {
  posts: Post[];
  hasMore: boolean;
}

/**
 * Loads a paginated list of posts and keeps it editable (likes, votes, deletes).
 * `load(offset)` must be stable for a given query; changing it reloads from the start.
 */
export function usePostList(load: ((offset: number) => Promise<Page>) | null) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const request = useRef(0);

  const reload = useCallback(() => {
    if (!load) return;
    const id = ++request.current;
    setStatus('loading');
    setPosts([]);
    load(0)
      .then((page) => {
        if (id !== request.current) return; // a newer request replaced this one
        setPosts(page.posts);
        setHasMore(page.hasMore);
        setStatus('ready');
      })
      .catch((error) => {
        if (id !== request.current) return;
        console.error('Could not load posts', error);
        setStatus('error');
      });
  }, [load]);

  useEffect(reload, [reload]);

  const loadMore = useCallback(async () => {
    if (!load || loadingMore || !hasMore) return;
    const id = request.current;
    setLoadingMore(true);
    try {
      const page = await load(posts.length);
      if (id !== request.current) return;
      setPosts((current) => {
        const known = new Set(current.map((post) => post.id));
        return [...current, ...page.posts.filter((post) => !known.has(post.id))];
      });
      setHasMore(page.hasMore);
    } finally {
      setLoadingMore(false);
    }
  }, [load, loadingMore, hasMore, posts.length]);

  const replacePost = useCallback((next: Post) => {
    setPosts((current) => current.map((post) => (post.id === next.id ? next : post)));
  }, []);

  const removePost = useCallback((removed: Post) => {
    setPosts((current) => current.filter((post) => post.id !== removed.id));
  }, []);

  const prependPost = useCallback((post: Post) => {
    setPosts((current) => [post, ...current.filter((item) => item.id !== post.id)]);
  }, []);

  return { posts, status, hasMore, loadingMore, reload, loadMore, replacePost, removePost, prependPost };
}
