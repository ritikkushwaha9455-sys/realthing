import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ModerationPanel } from '../components/admin/ModerationPanel';
import { OverviewPanel } from '../components/admin/OverviewPanel';
import { UsersPanel } from '../components/admin/UsersPanel';
import { VerificationPanel } from '../components/admin/VerificationPanel';
import { Icon } from '../components/ui/Icon';
import { LoadingCard, StatusCard } from '../components/ui/StatusCard';
import { useAuth } from '../context/AuthContext';
import { usePageMeta } from '../hooks/usePageMeta';

type Tab = 'overview' | 'users' | 'reports' | 'verification';
const TABS: { value: Tab; label: string; icon: string }[] = [
  { value: 'overview', label: 'Overview', icon: 'dashboard' },
  { value: 'users', label: 'Users', icon: 'group' },
  { value: 'reports', label: 'Reports', icon: 'flag' },
  { value: 'verification', label: 'Verification', icon: 'verified_user' },
];

/** Admin dashboard: numbers, members and reports. Only for accounts in the admins table. */
export function AdminPage() {
  usePageMeta('Dashboard · realfeed.');
  const { isAdmin, loading } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab: Tab = TABS.some((item) => item.value === params.get('tab')) ? (params.get('tab') as Tab) : 'overview';
  const [refreshKey, setRefreshKey] = useState(0);
  const [updatedAt, setUpdatedAt] = useState(() => new Date());

  const openTab = (next: Tab) => setParams(next === 'overview' ? {} : { tab: next }, { replace: true });

  function refresh() {
    setRefreshKey((key) => key + 1);
    setUpdatedAt(new Date());
  }

  if (loading) return <LoadingCard />;
  if (!isAdmin) {
    return (
      <StatusCard
        icon="shield_person"
        title="This page is for admins."
        text="Ask the site owner if you think you should have access."
        action={<Link to="/" className="btn-primary py-2.5">Go to the feed</Link>}
      />
    );
  }

  return (
    <>
      <section className="flex flex-wrap items-end justify-between gap-md">
        <div className="flex flex-col gap-xs">
          <p className="font-label text-label-md uppercase text-accent">Admin</p>
          <h1 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">Dashboard</h1>
          <p className="font-body text-body-md text-on-surface-variant">Everything happening on realfeed., at a glance.</p>
        </div>
        <div className="flex items-center gap-sm">
          <span className="hidden font-body text-body-sm text-on-surface-variant sm:inline">
            Updated {updatedAt.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
          </span>
          <button type="button" onClick={refresh} className="pill-outline">
            <Icon name="refresh" className="text-[18px]" />
            Refresh
          </button>
        </div>
      </section>

      <div role="group" aria-label="Dashboard sections" className="flex flex-wrap items-center gap-xs">
        {TABS.map((item) => (
          <button key={item.value} type="button" onClick={() => openTab(item.value)} aria-pressed={tab === item.value} className="tab-pill inline-flex items-center gap-xs">
            <Icon name={item.icon} className="text-[18px]" />
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && <OverviewPanel refreshKey={refreshKey} onOpenReports={() => openTab('reports')} />}
      {tab === 'users' && <UsersPanel refreshKey={refreshKey} />}
      {tab === 'reports' && <ModerationPanel refreshKey={refreshKey} />}
      {tab === 'verification' && <VerificationPanel refreshKey={refreshKey} />}
    </>
  );
}
