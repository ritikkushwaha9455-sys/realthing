import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { timeAgo } from '../../lib/format';
import { fetchProfileByHandle } from '../../services/profiles';
import { CATEGORY_LABELS, decideVerification, fetchVerificationOverview, setVerified, type VerificationOverview } from '../../services/verification';
import type { VerifiedCategory } from '../../types/models';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { LoadingCard, StatusCard } from '../ui/StatusCard';
import { VerifiedBadge } from '../ui/VerifiedBadge';

const ACTION_LABEL = { approved: 'approved', rejected: 'rejected', granted: 'granted a tick to', revoked: 'removed the tick from' };

/** Admin: review requests, grant/revoke directly, and the decision log. */
export function VerificationPanel({ refreshKey }: { refreshKey: number }) {
  const { toast } = useToast();
  const ids = useId();
  const [data, setData] = useState<VerificationOverview | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [grantHandle, setGrantHandle] = useState('');
  const [grantCategory, setGrantCategory] = useState<VerifiedCategory>('creator');
  const [grantNote, setGrantNote] = useState('');
  const [revoking, setRevoking] = useState<{ id: string; handle: string } | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let active = true;
    setStatus('loading');
    fetchVerificationOverview()
      .then((next) => {
        if (!active) return;
        setData(next);
        setStatus('ready');
      })
      .catch(() => active && setStatus('error'));
    return () => {
      active = false;
    };
  }, [refreshKey, tick]);

  async function decide(id: string, approve: boolean) {
    setBusyId(id);
    try {
      await decideVerification(id, approve, notes[id] ?? '');
      toast(approve ? 'Approved. The blue tick is live.' : 'Request rejected');
      setTick((value) => value + 1);
    } catch (failure) {
      toast(errorMessage(failure, 'That didn’t work. Try again.'));
    } finally {
      setBusyId(null);
    }
  }

  async function grant() {
    const handle = grantHandle.trim().replace(/^@/, '').toLowerCase();
    if (!handle) return;
    setBusyId('grant');
    try {
      const person = await fetchProfileByHandle(handle);
      if (!person) throw new Error(`No account called @${handle}.`);
      await setVerified(person.id, true, grantCategory, grantNote);
      toast(`@${person.handle} is now verified`);
      setGrantHandle('');
      setGrantNote('');
      setTick((value) => value + 1);
    } catch (failure) {
      toast(errorMessage(failure, 'That didn’t work. Try again.'));
    } finally {
      setBusyId(null);
    }
  }

  async function revoke() {
    if (!revoking) return;
    try {
      await setVerified(revoking.id, false, null, 'Removed by an admin');
      toast(`Removed the tick from @${revoking.handle}`);
      setRevoking(null);
      setTick((value) => value + 1);
    } catch (failure) {
      toast(errorMessage(failure, 'That didn’t work. Try again.'));
    }
  }

  if (status === 'loading') return <LoadingCard label="Loading verification requests…" />;
  if (status === 'error' || !data) {
    return <StatusCard icon="cloud_off" title="Verification didn’t load." text="If this is the first time, run supabase/upgrade-verification.sql in the Supabase SQL Editor." />;
  }

  return (
    <div className="flex flex-col gap-lg">
      <section aria-labelledby={`${ids}-queue`} className="card-section">
        <h2 id={`${ids}-queue`} className="font-title text-title-lg text-on-surface">
          Requests to review <span className="font-body text-body-md text-on-surface-variant">{data.pending.length}</span>
        </h2>
        {data.pending.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant">No requests waiting.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-outline-variant">
            {data.pending.map((request) => (
              <li key={request.id} className="flex flex-col gap-sm py-md">
                <div className="flex items-center gap-sm">
                  <Avatar name={request.display_name} url={request.avatar_url} className="h-10 w-10" />
                  <div className="min-w-0 flex-1">
                    <Link to={`/u/${request.handle}`} className="block truncate font-label text-label-lg text-on-surface hover:underline">
                      {request.display_name}
                    </Link>
                    <p className="font-body text-body-sm text-on-surface-variant">
                      @{request.handle} · {CATEGORY_LABELS[request.category]} · {request.followers} followers · {request.posts} posts · {timeAgo(request.created_at)}
                    </p>
                  </div>
                </div>
                {request.details && <p className="whitespace-pre-line font-body text-body-md text-on-surface">{request.details}</p>}
                {request.links && <p className="break-all font-body text-body-sm text-on-surface-variant">Links: {request.links}</p>}
                <label htmlFor={`${ids}-note-${request.id}`} className="sr-only">
                  Note for {request.display_name}
                </label>
                <input
                  id={`${ids}-note-${request.id}`}
                  value={notes[request.id] ?? ''}
                  maxLength={500}
                  onChange={(event) => setNotes((current) => ({ ...current, [request.id]: event.target.value }))}
                  placeholder="Note (optional, the person sees it if rejected)"
                  className="input py-2"
                />
                <div className="flex gap-sm">
                  <button type="button" onClick={() => decide(request.id, true)} disabled={busyId === request.id} className="btn-primary py-2">
                    Approve @{request.handle}
                  </button>
                  <button type="button" onClick={() => decide(request.id, false)} disabled={busyId === request.id} className="btn-secondary py-2">
                    Reject @{request.handle}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby={`${ids}-grant`} className="card-section">
        <h2 id={`${ids}-grant`} className="font-title text-title-lg text-on-surface">
          Grant a tick directly
        </h2>
        <div className="grid grid-cols-1 gap-sm md:grid-cols-[1fr_auto_1fr_auto]">
          <label htmlFor={`${ids}-handle`} className="sr-only">
            Username to verify
          </label>
          <input id={`${ids}-handle`} value={grantHandle} onChange={(e) => setGrantHandle(e.target.value)} placeholder="@username" className="input py-2" />
          <label htmlFor={`${ids}-category`} className="sr-only">
            Category
          </label>
          <select id={`${ids}-category`} value={grantCategory} onChange={(e) => setGrantCategory(e.target.value as VerifiedCategory)} className="input py-2">
            {(Object.keys(CATEGORY_LABELS) as VerifiedCategory[]).map((value) => (
              <option key={value} value={value}>
                {CATEGORY_LABELS[value]}
              </option>
            ))}
          </select>
          <label htmlFor={`${ids}-grant-note`} className="sr-only">
            Reason
          </label>
          <input id={`${ids}-grant-note`} value={grantNote} maxLength={500} onChange={(e) => setGrantNote(e.target.value)} placeholder="Reason (for the log)" className="input py-2" />
          <button type="button" onClick={grant} disabled={busyId === 'grant' || !grantHandle.trim()} className="btn-primary py-2">
            Grant
          </button>
        </div>
      </section>

      <section aria-labelledby={`${ids}-verified`} className="card-section">
        <h2 id={`${ids}-verified`} className="font-title text-title-lg text-on-surface">
          Verified accounts <span className="font-body text-body-md text-on-surface-variant">{data.verified.length}</span>
        </h2>
        {data.verified.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant">No verified accounts yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-outline-variant">
            {data.verified.map((person) => (
              <li key={person.user_id} className="flex items-center gap-sm py-sm">
                <Avatar name={person.display_name} url={person.avatar_url} className="h-9 w-9" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1 font-label text-label-lg text-on-surface">
                    <span className="truncate">{person.display_name}</span>
                  </p>
                  <p className="flex items-center gap-1 font-body text-body-sm text-on-surface-variant">
                    @{person.handle}
                    <VerifiedBadge />
                    {person.category && <span>· {CATEGORY_LABELS[person.category]}</span>}
                  </p>
                </div>
                <button type="button" onClick={() => setRevoking({ id: person.user_id, handle: person.handle })} className="pill-outline py-1.5 text-error">
                  Remove tick
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby={`${ids}-log`} className="card-section">
        <h2 id={`${ids}-log`} className="font-title text-title-lg text-on-surface">
          Decision log
        </h2>
        {data.log.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant">No decisions yet.</p>
        ) : (
          <ul className="flex flex-col gap-xs font-body text-body-md text-on-surface">
            {data.log.map((entry, index) => (
              <li key={index}>
                <strong className="font-label">@{entry.admin_handle ?? 'admin'}</strong> {ACTION_LABEL[entry.action]} <strong className="font-label">@{entry.user_handle}</strong>
                {entry.category && ` (${CATEGORY_LABELS[entry.category]})`}
                {entry.note && <span className="text-on-surface-variant"> · “{entry.note}”</span>}
                <span className="text-on-surface-variant"> · {timeAgo(entry.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(revoking)}
        title={`Remove the blue tick from @${revoking?.handle ?? ''}?`}
        message="The badge disappears everywhere right away. This is recorded in the decision log."
        confirmLabel="Remove tick"
        danger
        onConfirm={revoke}
        onClose={() => setRevoking(null)}
      />
    </div>
  );
}
