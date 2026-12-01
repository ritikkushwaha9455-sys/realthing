import { useEffect, useState, type ImgHTMLAttributes } from 'react';

interface SafeImageProps extends ImgHTMLAttributes<HTMLImageElement> {
  /** Tried if `src` fails to load. */
  fallbackSrc?: string;
}

/** <img> that tries a fallback link, then turns into a soft pink tile instead of a broken-image icon. */
export function SafeImage({ className = '', alt, src, fallbackSrc, ...props }: SafeImageProps) {
  const [current, setCurrent] = useState(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setCurrent(src);
    setFailed(false);
  }, [src]);

  function handleError() {
    if (fallbackSrc && current !== fallbackSrc) setCurrent(fallbackSrc);
    else setFailed(true);
  }

  if (failed) return <div role="img" aria-label={alt} className={`${className} bg-brand-pink/70`} />;
  return <img {...props} src={current} alt={alt} className={className} onError={handleError} />;
}
