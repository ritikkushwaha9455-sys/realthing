import type { ProfileSummary } from '../../types/models';
import { VerifiedBadge } from './VerifiedBadge';

/** How people are named across Realfeed (Instagram-style): their username, then the blue tick if verified. */
export function UserName({ user, className = '', badgeClassName }: { user: Pick<ProfileSummary, 'handle' | 'isVerified'>; className?: string; badgeClassName?: string }) {
  return (
    <span className={`inline-flex min-w-0 max-w-full items-center gap-1 ${className}`}>
      <span className="truncate">{user.handle}</span>
      {user.isVerified && <VerifiedBadge className={badgeClassName} />}
    </span>
  );
}
