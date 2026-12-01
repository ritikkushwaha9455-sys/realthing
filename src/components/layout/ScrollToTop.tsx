import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/** New page → start at the top (unless the link points at a #section). Tab/search changes keep the scroll. */
export function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}
