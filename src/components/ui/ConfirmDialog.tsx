import { useState } from 'react';
import { Modal } from './Modal';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
}

export function ConfirmDialog({ open, title, message, confirmLabel, danger, onConfirm, onClose }: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={title} locked={busy} size="md">
      <p className="font-body text-body-md text-on-surface-variant">{message}</p>
      <div className="flex items-center justify-end gap-sm">
        <button type="button" onClick={onClose} disabled={busy} className="btn-secondary px-md py-2.5">
          Cancel
        </button>
        <button
          type="button"
          onClick={confirm}
          disabled={busy}
          className={danger ? 'btn bg-error px-lg py-2.5 text-on-error hover:opacity-90' : 'btn-primary py-2.5'}
        >
          {busy ? 'Working…' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
