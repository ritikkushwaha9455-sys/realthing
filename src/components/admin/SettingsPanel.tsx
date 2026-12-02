import { useState, type FormEvent } from 'react';
import { useToast } from '../../context/ToastContext';
import { formatDay, fetchAdmins, SETUP_FILE, supabaseProjectRef, type AdminAnalytics } from '../../services/admin';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { UserName } from '../ui/UserName';
import { PanelError, SectionTitle, Skeleton } from './charts';
import { FREE_PLAN, loadLimits, saveLimits, type PlanLimits } from './limits';
import { useAdminQuery, type AdminQuery } from './useAdminQuery';

export function SettingsPanel({ analytics, refreshKey }: { analytics: AdminQuery<AdminAnalytics>; refreshKey: number }) {
  const { toast } = useToast();
  const admins = useAdminQuery(fetchAdmins, [refreshKey]);
  const [limits, setLimits] = useState<PlanLimits>(loadLimits);
  const ref = supabaseProjectRef();
  const t = analytics.data?.totals;

  function save(event: FormEvent) {
    event.preventDefault();
    saveLimits(limits);
    toast('Plan limits saved on this device');
  }

  const field = (key: keyof PlanLimits, label: string, unit: string) => (
    <div className="field">
      <label htmlFor={`limit-${key}`} className="field-label">{label}</label>
      <div className="flex items-center gap-xs">
        <input
          id={`limit-${key}`}
          type="number"
          min={key === 'storageGb' || key === 'egressGb' ? 0.1 : 1}
          step="any"
          required
          value={limits[key]}
          onChange={(event) => setLimits((current) => ({ ...current, [key]: Number(event.target.value) }))}
          className="input"
        />
        <span className="font-body text-body-sm text-on-surface-variant">{unit}</span>
      </div>
    </div>
  );

  const checks: [string, boolean | null, string][] = [
    ['Dashboard functions', analytics.error ? false : analytics.data ? true : null, SETUP_FILE],
    ['Messages', t ? t.messages !== null : null, 'supabase/upgrade-messages.sql'],
    ['Blue tick requests', t ? t.verificationPending !== null : null, 'supabase/upgrade-verification.sql'],
    ['Stories', t ? t.stories !== null : null, 'supabase/upgrade-stories.sql'],
    ['Visitor counting', analytics.data ? Boolean(analytics.data.trackingSince) : null, 'starts after the first visit'],
  ];

  return (
    <div className="flex flex-col gap-lg">
      <SectionTitle note="Used for the warnings on Storage & usage. Saved on this device only.">Plan limits</SectionTitle>
      <form onSubmit={save} className="card grid grid-cols-1 gap-md p-md md:grid-cols-2">
        {field('databaseMb', 'Database size', 'MB')}
        {field('storageGb', 'File storage', 'GB')}
        {field('egressGb', 'Bandwidth per month', 'GB')}
        {field('monthlyUsers', 'Monthly active users', 'users')}
        <div className="flex flex-wrap items-center gap-sm md:col-span-2">
          <button type="submit" className="btn-primary py-2.5">Save limits</button>
          <button
            type="button"
            className="btn-secondary py-2.5"
            onClick={() => {
              setLimits(FREE_PLAN);
              saveLimits(FREE_PLAN);
              toast('Back to the Free plan limits');
            }}
          >
            Use Free plan limits
          </button>
          <span className="font-body text-body-sm text-on-surface-variant">Defaults: Supabase Free plan (500 MB database, 1 GB files, 5 GB bandwidth, 50,000 monthly users). Check your plan in Supabase if you upgrade.</span>
        </div>
      </form>

      <SectionTitle note="Only these accounts can open the dashboard. The check happens on the server for every request.">Admins</SectionTitle>
      {admins.error ? (
        <PanelError message={admins.error} onRetry={admins.reload} />
      ) : (
        <section aria-label="Admins" className="card divide-y divide-outline-variant">
          {admins.loading && !admins.data ? (
            <div className="p-md"><Skeleton className="h-10 w-full" /></div>
          ) : (
            (admins.data ?? []).map((admin) => (
              <div key={admin.handle} className="flex items-center gap-sm p-md">
                <Avatar name={admin.display_name} url={admin.avatar_url} />
                <div className="min-w-0 flex-1">
                  <UserName user={{ handle: admin.handle, isVerified: admin.is_verified }} className="font-label text-label-lg text-on-surface" />
                  <p className="truncate font-body text-body-sm text-on-surface-variant">{admin.email} · admin since {formatDay(admin.added_at.slice(0, 10), true)}</p>
                </div>
              </div>
            ))
          )}
        </section>
      )}

      <SectionTitle note="What this database has set up">Setup check</SectionTitle>
      <ul className="card divide-y divide-outline-variant">
        {checks.map(([label, ok, fix]) => (
          <li key={label} className="flex items-center gap-sm p-md font-body text-body-md">
            <Icon name={ok ? 'check' : ok === false ? 'warning' : 'progress_activity'} className={`text-[18px] ${ok ? 'text-on-surface' : ok === false ? 'text-error' : 'animate-spin text-on-surface-variant'}`} />
            <span className="flex-1 text-on-surface">{label}</span>
            <span className="text-right text-body-sm text-on-surface-variant">{ok ? 'Ready' : ok === false ? `Run ${fix}` : 'Checking…'}</span>
          </li>
        ))}
      </ul>

      <SectionTitle>Links</SectionTitle>
      <div className="flex flex-wrap gap-sm">
        <a className="pill-outline" href={ref ? `https://supabase.com/dashboard/project/${ref}` : 'https://supabase.com/dashboard'} target="_blank" rel="noopener noreferrer">
          Supabase project <Icon name="external" className="text-[14px]" />
        </a>
        {ref && (
          <a className="pill-outline" href={`https://supabase.com/dashboard/project/${ref}/sql/new`} target="_blank" rel="noopener noreferrer">
            SQL Editor <Icon name="external" className="text-[14px]" />
          </a>
        )}
        <a className="pill-outline" href="https://www.google.com/adsense/" target="_blank" rel="noopener noreferrer">
          Google AdSense <Icon name="external" className="text-[14px]" />
        </a>
      </div>
    </div>
  );
}
