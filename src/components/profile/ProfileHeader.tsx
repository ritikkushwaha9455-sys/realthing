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
  followStatus: FollowStatus;
  onFollowChange: (status: FollowStatus) => void;
  onEdit: () => void;
  onShare: () => void;
}

/** Pink cover, avatar, actions, bio, details and counts from the Stitch "My Profile" screen. */
export function ProfileHeader({ profile, stats, isOwn, followStatus, onFollowChange, onEdit, onShare }: ProfileHeaderProps) {
  return (
    <section aria-label="Profile overview" className="overflow-hidden rounded-xl border border-outline-variant bg-surface shadow-sm">
      <div className="relative flex h-36 items-start justify-end bg-brand-pink px-lg py-md md:h-44">
        <span className="-rotate-2 rounded-full border border-primary bg-brand-lime px-3.5 py-1.5 font-label text-label-md text-on-brand-lime shadow-sm">
          100% you. 0% filter.
        </span>
      </div>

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
              <button type="button" onClick={onEdit} className="btn-primary py-2.5">
                <Icon name="edit" className="text-[18px]" />
                Edit profile
              </button>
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
            <h1 className="inline-flex items-center gap-xs break-words font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
              {profile.displayName}
              {profile.isVerified && <VerifiedBadge className="h-[22px] w-[22px]" />}
            </h1>
            <span className="font-body text-body-md text-on-surface-variant">@{profile.handle}</span>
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

          <dl className="mt-xs flex flex-wrap items-center gap-xl border-t border-outline-variant pt-md">
            {(
              [
                ['Posts', stats?.posts],
                ['Following', stats?.following],
                ['Followers', stats?.followers],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="flex items-baseline gap-xs">
                <dt className="order-2 font-body text-body-sm text-on-surface-variant">{label}</dt>
                <dd className="order-1 font-title text-title-lg tabular-nums text-on-surface">{value === undefined ? '–' : formatCount(value)}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
