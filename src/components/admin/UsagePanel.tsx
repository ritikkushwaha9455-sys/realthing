import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { formatCount, timeAgo } from '../../lib/format';
import { MEDIA_WORKER_URL } from '../../lib/r2';
import { cleanUpExpiredStories, exactTime, fetchUsage, formatBytes, formatDay, supabaseProjectRef } from '../../services/admin';
import { Icon } from '../ui/Icon';
import { UserName } from '../ui/UserName';
import { BarList, DayBars, PanelError, SectionTitle, StatTile, TwoLines, UsageMeter } from './charts';
import { loadLimits } from './limits';
import { R2Section } from './R2Section';
import { useAdminQuery } from './useAdminQuery';

const BUCKETS: Record<string, string> = {
  'post-media': 'Post photos, reels & songs',
  avatars: 'Profile pictures',
  'chat-media': 'Message attachments',
  stories: 'Story photos & videos',
};
const KINDS: Record<string, [string, string]> = {
  photos: ['Photos', 'image'],
  videos: ['Videos', 'movie'],
  audio: ['Audio', 'music_note'],
  other: ['Other files', 'description'],
};

function Estimate() {
  return <span className="ml-1 rounded-full bg-surface-secondary px-1.5 py-0.5 font-label text-[11px] text-on-surface-variant">estimate</span>;
}

export function UsagePanel({ refreshKey }: { refreshKey: number }) {
  const { toast } = useToast();
  const usage = useAdminQuery(fetchUsage, [refreshKey]);
  const [cleaning, setCleaning] = useState<number | null>(null);
  const u = usage.data;
  const loading = usage.loading && !u;
  const limits = loadLimits();
  const ref = supabaseProjectRef();
  const dashboardUrl = ref ? `https://supabase.com/dashboard/project/${ref}` : 'https://supabase.com/dashboard';
  const bucket = (id: string) => u?.storage?.buckets.find((b) => b.bucket === id);
  const kind = (id: string) => u?.storage?.kinds.find((k) => k.kind === id);
  const cleanup = u?.storiesCleanup;
  const reclaimable = cleanup ? cleanup.expiredBytes + cleanup.orphanBytes : 0;
  const reclaimFiles = cleanup ? cleanup.expiredFiles + cleanup.orphanFiles : 0;

  async function freeUpSpace() {
    setCleaning(0);
    try {
      const result = await cleanUpExpiredStories((files) => setCleaning(files));
      toast(result.files || result.rows ? `Freed ${formatBytes(result.bytes)} · ${formatCount(result.files)} files, ${formatCount(result.rows)} expired stories removed` : 'Nothing to clean up');
      usage.reload();
    } catch (problem) {
      toast(errorMessage(problem, 'Clean-up failed. Run the latest SQL update and try again.'));
    } finally {
      setCleaning(null);
    }
  }

  return (
    <div className="flex flex-col gap-lg">
      <section aria-label="Official usage" className="card flex flex-col gap-sm p-md md:flex-row md:items-center">
        <Icon name="info" className="text-[20px] text-on-surface-variant" />
        <p className="flex-1 font-body text-body-md text-on-surface">
          Database and file sizes below are measured live from your database. <strong className="font-label">Bandwidth (data transfer), realtime connections and billing quotas</strong> are only
          available in Supabase’s own Usage page.
          <span className="block font-body text-body-sm text-on-surface-variant">The button opens your Supabase project; then choose your organization’s <em>Usage</em> page.</span>
        </p>
        <a href={dashboardUrl} target="_blank" rel="noopener noreferrer" className="btn-primary shrink-0 py-2.5">
          Open Supabase Usage Dashboard
          <Icon name="external" className="text-[16px]" />
        </a>
      </section>

      {usage.error && <PanelError message={usage.error} onRetry={usage.reload} />}

      <SectionTitle note={u ? `Measured ${timeAgo(u.measuredAt)} (${exactTime(u.measuredAt)}). Limits: Supabase Free plan unless you changed them in Settings.` : undefined}>Plan limits</SectionTitle>
      <div className="grid grid-cols-1 gap-md md:grid-cols-2">
        <UsageMeter loading={loading} icon="database" label="Database size" used={u?.database.bytes ?? null} limit={limits.databaseMb * 1024 ** 2} format={formatBytes} />
        <UsageMeter loading={loading} icon="hard_drive" label={MEDIA_WORKER_URL ? 'File storage (Supabase)' : 'File storage'} used={u?.storage?.totalBytes ?? null} limit={limits.storageGb * 1024 ** 3} format={formatBytes} note={u?.storage ? `${formatCount(u.storage.totalFiles)} files` : u ? 'Storage sizes could not be read.' : undefined} />
        <UsageMeter
          loading={loading}
          icon="group"
          label="Monthly active users"
          used={u?.users.signedIn30d ?? null}
          limit={limits.monthlyUsers}
          format={formatCount}
          note={<span>People who signed in during the last 30 days<Estimate /></span>}
        />
        <UsageMeter
          icon="zap"
          label="Bandwidth (data transfer)"
          used={null}
          limit={null}
          format={formatBytes}
          note={
            <span>
              Not visible from the database. Your plan allows {limits.egressGb} GB per month — check the real figure on{' '}
              <a href={dashboardUrl} target="_blank" rel="noopener noreferrer" className="underline">Supabase</a>.
            </span>
          }
        />
      </div>

      <R2Section refreshKey={refreshKey} />

      <SectionTitle>Database</SectionTitle>
      <div className="grid grid-cols-2 gap-sm md:grid-cols-3 md:gap-md">
        <StatTile loading={loading} icon="database" label="Total size" value={u ? formatBytes(u.database.bytes) : null} />
        <StatTile loading={loading} icon="description" label="Records (all tables)" value={u?.database.records} note={<Estimate />} />
        <StatTile loading={loading} icon="dashboard" label="Biggest table" value={u?.database.tables[0]?.name ?? null} note={u?.database.tables[0] ? formatBytes(u.database.tables[0].bytes) : undefined} />
      </div>
      <BarList
        loading={loading}
        title="Size by table"
        items={(u?.database.tables ?? []).map((t) => ({ label: t.name, value: t.bytes, note: `${formatCount(t.rows)} rows` }))}
        format={formatBytes}
        empty="No tables found."
      />
      {u && u.history.length >= 2 ? (
        <TwoLines
          title="Growth over time"
          names={['Database', 'Files']}
          data={u.history.map((h) => ({ day: h.day, a: h.dbBytes, b: h.storageBytes ?? 0 }))}
          format={formatBytes}
          note="One measurement per day."
        />
      ) : (
        <section aria-label="Growth over time" className="card-section">
          <h3 className="font-title text-title-md text-on-surface">Growth over time</h3>
          <p className="rounded-md bg-surface-secondary p-md font-body text-body-sm text-on-surface-variant">
            Historical data unavailable. Size tracking started {u?.history[0] ? formatDay(u.history[0].day, true) : 'today'}; a new point is saved every day (automatically if pg_cron is on, otherwise whenever this page is opened).
          </p>
        </section>
      )}

      <SectionTitle>Media storage</SectionTitle>
      <div className="grid grid-cols-2 gap-sm md:grid-cols-4 md:gap-md">
        <StatTile loading={loading} icon="hard_drive" label="All media" value={u?.storage ? formatBytes(u.storage.totalBytes) : null} note={u?.storage ? `${formatCount(u.storage.totalFiles)} files` : undefined} />
        <StatTile loading={loading} icon="image" label="Photos" value={u?.storage ? formatBytes(kind('photos')?.bytes ?? 0) : null} note={`${formatCount(kind('photos')?.files ?? 0)} files`} />
        <StatTile loading={loading} icon="movie" label="Videos" value={u?.storage ? formatBytes(kind('videos')?.bytes ?? 0) : null} note={`${formatCount(kind('videos')?.files ?? 0)} files`} />
        <StatTile loading={loading} icon="music_note" label="Audio" value={u?.storage ? formatBytes(kind('audio')?.bytes ?? 0) : null} note={`${formatCount(kind('audio')?.files ?? 0)} files`} />
        <StatTile loading={loading} icon="stories" label="Story media" value={u?.storage ? formatBytes(bucket('stories')?.bytes ?? 0) : null} note={`${formatCount(bucket('stories')?.files ?? 0)} files`} />
        <StatTile loading={loading} icon="account_circle" label="Profile pictures" value={u?.storage ? formatBytes(bucket('avatars')?.bytes ?? 0) : null} note={`${formatCount(bucket('avatars')?.files ?? 0)} files`} />
        <StatTile loading={loading} icon="attach" label="Message attachments" value={u?.storage ? formatBytes(bucket('chat-media')?.bytes ?? 0) : null} note={`${formatCount(bucket('chat-media')?.files ?? 0)} files`} />
        <StatTile loading={loading} icon="photo_library" label="Post media" value={u?.storage ? formatBytes(bucket('post-media')?.bytes ?? 0) : null} note={`${formatCount(bucket('post-media')?.files ?? 0)} files`} />
      </div>
      <div className="grid grid-cols-1 gap-md xl:grid-cols-2">
        <BarList
          loading={loading}
          title="By bucket"
          items={(u?.storage?.buckets ?? []).map((b) => ({ label: BUCKETS[b.bucket] ?? b.bucket, value: b.bytes, note: `+${formatBytes(b.bytes7d)} this week` }))}
          format={formatBytes}
          empty="No files yet."
        />
        <BarList
          loading={loading}
          title="By file type"
          items={(u?.storage?.kinds ?? []).map((k) => ({ label: KINDS[k.kind]?.[0] ?? k.kind, icon: KINDS[k.kind]?.[1], value: k.bytes, note: `${formatCount(k.files)} files` }))}
          format={formatBytes}
          empty="No files yet."
        />
      </div>
      <DayBars loading={loading} title="Uploaded per day (last 30 days)" data={(u?.storage?.uploadsByDay ?? []).map((d) => ({ day: d.day, value: d.bytes }))} format={formatBytes} note="Files that are still stored. This is storage growth, not bandwidth." />
      <section aria-label="Who uses the most space" className="card-section">
        <h3 className="font-title text-title-md text-on-surface">Who uses the most space</h3>
        {!u?.storage?.topUsers.length ? (
          <p className="font-body text-body-md text-on-surface-variant">{loading ? 'Loading…' : 'No files yet.'}</p>
        ) : (
          <ul className="divide-y divide-outline-variant">
            {u.storage.topUsers.map((person) => (
              <li key={person.handle} className="flex items-center justify-between gap-sm py-sm font-body text-body-md">
                <UserName user={{ handle: person.handle, isVerified: person.is_verified }} className="font-label text-on-surface" />
                <span className="text-on-surface-variant">{formatCount(person.files)} files · <strong className="font-label text-on-surface">{formatBytes(person.bytes)}</strong></span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <SectionTitle>Free up space</SectionTitle>
      <section aria-label="Expired stories" className="card flex flex-col gap-sm p-md md:flex-row md:items-center">
        <Icon name="stories" className="text-[20px] text-on-surface-variant" />
        <div className="flex-1 font-body text-body-md text-on-surface">
          {cleanup ? (
            reclaimFiles || cleanup.expiredRows ? (
              <>
                Expired stories still use <strong className="font-label">{formatBytes(reclaimable)}</strong> ({formatCount(reclaimFiles)} files, {formatCount(cleanup.expiredRows)} expired stories).
                <span className="block text-body-sm text-on-surface-variant">Nobody can see them any more. Removing them can’t be undone.</span>
              </>
            ) : (
              'No expired story files to remove.'
            )
          ) : (
            <span className="text-on-surface-variant">{loading ? 'Checking…' : 'Stories are not set up on this database.'}</span>
          )}
        </div>
        <button type="button" onClick={freeUpSpace} disabled={cleaning !== null || !cleanup || (!reclaimFiles && !cleanup.expiredRows)} className="btn-secondary shrink-0">
          {cleaning !== null ? `Removing… ${cleaning} files` : 'Free up space'}
        </button>
      </section>
      <section aria-label="Realtime" className="card flex items-start gap-sm p-md">
        <Icon name="zap" className="mt-0.5 text-[18px] text-on-surface-variant" />
        <p className="font-body text-body-md text-on-surface">
          Realtime (live chat updates): message counts are in <Link to="/admin/messages" className="underline">Messages overview</Link>. Realtime connections and events are only reported by Supabase — see the Usage page.
        </p>
      </section>
    </div>
  );
}
