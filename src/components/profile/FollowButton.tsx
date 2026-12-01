import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useRequireUser } from '../../hooks/useRequireUser';
import { errorMessage } from '../../lib/errors';
import { follow, unfollow } from '../../services/social';
import type { FollowStatus } from '../../types/models';
import { Icon } from '../ui/Icon';

interface FollowButtonProps {
  targetId: string;
  status: FollowStatus;
  onChange: (status: FollowStatus) => void;
}

const LABELS: Record<FollowStatus, string> = { none: 'Follow', pending: 'Requested', accepted: 'Following' };

/** Follow / Requested (private accounts) / Following. Clicking again cancels or unfollows. */
export function FollowButton({ targetId, status, onChange }: FollowButtonProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const requireUser = useRequireUser();
  const [busy, setBusy] = useState(false);

  if (user?.id === targetId) return null;

  async function toggle() {
    const userId = requireUser();
    if (!userId || busy) return;
    setBusy(true);
    try {
      if (status === 'none') {
        const next = await follow(userId, targetId);
        onChange(next);
        if (next === 'pending') toast('Follow request sent');
      } else {
        await unfollow(userId, targetId);
        onChange('none');
      }
    } catch (error) {
      toast(errorMessage(error, 'That didn’t work. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      aria-pressed={status !== 'none'}
      className={status === 'none' ? 'btn-primary py-2.5' : 'btn-secondary px-md py-2.5'}
    >
      <Icon name={status === 'none' ? 'person_add' : status === 'pending' ? 'schedule' : 'check'} className="text-[18px]" />
      {LABELS[status]}
    </button>
  );
}
