import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AdminShell, ADMIN_TITLES, type AdminSection } from '../components/admin/AdminShell';
import { AnalyticsPanel } from '../components/admin/AnalyticsPanel';
import { ContentPanel } from '../components/admin/ContentPanel';
import { FollowsPanel } from '../components/admin/FollowsPanel';
import { HistoryPanel } from '../components/admin/HistoryPanel';
import { NotificationsAdminPanel } from '../components/admin/NotificationsAdminPanel';
import { MessagesPanel } from '../components/admin/MessagesPanel';
import { ModerationPanel } from '../components/admin/ModerationPanel';
import { OverviewPanel } from '../components/admin/OverviewPanel';
import { SettingsPanel } from '../components/admin/SettingsPanel';
import { StoriesPanel } from '../components/admin/StoriesPanel';
import { UsagePanel } from '../components/admin/UsagePanel';
import { useAdminQuery } from '../components/admin/useAdminQuery';
import { UserDetailPanel } from '../components/admin/UserDetailPanel';
import { UsersPanel } from '../components/admin/UsersPanel';
import { VerificationPanel } from '../components/admin/VerificationPanel';
import { Icon } from '../components/ui/Icon';
import { useAuth } from '../context/AuthContext';
import { usePageMeta } from '../hooks/usePageMeta';
import { fetchAnalytics, rangeFor, type DateRange, type RangeKey } from '../services/admin';

const LEGACY_TABS: Record<string, AdminSection> = { users: 'users', reports: 'reports', verification: 'verification' };

/** /admin/dashboard and /admin/:section — only for accounts in the admins table (checked on the server). */
export function AdminPage() {
  usePageMeta('Admin · Realfeed');
  const { isAdmin, adminChecked, loading, signOut } = useAuth();
  const { section: sectionParam, userId } = useParams();
  // /admin/users/:userId is one person's page inside the Users section.
  const section = userId ? 'users' : sectionParam;
  const [params] = useSearchParams();
  const { search } = useLocation();
  const navigate = useNavigate();

  const legacy = params.get('tab');
  if (legacy && LEGACY_TABS[legacy]) return <Navigate to={`/admin/${LEGACY_TABS[legacy]}`} replace />;
  // /admin/dashboard is the overview; plain /admin and unknown sections go there.
  if (!section) return <Navigate to={`/admin/dashboard${search}`} replace />;
  if (section !== 'dashboard' && !(section in ADMIN_TITLES)) return <Navigate to="/admin/dashboard" replace />;

  if (loading || !adminChecked) {
    return (
      <div className="admin-theme flex min-h-dvh items-center justify-center bg-surface-container-low">
        <Icon name="progress_activity" className="animate-spin text-[28px] text-on-surface-variant" />
        <span className="sr-only">Loading…</span>
      </div>
    );
  }
  if (!isAdmin) {
    return (
      <div className="admin-theme flex min-h-dvh items-center justify-center bg-surface-container-low px-md">
        <section className="card flex max-w-md flex-col items-center gap-md p-xl text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-secondary">
            <Icon name="shield_person" className="text-[24px] text-on-surface" />
          </span>
          <h1 className="font-headline text-headline-md text-on-surface">Admins only</h1>
          <p className="font-body text-body-md text-on-surface-variant">
            This dashboard is only for Realfeed admins. If you run this site, sign in with the owner account.
          </p>
          <div className="flex w-full flex-col gap-sm sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={() => void signOut().then(() => navigate('/admin/login', { replace: true }))}
              className="btn-primary py-2.5"
            >
              Sign in as admin
            </button>
            <Link to="/" className="btn-secondary py-2.5">Go to Realfeed</Link>
          </div>
        </section>
      </div>
    );
  }
  return <AdminDashboard section={section === 'dashboard' ? 'overview' : (section as AdminSection)} userId={userId} />;
}

function AdminDashboard({ section, userId }: { section: AdminSection; userId?: string }) {
  const [params, setParams] = useSearchParams();
  const range = rangeFor((params.get('range') as RangeKey | null) ?? '7d', params.get('from'), params.get('to'));
  const [refreshKey, setRefreshKey] = useState(0);
  const [updatedAt, setUpdatedAt] = useState(() => new Date());
  const analytics = useAdminQuery(() => fetchAnalytics(range), [range.from, range.to, refreshKey]);

  useEffect(() => {
    if (analytics.data) setUpdatedAt(new Date());
  }, [analytics.data]);

  function changeRange(next: DateRange) {
    setParams(
      (previous) => {
        const out = new URLSearchParams(previous);
        out.set('range', next.key);
        if (next.key === 'custom') {
          out.set('from', next.from);
          out.set('to', next.to);
        } else {
          out.delete('from');
          out.delete('to');
        }
        return out;
      },
      { replace: true },
    );
  }

  const badges = {
    reports: analytics.data?.totals.reportsOpen ?? 0,
    verification: analytics.data?.totals.verificationPending ?? 0,
  };

  let panel;
  switch (section) {
    case 'analytics':
      panel = <AnalyticsPanel analytics={analytics} range={range} refreshKey={refreshKey} />;
      break;
    case 'users':
      panel = userId ? <UserDetailPanel key={userId} userId={userId} refreshKey={refreshKey} /> : <UsersPanel refreshKey={refreshKey} />;
      break;
    case 'posts':
    case 'reels':
    case 'comments':
      panel = <ContentPanel key={section} kind={section} range={range} refreshKey={refreshKey} />;
      break;
    case 'stories':
      panel = <StoriesPanel analytics={analytics} refreshKey={refreshKey} />;
      break;
    case 'messages':
      panel = <MessagesPanel analytics={analytics} />;
      break;
    case 'notifications':
      panel = <NotificationsAdminPanel refreshKey={refreshKey} />;
      break;
    case 'follows':
      panel = <FollowsPanel refreshKey={refreshKey} />;
      break;
    case 'usage':
      panel = <UsagePanel refreshKey={refreshKey} />;
      break;
    case 'reports':
      panel = <ModerationPanel refreshKey={refreshKey} />;
      break;
    case 'verification':
      panel = <VerificationPanel refreshKey={refreshKey} />;
      break;
    case 'history':
      panel = <HistoryPanel refreshKey={refreshKey} />;
      break;
    case 'settings':
      panel = <SettingsPanel analytics={analytics} refreshKey={refreshKey} />;
      break;
    default:
      panel = <OverviewPanel analytics={analytics} range={range} refreshKey={refreshKey} />;
  }

  return (
    <AdminShell
      section={section}
      title={userId ? 'User details' : undefined}
      range={range}
      onRangeChange={changeRange}
      onRefresh={() => {
        setRefreshKey((key) => key + 1);
        setUpdatedAt(new Date());
      }}
      refreshing={analytics.loading}
      updatedAt={updatedAt}
      badges={badges}
    >
      {panel}
    </AdminShell>
  );
}
