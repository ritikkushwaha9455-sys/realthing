import { useEffect, useId, useState, type FormEvent } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { UPLOAD_RULES, acceptFor, fileProblem } from '../../lib/media';
import { updateProfile, uploadAvatar } from '../../services/profiles';
import type { Profile } from '../../types/models';
import { FormAlert } from '../auth/FormAlert';
import { Avatar } from '../ui/Avatar';
import { Modal } from '../ui/Modal';

interface EditProfileModalProps {
  open: boolean;
  profile: Profile;
  onClose: () => void;
  onSaved: (profile: Profile) => void;
}

export function EditProfileModal({ open, profile, onClose, onSaved }: EditProfileModalProps) {
  const { user, setProfile } = useAuth();
  const { toast } = useToast();
  const ids = useId();
  const [name, setName] = useState(profile.displayName);
  const [bio, setBio] = useState(profile.bio);
  const [location, setLocation] = useState(profile.location);
  const [avatar, setAvatar] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(profile.displayName);
    setBio(profile.bio);
    setLocation(profile.location);
    setAvatar(null);
    setError(null);
  }, [open, profile]);

  useEffect(() => {
    if (!avatar) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(avatar);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [avatar]);

  function pickAvatar(file: File | null) {
    const problem = fileProblem('avatar', file);
    setError(problem);
    setAvatar(problem ? null : file);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!user) return;
    if (!name.trim()) {
      setError('Add a display name.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const avatarUrl = avatar ? await uploadAvatar(user.id, avatar) : undefined;
      const saved = await updateProfile(user.id, { displayName: name, bio, location, avatarUrl });
      setProfile(saved);
      onSaved(saved);
      onClose();
      toast('Profile updated');
    } catch (failure) {
      setError(errorMessage(failure, 'Your changes didn’t save. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Edit profile" locked={busy}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-md">
        <div className="flex items-center gap-md">
          <div className="h-16 w-16 overflow-hidden rounded-full border border-outline-variant">
            <Avatar name={name || profile.displayName} url={preview ?? profile.avatarUrl} className="h-full w-full" textClassName="text-title-md" />
          </div>
          <div className="field flex-1">
            <label htmlFor={`${ids}-avatar`} className="field-label">
              Profile photo
            </label>
            <input
              id={`${ids}-avatar`}
              type="file"
              accept={acceptFor('avatar')}
              disabled={busy}
              onChange={(event) => pickAvatar(event.target.files?.[0] ?? null)}
              className="block w-full font-body text-body-sm text-on-surface-variant file:mr-md file:cursor-pointer file:rounded-full file:border-0 file:bg-surface-secondary file:px-md file:py-2 file:font-label file:text-label-lg file:text-on-surface hover:file:bg-outline-variant/50"
            />
            <p className="field-hint">{UPLOAD_RULES.avatar.hint}</p>
          </div>
        </div>

        <div className="field">
          <label htmlFor={`${ids}-name`} className="field-label">
            Display name
          </label>
          <input id={`${ids}-name`} value={name} maxLength={50} required disabled={busy} onChange={(e) => setName(e.target.value)} className="input" />
        </div>
        <div className="field">
          <label htmlFor={`${ids}-bio`} className="field-label">
            Bio
          </label>
          <textarea
            id={`${ids}-bio`}
            rows={3}
            value={bio}
            maxLength={160}
            disabled={busy}
            onChange={(e) => setBio(e.target.value)}
            className="input resize-y"
          />
          <p className="text-right font-body text-body-sm tabular-nums text-on-surface-variant">{bio.length}/160</p>
        </div>
        <div className="field">
          <label htmlFor={`${ids}-location`} className="field-label">
            Location
          </label>
          <input
            id={`${ids}-location`}
            value={location}
            maxLength={60}
            disabled={busy}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="City, country"
            className="input"
          />
        </div>

        <FormAlert message={error} />

        <div className="flex items-center justify-end gap-sm">
          <button type="button" onClick={onClose} disabled={busy} className="btn-secondary px-md py-2.5">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="btn-primary py-2.5">
            {busy ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
