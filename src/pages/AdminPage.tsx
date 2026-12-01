import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PostCard } from '../components/posts/PostCard';
import { Avatar } from '../components/ui/Avatar';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Icon } from '../components/ui/Icon';
import { LoadingCard, StatusCard } from '../components/ui/StatusCard';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { usePageMeta } from '../hooks/usePageMeta';
import { errorMessage } from '../lib/errors';
import { pluralize, timeAgo } from '../lib/format';
import { REPORT_REASONS, dismissReports, fetchOpenReports, removeReportedPost, type ReportedPost } from '../services/moderation';
import type { Post } from '../types/models';

const REASON_LABEL = Object.fromEntries(REPORT_REASONS.map((item) => [item.value, item.label]));

/** Moderation queue: reported posts, most-reported first. Only for accounts in the admins table. */
export function AdminPage() {
  usePageMeta('Moderation · realfeed.');
  const { user, isAdmin, loading } = useAuth();
  const { toast } = useToast();
  const [items, setItems] = useState<ReportedPost[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Post | null>(null);
  const userId = user?.id ?? null;

  const load = useCallback(async () => {
    if (!userId || !isAdmin) return;
    setStatus('loading');
    try {
      setItems(await fetchOpenReports(userId));
      setStatus('ready');
    } catch (error) {
      console.error('Could not load reports', error);
      setStatus('error');
    }
  }, [userId, isAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  const drop = (postId: string) => setItems((list) => list.filter((item) => item.post.id !== postId));

  async function keep(post: Post) {
    setBusyId(post.id);
    try {
      await dismissReports(post.id);
      drop(post.id);
      toast('Reports closed. The post stays up.');
    } catch (error) {
      toast(errorMessage(error, 'That didn’t work. Try again.'));
    } finally {
      setBusyId(null);
    }
  }

  async function remove() {
    if (!removing) return;
    try {
      await removeReportedPost(removing);
      drop(removing.id);
      setRemoving(null);
      toast('Post removed');
    } catch (error) {
      toast(errorMessage(error, 'The post couldn’t be removed. Try again.'));
    }
  }

  if (loading) return <LoadingCard />;
  if (!isAdmin) {
    return (
      <StatusCard
        icon="shield_person"
        title="This page is for moderators."
        text="Ask the site owner if you think you should have access."
        action={<Link to="/" className="btn-primary py-2.5">Go to the feed</Link>}
      />
    );
  }

  return (
    <>
      <section className="flex flex-col gap-xs">
        <p className="font-label text-label-md uppercase text-accent">Keep it real</p>
        <h1 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">Moderation</h1>
        <p className="font-body text-body-md text-on-surface-variant">
          Reported posts, most-reported first. Check each one against the{' '}
          <Link to="/guidelines" className="link-accent">
            community guidelines
          </Link>
          .
        </p>
      </section>

      {status === 'loading' && <LoadingCard label="Loading reports…" />}
      {status === 'error' && (
        <StatusCard
          icon="cloud_off"
          title="Reports didn’t load."
          text="Check your connection, then try again."
          action={<button type="button" onClick={() => void load()} className="btn-secondary px-md py-2">Try again</button>}
        />
      )}
      {status === 'ready' && items.length === 0 && (
        <StatusCard icon="verified_user" title="Nothing to review." text="New reports will show up here." />
      )}

      {status === 'ready' &&
        items.map(({ post, reports }) => (
          <section key={post.id} aria-label={`Reports about a post by ${post.author.displayName}`} className="card grid grid-cols-1 gap-lg p-lg md:p-xl xl:grid-cols-2">
            <h2 className="sr-only xl:col-span-2">Reported post by {post.author.displayName}</h2>
            <div className="min-w-0">
              <PostCard post={post} onChange={(next) => setItems((list) => list.map((item) => (item.post.id === next.id ? { ...item, post: next } : item)))} onDeleted={() => drop(post.id)} />
            </div>
            <div className="flex min-w-0 flex-col gap-md">
              <h3 className="font-title text-title-lg text-on-surface">
                {reports.length} {pluralize(reports.length, 'report', 'reports')}
              </h3>
              <ul className="divide-y divide-outline-variant">
                {reports.map((report) => (
                  <li key={report.id} className="flex items-start gap-sm py-sm">
                    <Avatar name={report.reporter.displayName} url={report.reporter.avatarUrl} className="h-8 w-8" />
                    <div className="min-w-0">
                      <p className="font-body text-body-sm text-on-surface-variant">
                        <span className="font-label text-label-lg text-on-surface">{REASON_LABEL[report.reason]}</span> · @{report.reporter.handle} ·{' '}
                        {timeAgo(report.createdAt)}
                      </p>
                      {report.details && <p className="whitespace-pre-line break-words font-body text-body-md text-on-surface">{report.details}</p>}
                    </div>
                  </li>
                ))}
              </ul>
              <div className="mt-auto flex flex-wrap items-center justify-end gap-sm border-t border-outline-variant pt-md">
                <button type="button" disabled={busyId === post.id} onClick={() => keep(post)} className="pill-outline py-2.5">
                  <Icon name="check" className="text-[18px]" />
                  Keep post
                </button>
                <button type="button" disabled={busyId === post.id} onClick={() => setRemoving(post)} className="btn bg-error px-lg py-2.5 text-on-error hover:opacity-90">
                  <Icon name="delete" className="text-[18px]" />
                  Remove post
                </button>
              </div>
            </div>
          </section>
        ))}

      <ConfirmDialog
        open={Boolean(removing)}
        title="Remove this post?"
        message="It will be deleted for everyone, with its files, likes and replies. This can’t be undone."
        confirmLabel="Remove post"
        danger
        onConfirm={remove}
        onClose={() => setRemoving(null)}
      />
    </>
  );
}
