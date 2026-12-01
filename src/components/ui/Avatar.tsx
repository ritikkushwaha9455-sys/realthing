import { useEffect, useState } from 'react';
import { initials } from '../../lib/format';

interface AvatarProps {
  name: string;
  url: string | null;
  /** Full Tailwind size classes, e.g. "h-9 w-9". */
  className?: string;
  textClassName?: string;
}

/** Profile photo, or the person's initials if there is no photo (or it fails to load). */
export function Avatar({ name, url, className = 'h-9 w-9', textClassName = 'text-label-md' }: AvatarProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);

  if (url && !failed) {
    return (
      <img
        src={url}
        alt=""
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${className} shrink-0 rounded-full object-cover object-top`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${className} ${textClassName} inline-flex shrink-0 items-center justify-center rounded-full bg-brand-pink font-label text-accent ring-2 ring-surface`}
    >
      {initials(name)}
    </span>
  );
}
