import { Link } from 'react-router-dom';
import { formatCount, joinedLabel } from '../../lib/format';
import type { ProfileStats } from '../../services/profiles';
import type { FollowStatus, Profile } from '../../types/models';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { FollowButton } from './FollowButton';
import { MessageButton } from './MessageButton';
import { VerifiedBadge } from '../ui/VerifiedBadge';

interface ProfileHeaderProps {
  profile: Profile;
  stats: ProfileStats | null;
  isOwn: boolean;
  /** Your own profile: how many posts are waiting to be shared. */
  scheduledCount?: number;
  followStatus: FollowStatus;
  onFollowChange: (status: FollowStatus) => void;
  onEdit: () => void;
  onShare: () => void;
  /** Opens the Followers / Following list. Left out when the lists are private to this viewer. */
  onOpenList?: (kind: 'followers' | 'following') => void;
}

/** Pink cover, avatar, actions, bio, details and counts from the Stitch "My Profile" screen. */
export function ProfileHeader({ profile, stats, isOwn, scheduledCount = 0, followStatus, onFollowChange, onEdit, onShare, onOpenList }: ProfileHeaderProps) {
  return (
    <section aria-label="Profile overview" className="overflow-hidden rounded-xl border border-outline-variant bg-surface shadow-sm">
      <div className="relative h-36 bg-brand-pink md:h-44" />

      <div className="px-lg pb-lg">
        <div className="-mt-12 mb-md flex flex-wrap items-end justify-between gap-md">
          <div className="relative z-10 h-24 w-24 overflow-hidden rounded-full border-4 border-surface bg-surface shadow-md">
            <Avatar name={profile.displayName} url={profile.avatarUrl} className="h-full w-full" textClassName="text-headline-md" />
          </div>
          <div className="flex flex-wrap items-center gap-sm">
            <button type="button" onClick={onShare} className="pill-outline py-2.5">
              <Icon name="ios_share" className="text-[18px]" />
              Share profile
            </button>
            {isOwn ? (
              <>
                <button type="button" onClick={onEdit} className="btn-primary py-2.5">
                  <Icon name="edit" className="text-[18px]" />
                  Edit profile
                </button>
                {scheduledCount > 0 && (
                  <Link to="/scheduled" className="pill-outline py-2.5" aria-label={`Scheduled content: ${scheduledCount}`}>
                    <Icon name="calendar_today" className="text-[18px]" />
                    Scheduled
                    <span className="rounded-full bg-surface-secondary px-1.5 font-label text-label-sm tabular-nums">{scheduledCount}</span>
                  </Link>
                )}
              </>
            ) : (
              <>
                <MessageButton userId={profile.id} name={profile.displayName} />
                <FollowButton targetId={profile.id} status={followStatus} onChange={onFollowChange} />
              </>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-sm">
          <div className="flex flex-wrap items-baseline gap-sm">
            <h1 className="break-words font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">{profile.displayName}</h1>
            <span className="inline-flex items-center gap-1 font-body text-body-md text-on-surface-variant">
              @{profile.handle}
              {profile.isVerified && <VerifiedBadge />}
            </span>
            {profile.isPrivate && (
              <span className="inline-flex items-center gap-1 rounded-full bg-surface-secondary px-2.5 py-1 font-label text-label-sm text-on-surface-variant">
                <Icon name="lock" className="text-[14px]" />
                Private
              </span>
            )}
          </div>
          {profile.bio && <p className="max-w-prose whitespace-pre-line text-pretty font-body text-body-md text-on-surface">{profile.bio}</p>}

          <div className="flex flex-wrap items-center gap-lg pt-xs text-on-surface-variant">
            <span className="inline-flex items-center gap-1 font-body text-body-sm">
              <Icon name="calendar_today" className="text-[16px]" />
              {joinedLabel(profile.createdAt)}
            </span>
          </div>

          <div className="mt-xs flex flex-wrap items-center gap-x-xl gap-y-sm border-t border-outline-variant pt-md">
            <p className="flex items-baseline gap-xs">
              <span className="font-title text-title-lg tabular-nums text-on-surface">{stats ? formatCount(stats.posts) : '–'}</span>
              <span className="font-body text-body-sm text-on-surface-variant">Posts</span>
            </p>
            {(
              [
                ['followers', 'Followers', stats?.followers],
                ['following', 'Following', stats?.following],
              ] as const
            ).map(([kind, label, value]) => {
              const body = (
                <>
                  <span className="font-title text-title-lg tabular-nums text-on-surface">{value === undefined ? '–' : formatCount(value)}</span>
                  <span className="font-body text-body-sm text-on-surface-variant">{label}</span>
                </>
              );
              return onOpenList ? (
                <button
                  key={kind}
                  type="button"
                  onClick={() => onOpenList(kind)}
                  aria-label={`${value === undefined ? '' : `${formatCount(value)} `}${label.toLowerCase()}, show list`}
                  className="-mx-1.5 flex min-h-[40px] items-center gap-xs rounded-md px-1.5 transition-colors hover:bg-surface-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {body}
                </button>
              ) : (
                <p key={kind} className="flex items-baseline gap-xs" title="Private account">
                  {body}
                </p>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
