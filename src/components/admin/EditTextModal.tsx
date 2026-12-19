import { useEffect, useState, type FormEvent } from 'react';
import { errorMessage } from '../../lib/errors';
import { Modal } from '../ui/Modal';

/** Edit a caption, poll question, thought or comment (max 500 characters). */
export function EditTextModal({ open, title, label, initial, required, onClose, onSave }: {
  open: boolean; title: string; label: string; initial: string; required?: boolean; onClose: () => void; onSave: (body: string) => Promise<void>;
}) {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setText(initial);
      setError(null);
    }
  }, [open, initial]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (required && !text.trim()) {
      setError('This can’t be empty.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSave(text);
    } catch (problem) {
      setError(errorMessage(problem, 'It couldn’t be saved. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={title} locked={busy} size="md">
      <form onSubmit={submit} className="flex flex-col gap-md">
        <div className="field">
          <label htmlFor="admin-edit-text" className="field-label">{label}</label>
          <textarea id="admin-edit-text" value={text} onChange={(event) => setText(event.target.value)} maxLength={500} rows={5} className="input resize-y" />
          <span className="self-end font-body text-body-sm text-on-surface-variant">{text.length}/500</span>
        </div>
        {error && <p role="alert" className="alert-error">{error}</p>}
        <div className="flex justify-end gap-sm">
          <button type="button" onClick={onClose} disabled={busy} className="btn-secondary">Cancel</button>
          <button type="submit" disabled={busy} className="btn-primary">{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}
