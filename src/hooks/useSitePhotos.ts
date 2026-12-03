import { useEffect, useState } from 'react';
import { fetchFeed } from '../services/posts';

export interface SitePhoto {
  url: string;
  handle: string;
}

let cache: SitePhoto[] | null = null;

/** A few real photo posts from Realfeed's public feed, for decoration (login page). Empty until loaded. */
export function useSitePhotos(count = 4): SitePhoto[] {
  const [photos, setPhotos] = useState<SitePhoto[]>(() => cache?.slice(0, count) ?? []);

  useEffect(() => {
    if (cache) return;
    let active = true;
    fetchFeed({ filter: 'photo', order: 'ranked', query: '', offset: 0 }, null)
      .then(({ posts }) => {
        cache = posts
          .filter((post) => post.type === 'photo' && post.mediaUrl)
          .map((post) => ({ url: post.mediaUrl as string, handle: post.author.handle }));
        if (active) setPhotos(cache.slice(0, count));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [count]);

  return photos;
}
