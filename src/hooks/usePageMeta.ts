import { useEffect } from 'react';

const DEFAULT_DESCRIPTION =
  'Share real moments, reels, songs and thoughts with people you know. Free on web and Android.';

/** Sets the browser tab title and meta description for the current page. */
export function usePageMeta(title: string, description = DEFAULT_DESCRIPTION) {
  useEffect(() => {
    document.title = title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', description);
  }, [title, description]);
}
