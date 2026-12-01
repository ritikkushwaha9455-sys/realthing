import { useEffect, useId, useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { REPORT_REASONS } from '../../services/moderation';
import { chatError, reportMessage } from '../../services/messages';
import { Modal } from '../ui/Modal';

export function MessageReportDialog({ messageId, onClose }: { messageId: string | null; onClose: () => void }) {
  const { toast } = useToast();
  const ids = useId();
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!messageId) return;
    setReason('');
    setDetails('');
    setError(null);
  }, [messageId]);

  async function submit() {
    if (!messageId || !reason) {
      setError('Choose a reason.');
      return;
    }
    setBusy(true);
    try {
      await reportMessage(messageId, reason, details);
      toast('Thanks. Our moderators will take a look.');
      onClose();
    } catch (failure) {
      setError(chatError(failure, 'Your report didn’t send. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={Boolean(messageId)} onClose={onClose} title="Report message" locked={busy}>
      <div className="flex flex-col gap-md">
        <fieldset className="flex flex-col gap-xs">
          <legend className="mb-xs font-body text-body-md text-on-surface-variant">Why are you reporting this message?</legend>
          {REPORT_REASONS.map((item) => (
            <label key={item.value} className="flex cursor-pointer items-start gap-sm rounded border border-outline-variant px-md py-sm has-[:checked]:border-primary">
              <input type="radio" name={`${ids}-reason`} value={item.value} checked={reason === item.value} onChange={() => setReason(item.value)} className="mt-1 text-primary focus:ring-primary" />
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
          <textarea id={`${ids}-details`} rows={2} maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} className="input resize-y" />
        </div>
        {error && (
          <p role="alert" className="font-body text-body-md text-error">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-sm">
          <button type="button" onClick={onClose} disabled={busy} className="btn-secondary px-md py-2.5">
            Cancel
          </button>
          <button type="button" onClick={submit} disabled={busy} className="btn-primary py-2.5">
            {busy ? 'Sending…' : 'Report'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
