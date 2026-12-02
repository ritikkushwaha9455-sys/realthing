import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useRequireUser } from '../../hooks/useRequireUser';
import { errorMessage } from '../../lib/errors';
import { follow, unfollow } from '../../services/social';
import type { FollowStatus } from '../../types/models';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Icon } from '../ui/Icon';

interface FollowButtonProps {
  targetId: string;
  status: FollowStatus;
  onChange: (status: FollowStatus) => void;
  /** Smaller button for lists. */
  compact?: boolean;
  /** Who this is, for screen readers in lists ("Follow @name"). */
  name?: string;
  /** Ask "Unfollow @name?" before unfollowing. */
  confirmUnfollow?: boolean;
}

const LABELS: Record<FollowStatus, string> = { none: 'Follow', pending: 'Requested', accepted: 'Following' };

/** Follow / Requested (private accounts) / Following. Clicking again cancels or unfollows. */
export function FollowButton({ targetId, status, onChange, compact = false, name, confirmUnfollow = false }: FollowButtonProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const requireUser = useRequireUser();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  if (user?.id === targetId) return null;

  async function toggle(confirmed = false) {
    const userId = requireUser();
    if (!userId || busy) return;
    if (status === 'accepted' && confirmUnfollow && !confirmed) {
      setAsking(true);
      return;
    }
    setBusy(true);
    try {
      if (status === 'none') {
        const next = await follow(userId, targetId);
        onChange(next);
        if (next === 'pending') toast('Follow request sent');
      } else {
        await unfollow(userId, targetId);
        onChange('none');
        setAsking(false);
      }
    } catch (error) {
      toast(errorMessage(error, 'That didn’t work. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
    <button
      type="button"
      onClick={() => void toggle()}
      disabled={busy}
      aria-pressed={status !== 'none'}
      aria-label={name ? `${LABELS[status]} ${name}` : undefined}
      className={
        compact
          ? `inline-flex min-h-[34px] min-w-[6.25rem] items-center justify-center rounded-full px-4 font-label text-[14px] font-semibold transition-colors disabled:opacity-60 ${
              status === 'none' ? 'bg-primary text-on-primary hover:opacity-90' : 'border border-outline-variant bg-surface text-on-surface hover:bg-surface-secondary'
            }`
          : status === 'none'
            ? 'btn-primary py-2.5'
            : 'btn-secondary px-md py-2.5'
      }
    >
      {!compact && <Icon name={status === 'none' ? 'person_add' : status === 'pending' ? 'schedule' : 'check'} className="text-[18px]" />}
      {LABELS[status]}
    </button>
    {/* Only mounted while asking, so long lists don't carry a hidden dialog per row. */}
    {confirmUnfollow && asking && (
      <ConfirmDialog
        open
        title={`Unfollow ${name ?? 'this account'}?`}
        message="You can follow again at any time. Private accounts will need to approve you again."
        confirmLabel="Unfollow"
        danger
        onConfirm={() => toggle(true)}
        onClose={() => setAsking(false)}
      />
    )}
    </>
  );
}
