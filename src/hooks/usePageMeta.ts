import { useEffect } from 'react';

const DEFAULT_DESCRIPTION =
  'realfeed. is a calm corner of the internet for real moments, camera-roll favourites, songs and thoughts worth sharing.';

/** Sets the browser tab title and meta description for the current page. */
export function usePageMeta(title: string, description = DEFAULT_DESCRIPTION) {
  useEffect(() => {
    document.title = title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', description);
  }, [title, description]);
}
