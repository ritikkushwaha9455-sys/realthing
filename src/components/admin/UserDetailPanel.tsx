import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { formatCount, timeAgo } from '../../lib/format';
import { signMediaPaths } from '../../lib/media';
import { signPaths } from '../../lib/storage';
import { ADMIN_PAGE_SIZE, deleteAccountAsAdmin, deleteStoryAsAdmin, exactTime } from '../../services/admin';
import {
  deleteCommentAsAdmin,
  deletePostAsAdmin,
  fetchAdminUserComments,
  fetchAdminUserDetail,
  fetchAdminUserPosts,
  fetchAdminUserStories,
  setLoginBlocked,
  updateCommentAsAdmin,
  updatePostAsAdmin,
  updateProfileAsAdmin,
  type AdminUserComment,
  type AdminUserDetail,
  type AdminUserPost,
  type AdminUserStory,
  type ProfileEdit,
  type UserPostKind,
} from '../../services/adminUser';
import { CATEGORY_LABELS, setVerified } from '../../services/verification';
import type { VerifiedCategory } from '../../types/models';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { UserName } from '../ui/UserName';
import { EditTextModal } from './EditTextModal';
import { HistoryPanel } from './HistoryPanel';
import { PanelError, Skeleton } from './charts';
import { Pager } from './Pager';
import { SignInBadges } from './SignInBadges';
import { useAdminQuery } from './useAdminQuery';

type Tab = 'posts' | 'comments' | 'stories' | 'history';

const POST_KINDS: [UserPostKind, string][] = [
  ['all', 'All'],
  ['photo', 'Photos'],
  ['reel', 'Reels'],
  ['thought', 'Thoughts'],
  ['song', 'Songs'],
  ['poll', 'Polls'],
];

const TYPE_LABEL: Record<string, string> = { photo: 'Photo', reel: 'Reel', thought: 'Thought', song: 'Song', poll: 'Poll' };
const TYPE_ICON: Record<string, string> = { photo: 'photo_library', reel: 'movie', thought: 'article', song: 'music_note', poll: 'ballot' };

/** "20 Dec 2026, 1:13 am · 2 hours ago" — the exact time first, so nothing has to be hovered. */
function When({ iso, prefix }: { iso: string; prefix?: string }) {
  return (
    <time dateTime={iso} className="inline-flex flex-wrap items-baseline gap-x-1">
      {prefix && <span>{prefix}</span>}
      <span className="text-on-surface">{exactTime(iso)}</span>
      <span>· {timeAgo(iso)}</span>
    </time>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-outline-variant py-sm last:border-b-0 sm:flex-row sm:gap-md">
      <dt className="w-40 shrink-0 font-label text-label-md text-on-surface-variant">{label}</dt>
      <dd className="min-w-0 break-words font-body text-body-sm text-on-surface-variant">{children}</dd>
    </div>
  );
}

function Pill({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'strong' | 'danger' }) {
  const style = tone === 'strong' ? 'bg-primary text-on-primary' : tone === 'danger' ? 'bg-error/10 text-error' : 'bg-surface-secondary text-on-surface-variant';
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 font-label text-label-sm ${style}`}>{children}</span>;
}

/** Signed links for thumbnails; missing files simply show an icon. */
function useSignedUrls(bucket: 'post-media' | 'stories', paths: (string | null)[]) {
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  const key = paths.filter(Boolean).join('|');
  useEffect(() => {
    const list = paths.filter((path): path is string => Boolean(path));
    if (!list.length) return;
    let active = true;
    (bucket === 'post-media' ? signMediaPaths(list) : signPaths('stories', list, 3600))
      .then((map) => active && setUrls(map))
      .catch(() => undefined);
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bucket, key]);
  return urls;
}

function Thumb({ url, icon, video = false }: { url?: string; icon: string; video?: boolean }) {
  return (
    <span className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-surface-secondary text-on-surface-variant">
      {url ? (
        video ? (
          <video src={url} muted playsInline preload="metadata" className="h-full w-full object-cover" />
        ) : (
          <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" />
        )
      ) : (
        <Icon name={icon} className="text-[22px]" />
      )}
      {video && <Icon name="play_arrow" className="absolute bottom-0.5 right-0.5 rounded-full bg-black/60 text-[14px] text-white" />}
    </span>
  );
}

const stillPath = (post: AdminUserPost) =>
  post.type === 'photo' ? post.mediaPath : post.type === 'reel' ? post.posterPath ?? post.mediaPath : post.type === 'song' ? post.mediaPath : null;

/** /admin/users/:userId — everything about one person on one page, with admin edits. */
export function UserDetailPanel({ userId, refreshKey }: { userId: string; refreshKey: number }) {
  const { toast } = useToast();
  const { user: me } = useAuth();
  const navigate = useNavigate();
  const detail = useAdminQuery(() => fetchAdminUserDetail(userId), [userId, refreshKey]);
  const person = detail.data;

  const [tab, setTab] = useState<Tab>('posts');
  const [editing, setEditing] = useState(false);
  const [tickOpen, setTickOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [contentKey, setContentKey] = useState(0);

  const isMe = person?.id === me?.id;

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copied`);
    } catch {
      toast('Couldn’t copy. Select the text and copy it yourself.');
    }
  }

  async function toggleBlock() {
    if (!person) return;
    try {
      await setLoginBlocked(person.id, !person.blockedUntil);
      toast(person.blockedUntil ? `@${person.handle} can log in again` : `@${person.handle} is blocked`);
      setBlockOpen(false);
      detail.reload();
    } catch (problem) {
      toast(errorMessage(problem, 'That didn’t work. Try again.'));
    }
  }

  async function removeAccount() {
    if (!person) return;
    try {
      await deleteAccountAsAdmin(person.id);
      toast(`@${person.handle} deleted`);
      navigate('/admin/users', { replace: true });
    } catch (problem) {
      toast(errorMessage(problem, 'The account could not be deleted. Try again.'));
    }
  }

  const back = (
    <Link to="/admin/users" className="inline-flex items-center gap-1 self-start font-body text-body-sm text-on-surface-variant hover:text-on-surface">
      <Icon name="arrow_back" className="text-[16px]" />
      All users
    </Link>
  );

  if (detail.error && !person) {
    return (
      <div className="flex flex-col gap-md">
        {back}
        <PanelError message={detail.error} onRetry={detail.reload} />
      </div>
    );
  }
  if (!person) {
    return (
      <div className="flex flex-col gap-md">
        {back}
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const c = person.counts;
  const stats: [string, number][] = [
    ['Photos', c.photos],
    ['Reels', c.reels],
    ['Thoughts', c.thoughts],
    ['Songs', c.songs],
    ['Polls', c.polls],
    ['Stories', c.stories],
    ['Comments', c.comments],
    ['Likes received', c.likesReceived],
    ['Likes given', c.likesGiven],
    ['Followers', c.followers],
    ['Following', c.following],
    ['Messages sent', c.messagesSent],
  ];

  return (
    <div className="flex flex-col gap-md">
      {back}

      {/* Who they are, and what an admin can do to the account */}
      <section className="card flex flex-col gap-md p-md md:p-lg" aria-label="Account">
        <div className="flex flex-col gap-md md:flex-row md:items-start">
          <Avatar name={person.displayName} url={person.avatarUrl} className="h-20 w-20 shrink-0 text-[28px]" />
          <div className="flex min-w-0 flex-1 flex-col gap-xs">
            <h2 className="break-words font-headline text-headline-md text-on-surface">{person.displayName}</h2>
            <UserName user={person} at className="font-label text-label-lg text-on-surface-variant" />
            <div className="flex flex-wrap gap-1">
              {person.isAdmin && <Pill tone="strong">Admin</Pill>}
              {person.blockedUntil && <Pill tone="danger">Login blocked</Pill>}
              {person.pausedAt && <Pill tone="danger">Paused by them</Pill>}
              {!person.emailConfirmedAt && <Pill>Email not confirmed</Pill>}
              {person.isPrivate ? <Pill>Private account</Pill> : <Pill>Public account</Pill>}
              {person.isVerified && <Pill>Verified{person.verifiedCategory ? ` · ${CATEGORY_LABELS[person.verifiedCategory as VerifiedCategory] ?? person.verifiedCategory}` : ''}</Pill>}
            </div>
            {person.bio && <p className="whitespace-pre-line break-words font-body text-body-md text-on-surface">{person.bio}</p>}
          </div>
          <div className="flex flex-wrap gap-xs md:max-w-[22rem] md:justify-end">
            <button type="button" onClick={() => setEditing(true)} className="pill-outline">
              <Icon name="edit" className="text-[16px]" />
              Edit profile
            </button>
            <button type="button" onClick={() => setTickOpen(true)} className="pill-outline">
              <Icon name="verified_user" className="text-[16px]" />
              {person.isVerified ? 'Remove tick' : 'Give tick'}
            </button>
            <Link to={`/u/${person.handle}`} className="pill-outline">
              <Icon name="external" className="text-[16px]" />
              Public profile
            </Link>
            {!person.isAdmin && !isMe && (
              <>
                <button type="button" onClick={() => setBlockOpen(true)} className="pill-outline">
                  <Icon name={person.blockedUntil ? 'how_to_reg' : 'block'} className="text-[16px]" />
                  {person.blockedUntil ? 'Unblock login' : 'Block login'}
                </button>
                <button type="button" onClick={() => setDeleteOpen(true)} className="pill-outline text-error">
                  <Icon name="delete" className="text-[16px]" />
                  Delete account
                </button>
              </>
            )}
          </div>
        </div>

        <dl className="flex flex-col">
          <Fact label="Email">
            <span className="inline-flex flex-wrap items-center gap-xs text-on-surface">
              {person.email || '—'}
              {person.email && (
                <button type="button" onClick={() => void copy(person.email, 'Email')} className="icon-btn h-7 w-7" aria-label="Copy email">
                  <Icon name="content_copy" className="text-[14px]" />
                </button>
              )}
            </span>
          </Fact>
          {person.phone && <Fact label="Phone"><span className="text-on-surface">{person.phone}</span></Fact>}
          <Fact label="Signs in with"><SignInBadges providers={person.providers} /></Fact>
          <Fact label="Joined"><When iso={person.createdAt} /></Fact>
          <Fact label="Last login">{person.lastSignInAt ? <When iso={person.lastSignInAt} /> : 'Never'}</Fact>
          <Fact label="Email confirmed">{person.emailConfirmedAt ? <When iso={person.emailConfirmedAt} /> : 'Not yet'}</Fact>
          {person.verifiedAt && <Fact label="Verified on"><When iso={person.verifiedAt} /></Fact>}
          {person.pausedAt && <Fact label="Paused on"><When iso={person.pausedAt} /></Fact>}
          {person.blockedUntil && <Fact label="Login blocked">Yes. They can’t log in until you unblock them.</Fact>}
          {person.location && <Fact label="Location"><span className="text-on-surface">{person.location}</span></Fact>}
          {c.requests > 0 && <Fact label="Follow requests">{formatCount(c.requests)} waiting</Fact>}
          <Fact label="User ID">
            <span className="inline-flex flex-wrap items-center gap-xs font-mono text-[12px]">
              {person.id}
              <button type="button" onClick={() => void copy(person.id, 'User ID')} className="icon-btn h-7 w-7" aria-label="Copy user ID">
                <Icon name="content_copy" className="text-[14px]" />
              </button>
            </span>
          </Fact>
        </dl>
      </section>

      <section aria-label="Numbers" className="grid grid-cols-2 gap-sm sm:grid-cols-3 lg:grid-cols-6">
        {stats.map(([label, value]) => (
          <div key={label} className="card flex flex-col gap-0.5 p-sm">
            <span className="font-body text-body-sm text-on-surface-variant">{label}</span>
            <span className="font-headline text-title-lg tabular-nums text-on-surface">{formatCount(value)}</span>
          </div>
        ))}
      </section>
      <p className="-mt-xs font-body text-body-sm text-on-surface-variant">Chats stay private: the dashboard shows how many messages someone sent, never what they wrote.</p>

      {/* Everything they posted */}
      <div role="tablist" aria-label="Their content" className="flex flex-wrap gap-xs">
        {([
          ['posts', `Posts & reels (${formatCount(c.photos + c.reels + c.thoughts + c.songs + c.polls)})`],
          ['comments', `Comments (${formatCount(c.comments)})`],
          ['stories', `Stories (${formatCount(c.stories)})`],
          ['history', 'History'],
        ] as [Tab, string][]).map(([value, label]) => (
          <button key={value} type="button" role="tab" aria-selected={tab === value} aria-pressed={tab === value} onClick={() => setTab(value)} className="tab-pill">
            {label}
          </button>
        ))}
      </div>
      {tab === 'posts' && <PostsTab userId={person.id} refreshKey={refreshKey + contentKey} onChanged={() => { setContentKey((k) => k + 1); detail.reload(); }} />}
      {tab === 'comments' && <CommentsTab userId={person.id} refreshKey={refreshKey + contentKey} onChanged={() => { setContentKey((k) => k + 1); detail.reload(); }} />}
      {tab === 'history' && <HistoryPanel ownerId={person.id} refreshKey={refreshKey + contentKey} />}
      {tab === 'stories' && <StoriesTab userId={person.id} refreshKey={refreshKey + contentKey} onChanged={() => { setContentKey((k) => k + 1); detail.reload(); }} />}

      <EditProfileModal open={editing} person={person} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); detail.reload(); }} />
      <TickModal open={tickOpen} person={person} onClose={() => setTickOpen(false)} onSaved={() => { setTickOpen(false); detail.reload(); }} />
      <ConfirmDialog
        open={blockOpen}
        title={person.blockedUntil ? `Unblock @${person.handle}?` : `Block @${person.handle} from logging in?`}
        message={
          person.blockedUntil
            ? 'They will be able to log in again with their email or Google.'
            : 'They won’t be able to log in, and their phones and computers are signed out within about an hour. Their profile and posts stay until you delete them. You can unblock them any time.'
        }
        confirmLabel={person.blockedUntil ? 'Unblock' : 'Block login'}
        danger={!person.blockedUntil}
        onConfirm={toggleBlock}
        onClose={() => setBlockOpen(false)}
      />
      <ConfirmDialog
        open={deleteOpen}
        title={`Delete @${person.handle}?`}
        message="Their account and everything they posted, liked, followed or sent will be removed for good. This can’t be undone."
        confirmLabel="Delete account"
        danger
        onConfirm={removeAccount}
        onClose={() => setDeleteOpen(false)}
      />
    </div>
  );
}

function ListShell({ label, loading, error, empty, total, page, onPage, onRetry, children }: {
  label: string; loading: boolean; error: string | null; empty: boolean; total: number; page: number;
  onPage: (page: number) => void; onRetry: () => void; children: ReactNode;
}) {
  return (
    <>
      {error && <PanelError message={error} onRetry={onRetry} />}
      <section aria-label={label} className="card overflow-hidden">
        {loading && empty ? (
          <div className="flex flex-col gap-sm p-md">{[0, 1, 2].map((k) => <Skeleton key={k} className="h-16 w-full" />)}</div>
        ) : empty ? (
          <p className="p-lg text-center font-body text-body-md text-on-surface-variant">Nothing here yet.</p>
        ) : (
          <ul className="divide-y divide-outline-variant">{children}</ul>
        )}
        <Pager page={page} total={total} onPage={onPage} />
      </section>
    </>
  );
}

function PostsTab({ userId, refreshKey, onChanged }: { userId: string; refreshKey: number; onChanged: () => void }) {
  const { toast } = useToast();
  const [kind, setKind] = useState<UserPostKind>('all');
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<AdminUserPost | null>(null);
  const [removing, setRemoving] = useState<AdminUserPost | null>(null);
  useEffect(() => setPage(0), [kind, userId]);
  const list = useAdminQuery(() => fetchAdminUserPosts(userId, kind, ADMIN_PAGE_SIZE, page * ADMIN_PAGE_SIZE), [userId, kind, page, refreshKey]);
  const items = list.data?.items ?? [];
  const urls = useSignedUrls('post-media', items.map(stillPath));

  async function remove() {
    if (!removing) return;
    try {
      await deletePostAsAdmin(removing);
      toast(`${TYPE_LABEL[removing.type]} deleted`);
      setRemoving(null);
      onChanged();
    } catch (problem) {
      toast(errorMessage(problem, 'It could not be deleted. Try again.'));
    }
  }

  return (
    <div className="flex flex-col gap-sm">
      <div role="group" aria-label="Type" className="flex flex-wrap gap-xs">
        {POST_KINDS.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)} className="tab-pill">{label}</button>
        ))}
      </div>
      <ListShell label="Posts and reels" loading={list.loading} error={list.error} empty={!items.length} total={list.data?.total ?? 0} page={page} onPage={setPage} onRetry={list.reload}>
        {items.map((post) => {
          const still = stillPath(post);
          const url = still ? urls.get(still) : undefined;
          return (
            <li key={post.id} className="flex flex-col gap-sm p-md sm:flex-row sm:items-start">
              <div className="flex min-w-0 flex-1 gap-sm">
                <Thumb url={url} icon={TYPE_ICON[post.type] ?? 'article'} video={post.type === 'reel' && !post.posterPath && Boolean(url)} />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <p className="flex flex-wrap items-center gap-x-xs font-body text-body-sm text-on-surface-variant">
                    <span className="font-label text-on-surface">{TYPE_LABEL[post.type]}</span>
                    <span>·</span>
                    <When iso={post.createdAt} />
                  </p>
                  {post.songTitle && <p className="font-label text-label-md text-on-surface">♪ {post.songTitle}</p>}
                  <p className="line-clamp-3 whitespace-pre-line break-words font-body text-body-md text-on-surface">
                    {post.body || <span className="text-on-surface-variant">No caption</span>}
                  </p>
                  <p className="font-body text-body-sm text-on-surface-variant">{formatCount(post.likes)} likes · {formatCount(post.comments)} comments</p>
                </div>
              </div>
              <div className="flex shrink-0 gap-xs">
                <Link to={`/post/${post.id}`} className="pill-outline min-h-[36px] px-2.5 py-1.5 text-label-sm">Open</Link>
                <button type="button" onClick={() => setEditing(post)} className="pill-outline min-h-[36px] px-2.5 py-1.5 text-label-sm">Edit</button>
                <button type="button" onClick={() => setRemoving(post)} className="pill-outline min-h-[36px] px-2.5 py-1.5 text-label-sm text-error">Delete</button>
              </div>
            </li>
          );
        })}
      </ListShell>

      <EditTextModal
        open={Boolean(editing)}
        title={editing ? `Edit ${editing.type === 'thought' || editing.type === 'poll' ? 'text' : 'caption'}` : ''}
        label={editing?.type === 'poll' ? 'Question' : editing?.type === 'thought' ? 'Text' : 'Caption'}
        initial={editing?.body ?? ''}
        required={editing?.type === 'thought' || editing?.type === 'poll'}
        onClose={() => setEditing(null)}
        onSave={async (body) => {
          if (!editing) return;
          await updatePostAsAdmin(editing.id, body);
          toast('Saved');
          setEditing(null);
          onChanged();
        }}
      />
      <ConfirmDialog
        open={Boolean(removing)}
        title={`Delete this ${removing ? TYPE_LABEL[removing.type].toLowerCase() : 'post'}?`}
        message="It will be removed for everyone, with its files, likes and comments. This can’t be undone."
        confirmLabel="Delete"
        danger
        onConfirm={remove}
        onClose={() => setRemoving(null)}
      />
    </div>
  );
}

function CommentsTab({ userId, refreshKey, onChanged }: { userId: string; refreshKey: number; onChanged: () => void }) {
  const { toast } = useToast();
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<AdminUserComment | null>(null);
  const [removing, setRemoving] = useState<AdminUserComment | null>(null);
  useEffect(() => setPage(0), [userId]);
  const list = useAdminQuery(() => fetchAdminUserComments(userId, ADMIN_PAGE_SIZE, page * ADMIN_PAGE_SIZE), [userId, page, refreshKey]);
  const items = list.data?.items ?? [];

  async function remove() {
    if (!removing) return;
    try {
      await deleteCommentAsAdmin(removing.id);
      toast('Comment deleted');
      setRemoving(null);
      onChanged();
    } catch (problem) {
      toast(errorMessage(problem, 'It could not be deleted. Try again.'));
    }
  }

  return (
    <div className="flex flex-col gap-sm">
      <ListShell label="Comments" loading={list.loading} error={list.error} empty={!items.length} total={list.data?.total ?? 0} page={page} onPage={setPage} onRetry={list.reload}>
        {items.map((comment) => (
          <li key={comment.id} className="flex flex-col gap-sm p-md sm:flex-row sm:items-start">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p className="font-body text-body-sm text-on-surface-variant"><When iso={comment.createdAt} /></p>
              <p className="whitespace-pre-line break-words font-body text-body-md text-on-surface">{comment.body}</p>
              <p className="break-words font-body text-body-sm text-on-surface-variant">
                On <Link to={`/post/${comment.postId}`} className="underline hover:text-on-surface">@{comment.postAuthorHandle}’s {(TYPE_LABEL[comment.postType] ?? 'post').toLowerCase()}</Link>
                {comment.postBody && <>: “{comment.postBody.length > 80 ? `${comment.postBody.slice(0, 80)}…` : comment.postBody}”</>}
              </p>
            </div>
            <div className="flex shrink-0 gap-xs">
              <Link to={`/post/${comment.postId}`} className="pill-outline min-h-[36px] px-2.5 py-1.5 text-label-sm">Open</Link>
              <button type="button" onClick={() => setEditing(comment)} className="pill-outline min-h-[36px] px-2.5 py-1.5 text-label-sm">Edit</button>
              <button type="button" onClick={() => setRemoving(comment)} className="pill-outline min-h-[36px] px-2.5 py-1.5 text-label-sm text-error">Delete</button>
            </div>
          </li>
        ))}
      </ListShell>

      <EditTextModal
        open={Boolean(editing)}
        title="Edit comment"
        label="Comment"
        initial={editing?.body ?? ''}
        required
        onClose={() => setEditing(null)}
        onSave={async (body) => {
          if (!editing) return;
          await updateCommentAsAdmin(editing.id, body);
          toast('Saved');
          setEditing(null);
          onChanged();
        }}
      />
      <ConfirmDialog
        open={Boolean(removing)}
        title="Delete this comment?"
        message="It will be removed for everyone. This can’t be undone."
        confirmLabel="Delete"
        danger
        onConfirm={remove}
        onClose={() => setRemoving(null)}
      />
    </div>
  );
}

function StoriesTab({ userId, refreshKey, onChanged }: { userId: string; refreshKey: number; onChanged: () => void }) {
  const { toast } = useToast();
  const [page, setPage] = useState(0);
  const [removing, setRemoving] = useState<AdminUserStory | null>(null);
  useEffect(() => setPage(0), [userId]);
  const list = useAdminQuery(() => fetchAdminUserStories(userId, ADMIN_PAGE_SIZE, page * ADMIN_PAGE_SIZE), [userId, page, refreshKey]);
  const items = list.data?.items ?? [];
  const urls = useSignedUrls('stories', items.map((story) => (story.kind === 'photo' ? story.mediaPath : null)));

  async function remove() {
    if (!removing) return;
    try {
      await deleteStoryAsAdmin({ id: removing.id, media_path: removing.mediaPath });
      toast('Story deleted');
      setRemoving(null);
      onChanged();
    } catch (problem) {
      toast(errorMessage(problem, 'It could not be deleted. Try again.'));
    }
  }

  return (
    <div className="flex flex-col gap-sm">
      <ListShell label="Stories" loading={list.loading} error={list.error} empty={!items.length} total={list.data?.total ?? 0} page={page} onPage={setPage} onRetry={list.reload}>
        {items.map((story) => {
          const live = new Date(story.expiresAt).getTime() > Date.now();
          const url = story.mediaPath ? urls.get(story.mediaPath) : undefined;
          return (
            <li key={story.id} className="flex items-start gap-sm p-md">
              {story.kind === 'text' ? (
                <span className="h-16 w-16 shrink-0 rounded-md" style={{ background: story.background }} aria-hidden="true" />
              ) : (
                <Thumb url={url} icon={story.kind === 'video' ? 'movie' : 'photo_library'} />
              )}
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 font-body text-body-sm text-on-surface-variant">
                <p className="flex flex-wrap items-center gap-xs">
                  <span className="font-label text-on-surface">{story.kind === 'text' ? 'Text story' : story.kind === 'video' ? 'Video story' : 'Photo story'}</span>
                  {live ? <Pill tone="strong">Live now</Pill> : <Pill>Expired</Pill>}
                </p>
                <p><When iso={story.createdAt} prefix="Posted" /></p>
                <p><When iso={story.expiresAt} prefix={live ? 'Ends' : 'Ended'} /></p>
              </div>
              <button type="button" onClick={() => setRemoving(story)} className="pill-outline min-h-[36px] shrink-0 px-2.5 py-1.5 text-label-sm text-error">Delete</button>
            </li>
          );
        })}
      </ListShell>
      <ConfirmDialog
        open={Boolean(removing)}
        title="Delete this story?"
        message="It will be removed for everyone, with its file. This can’t be undone."
        confirmLabel="Delete"
        danger
        onConfirm={remove}
        onClose={() => setRemoving(null)}
      />
    </div>
  );
}

function EditProfileModal({ open, person, onClose, onSaved }: { open: boolean; person: AdminUserDetail; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const blank: ProfileEdit = { displayName: person.displayName, handle: person.handle, bio: person.bio, location: person.location, isPrivate: person.isPrivate, removeAvatar: false };
  const [form, setForm] = useState<ProfileEdit>(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setForm({ displayName: person.displayName, handle: person.handle, bio: person.bio, location: person.location, isPrivate: person.isPrivate, removeAvatar: false });
      setError(null);
    }
  }, [open, person]);

  const set = <K extends keyof ProfileEdit>(key: K, value: ProfileEdit[K]) => setForm((previous) => ({ ...previous, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const handle = form.handle.trim().toLowerCase();
    if (!form.displayName.trim()) return setError('The name can’t be empty.');
    if (!/^[a-z0-9_]{3,20}$/.test(handle)) return setError('Usernames are 3–20 characters: a–z, 0–9 and _.');
    setBusy(true);
    setError(null);
    try {
      await updateProfileAsAdmin(person.id, { ...form, handle });
      toast('Profile saved');
      onSaved();
    } catch (problem) {
      setError(errorMessage(problem, 'The profile couldn’t be saved. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={`Edit @${person.handle}`} locked={busy} size="md">
      <form onSubmit={submit} className="flex flex-col gap-md">
        <div className="field">
          <label htmlFor="admin-edit-name" className="field-label">Name</label>
          <input id="admin-edit-name" value={form.displayName} onChange={(event) => set('displayName', event.target.value)} maxLength={50} className="input" />
        </div>
        <div className="field">
          <label htmlFor="admin-edit-handle" className="field-label">Username</label>
          <input id="admin-edit-handle" value={form.handle} onChange={(event) => set('handle', event.target.value)} maxLength={20} autoCapitalize="none" autoCorrect="off" spellCheck={false} className="input" />
          <span className="font-body text-body-sm text-on-surface-variant">3–20 characters: a–z, 0–9 and _. The blue tick stays.</span>
        </div>
        <div className="field">
          <label htmlFor="admin-edit-bio" className="field-label">Bio</label>
          <textarea id="admin-edit-bio" value={form.bio} onChange={(event) => set('bio', event.target.value)} maxLength={160} rows={3} className="input resize-y" />
          <span className="self-end font-body text-body-sm text-on-surface-variant">{form.bio.length}/160</span>
        </div>
        <div className="field">
          <label htmlFor="admin-edit-location" className="field-label">Location</label>
          <input id="admin-edit-location" value={form.location} onChange={(event) => set('location', event.target.value)} maxLength={60} className="input" />
        </div>
        <label className="inline-flex items-center gap-sm font-body text-body-md text-on-surface">
          <input type="checkbox" checked={form.isPrivate} onChange={(event) => set('isPrivate', event.target.checked)} />
          Private account (only approved followers see their posts)
        </label>
        {person.avatarUrl && (
          <label className="inline-flex items-center gap-sm font-body text-body-md text-on-surface">
            <input type="checkbox" checked={form.removeAvatar} onChange={(event) => set('removeAvatar', event.target.checked)} />
            Remove profile photo
          </label>
        )}
        {error && <p role="alert" className="alert-error">{error}</p>}
        <div className="flex justify-end gap-sm">
          <button type="button" onClick={onClose} disabled={busy} className="btn-secondary">Cancel</button>
          <button type="submit" disabled={busy} className="btn-primary">{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}

function TickModal({ open, person, onClose, onSaved }: { open: boolean; person: AdminUserDetail; onClose: () => void; onSaved: () => void }) {
  const { toast } = useToast();
  const [category, setCategory] = useState<VerifiedCategory>('creator');
  const [busy, setBusy] = useState(false);
  const giving = !person.isVerified;

  async function save() {
    setBusy(true);
    try {
      await setVerified(person.id, giving, giving ? category : null, giving ? 'Given from the user page' : 'Removed from the user page');
      toast(giving ? `Blue tick given to @${person.handle}` : `Blue tick removed from @${person.handle}`);
      onSaved();
    } catch (problem) {
      toast(errorMessage(problem, 'That didn’t work. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={giving ? 'Give a blue tick?' : 'Remove blue tick?'} locked={busy} size="md">
      <div className="flex flex-col gap-md">
        <p className="font-body text-body-md text-on-surface">
          {giving ? 'The tick will show next to ' : 'The tick will disappear from '}@{person.handle} everywhere.
        </p>
        {giving && (
          <div className="field">
            <label htmlFor="admin-tick-category" className="field-label">Category</label>
            <select id="admin-tick-category" value={category} onChange={(event) => setCategory(event.target.value as VerifiedCategory)} className="input">
              {(Object.keys(CATEGORY_LABELS) as VerifiedCategory[]).map((value) => (
                <option key={value} value={value}>{CATEGORY_LABELS[value]}</option>
              ))}
            </select>
          </div>
        )}
        <div className="flex justify-end gap-sm">
          <button type="button" onClick={onClose} disabled={busy} className="btn-secondary">Cancel</button>
          <button type="button" onClick={save} disabled={busy} className={giving ? 'btn-primary' : 'btn-danger'}>
            {busy ? 'Saving…' : giving ? 'Give tick' : 'Remove tick'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
