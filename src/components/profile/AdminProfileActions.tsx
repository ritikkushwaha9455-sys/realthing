import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { deleteAccountAsAdmin } from '../../services/admin';
import type { Profile } from '../../types/models';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Icon } from '../ui/Icon';

/** Only admins see this on other people's profiles: delete the whole account in one tap. */
export function AdminProfileActions({ profile }: { profile: Profile }) {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);

  async function remove() {
    try {
      await deleteAccountAsAdmin(profile.id);
      toast(`@${profile.handle} deleted`);
      setConfirming(false);
      navigate('/', { replace: true });
    } catch (problem) {
      toast(errorMessage(problem, 'The account could not be deleted. Try again.'));
    }
  }

  return (
    <div className="card flex flex-wrap items-center justify-between gap-sm border-error/30 px-md py-sm">
      <span className="inline-flex items-center gap-xs font-label text-label-md text-on-surface-variant">
        <Icon name="shield_person" className="text-[18px]" />
        Admin
      </span>
      <div className="flex flex-wrap gap-xs">
        <Link to={`/admin/users?q=${encodeURIComponent(profile.handle)}`} className="pill-outline min-h-[36px] px-2.5 py-1.5 text-label-sm">
          Open in dashboard
        </Link>
        <button type="button" onClick={() => setConfirming(true)} className="pill-outline min-h-[36px] px-2.5 py-1.5 text-label-sm text-error">
          <Icon name="delete" className="text-[16px]" />
          Delete account
        </button>
      </div>
      <ConfirmDialog
        open={confirming}
        title={`Delete @${profile.handle}?`}
        message="Their account and everything they posted, liked, followed or sent will be removed for good. This can’t be undone. (Admin accounts can’t be deleted.)"
        confirmLabel="Delete account"
        danger
        onConfirm={remove}
        onClose={() => setConfirming(false)}
      />
    </div>
  );
}
