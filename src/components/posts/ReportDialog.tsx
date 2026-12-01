import { useEffect, useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { REPORT_REASONS, reportPost, type ReportReason } from '../../services/moderation';
import { FormAlert } from '../auth/FormAlert';
import { Modal } from '../ui/Modal';

interface ReportDialogProps {
  open: boolean;
  postId: string;
  authorName: string;
  onClose: () => void;
}

export function ReportDialog({ open, postId, authorName, onClose }: ReportDialogProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const ids = useId();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setReason(null);
    setDetails('');
    setError(null);
  }, [open]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!user) return;
    if (!reason) return setError('Choose what’s wrong with this post.');
    if (reason === 'other' && !details.trim()) return setError('Tell us a little about what’s wrong.');
    setBusy(true);
    setError(null);
    try {
      await reportPost(postId, user.id, reason, details);
      onClose();
      toast('Thanks for reporting. We’ll review this post.');
    } catch (failure) {
      setError(errorMessage(failure, 'Your report didn’t send. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Report this post" locked={busy}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-md">
        <p className="font-body text-body-md text-on-surface-variant">
          Reports are private: {authorName} won’t know it was you. We check reports against the{' '}
          <Link to="/guidelines" onClick={onClose} className="link-accent">
            community guidelines
          </Link>
          .
        </p>
        <fieldset className="flex flex-col gap-xs" disabled={busy}>
          <legend className="field-label mb-xs">What’s wrong?</legend>
          {REPORT_REASONS.map((item) => (
            <label
              key={item.value}
              className={`flex cursor-pointer items-start gap-sm rounded border px-md py-sm transition-colors duration-state-change ${
                reason === item.value ? 'border-primary bg-surface-secondary' : 'border-outline-variant hover:bg-surface-secondary'
              }`}
            >
              <input
                type="radio"
                name={`${ids}-reason`}
                value={item.value}
                checked={reason === item.value}
                onChange={() => {
                  setReason(item.value);
                  setError(null);
                }}
                className="mt-0.5 text-primary focus:ring-primary"
              />
              <span>
                <span className="block font-label text-label-lg text-on-surface">{item.label}</span>
                <span className="block font-body text-body-sm text-on-surface-variant">{item.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="field">
          <label htmlFor={`${ids}-details`} className="field-label">
            Anything else? <span className="font-body text-body-sm text-on-surface-variant">(optional)</span>
          </label>
          <textarea
            id={`${ids}-details`}
            rows={3}
            maxLength={500}
            value={details}
            disabled={busy}
            onChange={(event) => setDetails(event.target.value)}
            placeholder={reason === 'copyright' ? 'Who owns it, and where it was published originally' : 'Add details that help us review it'}
            className="input resize-y"
          />
        </div>
        <FormAlert message={error} />
        <div className="flex items-center justify-end gap-sm">
          <button type="button" onClick={onClose} disabled={busy} className="btn-secondary px-md py-2.5">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="btn-primary py-2.5">
            {busy ? 'Sending…' : 'Send report'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
