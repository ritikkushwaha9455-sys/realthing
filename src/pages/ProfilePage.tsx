import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PostGrid } from '../components/posts/PostGrid';
import { AdminProfileActions } from '../components/profile/AdminProfileActions';
import { EditProfileModal } from '../components/profile/EditProfileModal';
import { FollowListSheet } from '../components/profile/FollowListSheet';
import { ProfileHeader } from '../components/profile/ProfileHeader';
import { LoadingCard, StatusCard } from '../components/ui/StatusCard';
import { useAuth } from '../context/AuthContext';
import { useComposer } from '../context/ComposerContext';
import { useToast } from '../context/ToastContext';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { usePageMeta } from '../hooks/usePageMeta';
import { usePostList } from '../hooks/usePostList';
import { formatCount, pluralize } from '../lib/format';
import { fetchProfilePosts, fetchSavedPosts, type ProfileTab } from '../services/posts';
import { fetchProfileByHandle, resolveHandle, fetchProfileStats, type ProfileStats } from '../services/profiles';
import { fetchFollowStatus, type FollowListKind } from '../services/social';
import { SCHEDULED_CHANGED, countScheduled } from '../services/scheduled';
import type { FollowStatus, Post, Profile } from '../types/models';

const TABS: { value: ProfileTab; label: string }[] = [
  { value: 'all', label: 'All posts' },
  { value: 'photo', label: 'Photos' },
  { value: 'thought', label: 'Thoughts' },
  { value: 'saved', label: 'Saved' },
];

/** /profile (yours) and /u/:handle (anyone's). */
export function ProfilePage() {
  const { handle } = useParams();
  const { user, profile: myProfile, isAdmin } = useAuth();
  const { toast } = useToast();
  const { onPostCreated } = useComposer();
  const [params] = useSearchParams();
  const query = useDebouncedValue((params.get('q') ?? '').trim(), 300);

  const [profile, setProfile] = useState<Profile | null>(null);
  const navigate = useNavigate();
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [stats, setStats] = useState<ProfileStats | null>(null);
  const [followStatus, setFollowStatus] = useState<FollowStatus>('none');
  const [tab, setTab] = useState<ProfileTab>('all');
  const [editing, setEditing] = useState(false);
  const [listKind, setListKind] = useState<FollowListKind | null>(null);

  const viewerId = user?.id ?? null;
  const isOwn = Boolean(profile && viewerId === profile.id);
  const [scheduledCount, setScheduledCount] = useState(0);
  // Your own profile shows how many posts are waiting to be shared (like Instagram's scheduled content).
  useEffect(() => {
    if (!isOwn) {
      setScheduledCount(0);
      return;
    }
    let active = true;
    const refresh = () => void countScheduled().then((count) => active && setScheduledCount(count));
    refresh();
    window.addEventListener(SCHEDULED_CHANGED, refresh);
    return () => {
      active = false;
      window.removeEventListener(SCHEDULED_CHANGED, refresh);
    };
  }, [isOwn]);

  usePageMeta(profile ? `${profile.displayName} (@${profile.handle}) · realfeed.` : 'Profile · realfeed.', profile?.bio || undefined);

  // Load the profile being viewed.
  useEffect(() => {
    if (!handle || (myProfile && handle.toLowerCase() === myProfile.handle)) {
      if (myProfile) {
        setProfile(myProfile);
        setState('ready');
      }
      return;
    }
    let active = true;
    setState('loading');
    setTab('all');
    fetchProfileByHandle(handle.toLowerCase())
      .then(async (found) => {
        if (!active) return;
        if (!found) {
          // An old username (or different capitals): send people to the current profile.
          const current = await resolveHandle(handle);
          if (active && current && current !== handle) {
            navigate(`/u/${current}`, { replace: true });
            return;
          }
        }
        if (!active) return;
        setProfile(found);
        setState(found ? 'ready' : 'missing');
      })
      .catch(() => active && setState('error'));
    return () => {
      active = false;
    };
  }, [handle, myProfile, navigate]);

  const profileId = profile?.id ?? null;

  // Counts and the viewer's follow status.
  useEffect(() => {
    if (!profileId) return;
    let active = true;
    fetchProfileStats(profileId)
      .then((next) => active && setStats(next))
      .catch((error) => console.error('Could not load profile counts', error));
    if (viewerId && viewerId !== profileId) {
      fetchFollowStatus(viewerId, profileId)
        .then((status) => active && setFollowStatus(status))
        .catch((error) => console.error('Could not load follow status', error));
    } else {
      setFollowStatus('none');
    }
    return () => {
      active = false;
    };
  }, [profileId, viewerId]);

  const canSeePosts = Boolean(profile && (isOwn || isAdmin || !profile.isPrivate || followStatus === 'accepted'));

  const load = useMemo(() => {
    if (!profileId || !canSeePosts) return null;
    if (tab === 'saved') return isOwn && viewerId ? (offset: number) => fetchSavedPosts(viewerId, offset) : null;
    return (offset: number) => fetchProfilePosts(profileId, tab, query, offset, viewerId);
  }, [profileId, canSeePosts, tab, isOwn, viewerId, query]);

  const list = usePostList(load);

  useEffect(
    () =>
      onPostCreated((post) => {
        if (!isOwn) return;
        setStats((current) => (current ? { ...current, posts: current.posts + 1 } : current));
        if (tab === 'all' || tab === post.type || (tab === 'thought' && post.type === 'poll')) list.prependPost(post);
      }),
    [onPostCreated, isOwn, tab, list.prependPost],
  );

  const handleDeleted = useCallback(
    (post: Post) => {
      list.removePost(post);
      if (post.author.id === profileId) setStats((current) => (current ? { ...current, posts: Math.max(0, current.posts - 1) } : current));
    },
    [list.removePost, profileId],
  );

  function changeFollow(next: FollowStatus) {
    setStats((current) => {
      if (!current) return current;
      const delta = (next === 'accepted' ? 1 : 0) - (followStatus === 'accepted' ? 1 : 0);
      return { ...current, followers: Math.max(0, current.followers + delta) };
    });
    setFollowStatus(next);
  }

  async function shareProfile() {
    if (!profile) return;
    const url = `${window.location.origin}/u/${profile.handle}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${profile.displayName} on realfeed.`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast('Profile link copied');
    } catch (error) {
      if ((error as DOMException)?.name !== 'AbortError') toast(`Copy this link: ${url}`);
    }
  }

  if (state === 'loading' || (!profile && state === 'ready')) return <LoadingCard label="Loading profile…" />;
  if (state === 'error') {
    return <StatusCard icon="cloud_off" title="This profile didn’t load." text="Check your connection, then refresh the page." />;
  }
  if (state === 'missing' || !profile) {
    return (
      <StatusCard
        icon="person_off"
        title="This profile isn’t here."
        text="The link may be wrong, or the account may be paused."
        action={<Link to="/" className="btn-primary py-2.5">Go to the feed</Link>}
      />
    );
  }

  const tabs = isOwn ? TABS : TABS.filter((item) => item.value !== 'saved');
  const countLabel =
    tab === 'all' && stats
      ? `${formatCount(stats.posts)} ${pluralize(stats.posts, 'moment', 'moments')} shared`
      : list.status === 'ready'
        ? `${list.posts.length}${list.hasMore ? '+' : ''} ${tab === 'saved' ? 'saved' : pluralize(list.posts.length, 'post', 'posts')}`
        : '';

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-lg">
      <ProfileHeader
        profile={profile}
        stats={stats}
        isOwn={isOwn}
        scheduledCount={isOwn ? scheduledCount : 0}
        followStatus={followStatus}
        onFollowChange={changeFollow}
        onEdit={() => setEditing(true)}
        onShare={shareProfile}
        onOpenList={canSeePosts ? (kind) => (viewerId ? setListKind(kind) : navigate(`/login?next=${encodeURIComponent(window.location.pathname)}`)) : undefined}
      />
      {isAdmin && !isOwn && <AdminProfileActions profile={profile} />}
      {profile && listKind && (
        <FollowListSheet
          open
          kind={listKind}
          onKindChange={setListKind}
          profileId={profile.id}
          handle={profile.handle}
          isOwn={isOwn}
          counts={stats ? { followers: stats.followers, following: stats.following } : null}
          onClose={() => setListKind(null)}
          onCountsChange={(delta) =>
            setStats((current) =>
              current
                ? {
                    ...current,
                    followers: Math.max(0, current.followers + (delta.followers ?? 0)),
                    following: Math.max(0, current.following + (delta.following ?? 0)),
                  }
                : current,
            )
          }
        />
      )}

      {canSeePosts ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-md pt-xs">
            <div role="group" aria-label="Profile content" className="flex flex-wrap items-center gap-xs">
              {tabs.map((item) => (
                <button key={item.value} type="button" onClick={() => setTab(item.value)} aria-pressed={tab === item.value} className="tab-pill">
                  {item.label}
                </button>
              ))}
            </div>
            <p aria-live="polite" className="font-body text-body-sm tabular-nums text-on-surface-variant">
              {countLabel}
            </p>
          </div>

          <PostGrid
            label={`${profile.displayName} posts`}
            posts={list.posts}
            status={list.status}
            hasMore={list.hasMore}
            loadingMore={list.loadingMore}
            onLoadMore={list.loadMore}
            onRetry={list.reload}
            onChange={list.replacePost}
            onDeleted={handleDeleted}
            badgeFor={tab === 'saved' ? () => 'Saved by you' : undefined}
            empty={
              tab === 'saved' ? (
                <StatusCard icon="bookmark" title="Nothing saved yet." text="Tap the bookmark on any post to keep it here." />
              ) : query ? (
                <StatusCard icon="search_off" title="No posts match that." text="Try another word, or clear the search." />
              ) : (
                <StatusCard
                  icon="eco"
                  title={isOwn ? 'Your first moment goes here.' : 'No moments yet.'}
                  text={isOwn ? 'Share a thought, photo, reel, song or poll.' : `${profile.displayName} hasn’t shared anything here yet.`}
                />
              )
            }
          />
        </>
      ) : (
        <StatusCard
          icon="lock"
          title="This account is private."
          text={
            followStatus === 'pending'
              ? `Your request is waiting for @${profile.handle} to approve it.`
              : `Follow @${profile.handle} to see their moments.`
          }
        />
      )}

      {isOwn && <EditProfileModal open={editing} profile={profile} onClose={() => setEditing(false)} onSaved={setProfile} />}
    </div>
  );
}
