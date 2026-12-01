import { useEffect, useId, useState, type FormEvent } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { CATEGORY_LABELS, fetchMyLatestRequest, requestVerification, type VerificationRequest } from '../../services/verification';
import type { VerifiedCategory } from '../../types/models';
import { VerifiedBadge } from '../ui/VerifiedBadge';

const COOLDOWN_DAYS = 7;
const date = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export function VerificationCard() {
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const ids = useId();
  const [latest, setLatest] = useState<VerificationRequest | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [category, setCategory] = useState<VerifiedCategory | ''>('');
  const [details, setDetails] = useState('');
  const [links, setLinks] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    fetchMyLatestRequest(user.id)
      .then((request) => {
        setLatest(request);
        setStatus('ready');
      })
      .catch(() => setStatus('unavailable'));
  }, [user]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!category) {
      setError('Choose the category that fits your account.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setLatest(await requestVerification(category, details, links));
      toast('Request sent. We’ll review it soon.');
    } catch (failure) {
      setError(errorMessage(failure, 'Your request didn’t send. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  const retryAt = latest?.status === 'rejected' && latest.decidedAt ? new Date(Date.parse(latest.decidedAt) + COOLDOWN_DAYS * 86400000) : null;
  const canRequest = !profile?.isVerified && latest?.status !== 'pending' && !(retryAt && retryAt > new Date());

  return (
    <section aria-labelledby="verification-heading" className="card-section">
      <div>
        <h2 id="verification-heading" className="font-title text-title-lg text-on-surface">
          Verification
        </h2>
        <p className="font-body text-body-sm text-on-surface-variant">
          A blue tick shows people this account is authentic. It’s reviewed by the Realfeed team and isn’t based on follower count.
        </p>
      </div>

      {status === 'unavailable' && <p className="font-body text-body-md text-on-surface-variant">Verification isn’t switched on yet.</p>}

      {status === 'ready' && profile?.isVerified && (
        <p className="flex items-center gap-xs font-body text-body-md text-on-surface">
          <VerifiedBadge />
          Your account is verified
          {profile.verifiedCategory && <span className="text-on-surface-variant">· {CATEGORY_LABELS[profile.verifiedCategory]}</span>}
        </p>
      )}

      {status === 'ready' && !profile?.isVerified && latest?.status === 'pending' && (
        <div className="rounded border border-outline-variant p-md">
          <p className="font-label text-label-lg text-on-surface">Status: Pending</p>
          <p className="font-body text-body-sm text-on-surface-variant">
            {CATEGORY_LABELS[latest.category]} · sent {date(latest.createdAt)}. You’ll see the decision here.
          </p>
        </div>
      )}

      {status === 'ready' && !profile?.isVerified && latest?.status === 'rejected' && (
        <div className="rounded border border-outline-variant p-md">
          <p className="font-label text-label-lg text-on-surface">Status: Rejected</p>
          {latest.decisionNote && <p className="font-body text-body-sm text-on-surface">“{latest.decisionNote}”</p>}
          {retryAt && retryAt > new Date() && (
            <p className="font-body text-body-sm text-on-surface-variant">You can send a new request from {date(retryAt.toISOString())}.</p>
          )}
        </div>
      )}

      {status === 'ready' && canRequest && (
        <form onSubmit={submit} noValidate className="flex flex-col gap-md">
          <fieldset className="flex flex-col gap-xs">
            <legend className="mb-xs font-label text-label-lg text-on-surface">Account category</legend>
            <div className="grid grid-cols-2 gap-xs">
              {(Object.keys(CATEGORY_LABELS) as VerifiedCategory[]).map((value) => (
                <label key={value} className="flex cursor-pointer items-center gap-sm rounded border border-outline-variant px-md py-sm font-body text-body-md text-on-surface has-[:checked]:border-primary">
                  <input type="radio" name={`${ids}-category`} value={value} checked={category === value} onChange={() => setCategory(value)} className="text-primary focus:ring-primary" />
                  {CATEGORY_LABELS[value]}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="field">
            <label htmlFor={`${ids}-details`} className="field-label">
              Why should this account be verified?
            </label>
            <textarea id={`${ids}-details`} rows={3} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} className="input resize-y" placeholder="Who you are, what you’re known for" />
          </div>
          <div className="field">
            <label htmlFor={`${ids}-links`} className="field-label">
              Links <span className="font-body text-body-sm text-on-surface-variant">(optional: articles, website, other profiles)</span>
            </label>
            <input id={`${ids}-links`} maxLength={500} value={links} onChange={(e) => setLinks(e.target.value)} className="input" />
          </div>
          {error && (
            <p role="alert" className="font-body text-body-md text-error">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy} className="btn-primary w-fit py-2.5">
            {busy ? 'Sending…' : 'Request verification'}
          </button>
        </form>
      )}
    </section>
  );
}
