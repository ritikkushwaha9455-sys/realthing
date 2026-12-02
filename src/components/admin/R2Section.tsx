import type { ReactNode } from 'react';
import { formatCount, timeAgo } from '../../lib/format';
import { MEDIA_WORKER_URL, R2_UPLOADS, r2AdminUsage, r2Health, type CloudflareUsage } from '../../lib/r2';
import { fetchR2Usage, formatBytes } from '../../services/admin';
import { Icon } from '../ui/Icon';
import { BarList, PanelError, SectionTitle, UsageMeter } from './charts';
import { useAdminQuery } from './useAdminQuery';

/** Cloudflare's free allowance each month (R2 Standard) and the Workers Free plan daily limit. */
export const R2_FREE = { storageGb: 10, classA: 1_000_000, classB: 10_000_000, workerRequestsPerDay: 100_000 };
const PRICE = { storageGbMonth: 0.015, classAPerMillion: 4.5, classBPerMillion: 0.36 };
const GB = 1024 ** 3;
const BUCKETS: Record<string, string> = {
  'post-media': 'Post photos, reels & songs',
  avatars: 'Profile pictures',
  'chat-media': 'Message attachments',
  stories: 'Story photos & videos',
};
const CF_R2 = 'https://dash.cloudflare.com/?to=/:account/r2/overview';
const CF_BILLING = 'https://dash.cloudflare.com/?to=/:account/billing';

const usd = (value: number) => `$${value.toFixed(2)}`;

function CheckRow({ ok, optional, label, hint }: { ok: boolean | null; optional?: boolean; label: string; hint?: ReactNode }) {
  const state = ok === null ? 'wait' : ok ? 'ok' : optional ? 'optional' : 'bad';
  return (
    <li className="flex items-start gap-sm py-1.5">
      <span
        aria-hidden="true"
        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[13px] ${
          state === 'ok' ? 'bg-[#15803D] text-white' : state === 'bad' ? 'bg-error text-on-error' : state === 'optional' ? 'bg-surface-secondary text-on-surface-variant' : 'animate-pulse bg-surface-secondary'
        }`}
      >
        {state === 'ok' && <Icon name="check" strokeWidth={3} />}
        {state === 'bad' && <Icon name="close" strokeWidth={3} />}
        {state === 'optional' && <Icon name="info" />}
      </span>
      <span className="min-w-0 font-body text-body-sm text-on-surface">
        <span className="sr-only">{state === 'ok' ? 'Done: ' : state === 'bad' ? 'Not done: ' : state === 'optional' ? 'Optional: ' : 'Checking: '}</span>
        {label}
        {hint && state !== 'ok' && <span className="block text-on-surface-variant">{hint}</span>}
      </span>
    </li>
  );
}

function estimateBill(storageBytes: number | null, classA: number | null, classB: number | null) {
  const storage = Math.max(0, (storageBytes ?? 0) / GB - R2_FREE.storageGb) * PRICE.storageGbMonth;
  const a = Math.max(0, (classA ?? 0) - R2_FREE.classA) / 1_000_000 * PRICE.classAPerMillion;
  const b = Math.max(0, (classB ?? 0) - R2_FREE.classB) / 1_000_000 * PRICE.classBPerMillion;
  return { storage, a, b, total: storage + a + b };
}

/** Admin → Storage & usage: everything about Cloudflare R2 against the free allowance. */
export function R2Section({ refreshKey }: { refreshKey: number }) {
  const health = useAdminQuery(r2Health, [refreshKey]);
  const db = useAdminQuery(() => (MEDIA_WORKER_URL ? fetchR2Usage() : Promise.resolve(null)), [refreshKey]);
  const live = useAdminQuery<CloudflareUsage>(() => (MEDIA_WORKER_URL ? r2AdminUsage(refreshKey > 0) : Promise.resolve({ analytics: false })), [refreshKey]);
  if (!MEDIA_WORKER_URL) return null;

  const h = health.data;
  const cf = live.data?.analytics ? live.data : null;
  const fromCloudflare = Boolean(cf?.storage);
  const storedBytes = cf?.storage?.bytes ?? db.data?.totalBytes ?? null;
  const storedFiles = cf?.storage?.objects ?? db.data?.totalFiles ?? null;
  const classA = cf?.operations?.classA ?? db.data?.uploadsThisMonth ?? null;
  const classB = cf?.operations?.classB ?? null;
  const workerToday = cf?.workers?.requestsToday ?? null;
  const bill = estimateBill(storedBytes, classA, classB);
  const loading = (db.loading && !db.data) || (live.loading && !live.data);
  const leftGb = storedBytes === null ? null : Math.max(0, R2_FREE.storageGb - storedBytes / GB);

  return (
    <>
      <SectionTitle
        note={
          fromCloudflare
            ? `Numbers from Cloudflare (your whole account), ${cf?.measuredAt ? `updated ${timeAgo(cf.measuredAt)}` : 'just now'}. Month = calendar month (UTC); your Cloudflare billing date may differ.`
            : 'Sizes counted by Realfeed when files are uploaded. Connect Cloudflare’s own numbers (below) to also see views and Worker requests.'
        }
      >
        Cloudflare R2 · {R2_FREE.storageGb} GB free
      </SectionTitle>

      <section aria-label="R2 connection check" className="card flex flex-col gap-xs p-md">
        <h3 className="font-title text-title-md text-on-surface">Connection check</h3>
        <ul className="grid grid-cols-1 gap-x-lg md:grid-cols-2">
          <CheckRow ok={h ? h.reachable : null} label="Media Worker is online" hint={`Couldn’t open ${MEDIA_WORKER_URL}. Check the address in .env (npm run connect).`} />
          <CheckRow ok={h ? h.bucketConnected : null} label="R2 bucket realfeed-media connected" hint="Create the bucket in Cloudflare, then run npm run deploy in cloudflare/media-worker." />
          <CheckRow ok={h ? h.secretsSet : null} label="Worker secrets set" hint="Run npm run setup in cloudflare/media-worker." />
          <CheckRow ok={db.loading && !db.data && !db.error ? null : db.data !== null && !db.error} label="Supabase SQL installed" hint="Run supabase/upgrade-r2-media.sql in the Supabase SQL Editor." />
          <CheckRow ok={R2_UPLOADS} label={R2_UPLOADS ? 'New uploads go to R2' : 'New uploads go to Supabase (R2 uploads are off)'} hint="Turn on with npm run connect, then npm run deploy." />
          <CheckRow ok={h ? h.analyticsSet : null} optional label="Cloudflare usage numbers connected" hint="Optional: lets this page show views (Class B), Worker requests and Cloudflare’s exact storage. Run npm run analytics." />
        </ul>
      </section>

      {live.error && <PanelError message={live.error} onRetry={live.reload} />}
      {db.error && <PanelError message={db.error} onRetry={db.reload} />}
      {cf?.errors && cf.errors.length > 0 && (
        <p className="rounded-md bg-surface-secondary p-sm font-body text-body-sm text-on-surface-variant">
          Some Cloudflare numbers couldn’t be read: {cf.errors.join('; ')}.
        </p>
      )}

      <div className="grid grid-cols-1 gap-md md:grid-cols-2">
        <UsageMeter
          loading={loading}
          icon="hard_drive"
          label="R2 storage"
          used={storedBytes}
          limit={R2_FREE.storageGb * GB}
          format={formatBytes}
          note={
            storedBytes === null
              ? undefined
              : `${storedFiles === null ? '' : `${formatCount(storedFiles)} files · `}${leftGb !== null ? `${leftGb.toFixed(2)} GB of the free ${R2_FREE.storageGb} GB left` : ''}${fromCloudflare ? ' · measured by Cloudflare' : ''}`
          }
        />
        <UsageMeter
          loading={loading}
          icon="upload"
          label="Uploads & writes this month (Class A)"
          used={classA}
          limit={R2_FREE.classA}
          format={formatCount}
          note={cf?.operations ? `${formatCount(R2_FREE.classA)} free a month · from Cloudflare` : `${formatCount(R2_FREE.classA)} free a month · uploads still stored (estimate)`}
        />
        <UsageMeter
          loading={loading}
          icon="visibility"
          label="Views & reads this month (Class B)"
          used={classB}
          limit={R2_FREE.classB}
          format={formatCount}
          note={cf?.operations ? `${formatCount(R2_FREE.classB)} free a month · from Cloudflare` : 'Only Cloudflare counts views. Connect Cloudflare usage numbers (npm run analytics).'}
        />
        <UsageMeter
          loading={loading}
          icon="activity"
          label="Worker requests today"
          used={workerToday}
          limit={R2_FREE.workerRequestsPerDay}
          format={formatCount}
          note={
            cf?.workers
              ? `Free plan: ${formatCount(R2_FREE.workerRequestsPerDay)} a day, resets 00:00 UTC (5:30 am India). Above it, media stops loading until the reset; nothing is charged.`
              : 'Connect Cloudflare usage numbers to see this.'
          }
        />
      </div>

      <section aria-label="Estimated R2 bill" className="card flex flex-col gap-sm p-md md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <h3 className="font-title text-title-md text-on-surface">
            Estimated R2 bill this month: <span className={bill.total > 0 ? 'text-[#B45309] dark:text-[#F59E0B]' : 'text-[#15803D] dark:text-[#4ADE80]'}>{usd(bill.total)}</span>
          </h3>
          <p className="font-body text-body-sm text-on-surface-variant">
            {bill.total === 0
              ? 'Inside the free allowance.'
              : `Storage ${usd(bill.storage)} · Class A ${usd(bill.a)} · Class B ${usd(bill.b)}.`}{' '}
            Estimate only: storage assumes today’s size stays all month{cf?.operations ? '' : ', and views aren’t included'}. Prices: ${PRICE.storageGbMonth}/GB-month, ${PRICE.classAPerMillion}/million Class A, ${PRICE.classBPerMillion}/million Class B — check Cloudflare’s pricing page. The real amount is on Cloudflare Billing.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-sm">
          <a href={CF_R2} target="_blank" rel="noopener noreferrer" className="btn-secondary py-2.5">
            Open Cloudflare R2
            <Icon name="external" className="text-[16px]" />
          </a>
          <a href={CF_BILLING} target="_blank" rel="noopener noreferrer" className="btn-secondary py-2.5">
            Billing
            <Icon name="external" className="text-[16px]" />
          </a>
        </div>
      </section>

      {Boolean(db.data?.buckets.length) && (
        <BarList
          loading={false}
          title="R2 storage by type (counted by Realfeed)"
          items={(db.data?.buckets ?? []).map((b) => ({ label: BUCKETS[b.bucket] ?? b.bucket, value: b.bytes, note: `${formatCount(b.files)} files` }))}
          format={formatBytes}
          empty="Nothing stored in R2 yet."
        />
      )}
    </>
  );
}
