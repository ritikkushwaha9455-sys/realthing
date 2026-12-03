import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { UPLOAD_RULES, acceptFor, fileProblem } from '../../lib/media';
import { HANDLE_RULES, handleProblem, normalizeHandle } from '../../lib/validation';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { changeHandle, checkHandle, updateProfile, uploadAvatar, type HandleStatus } from '../../services/profiles';
import type { Profile } from '../../types/models';
import { FormAlert } from '../auth/FormAlert';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Icon } from '../ui/Icon';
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
  const fileInput = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const pencilRef = useRef<HTMLButtonElement>(null);

  const navigate = useNavigate();
  const location = useLocation();
  const [handle, setHandle] = useState(profile.handle);
  const [handleStatus, setHandleStatus] = useState<HandleStatus | 'checking' | 'error' | null>(null);
  const debouncedHandle = useDebouncedValue(handle, 400);
  const [name, setName] = useState(profile.displayName);
  const [bio, setBio] = useState(profile.bio);
  const [isPrivate, setIsPrivate] = useState(profile.isPrivate);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl);
  const [menuOpen, setMenuOpen] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(profile.displayName);
    setHandle(profile.handle);
    setHandleStatus(null);
    setBio(profile.bio);
    setIsPrivate(profile.isPrivate);
    setAvatarUrl(profile.avatarUrl);
    setError(null);
    setMenuOpen(false);
  }, [open, profile]);

  // Live username check (debounced). The database has the final say when saving.
  useEffect(() => {
    if (!open) return;
    if (debouncedHandle === profile.handle) {
      setHandleStatus(null);
      return;
    }
    if (handleProblem(debouncedHandle)) {
      setHandleStatus('invalid');
      return;
    }
    let active = true;
    setHandleStatus('checking');
    checkHandle(debouncedHandle)
      .then((status) => active && setHandleStatus(status))
      .catch(() => active && setHandleStatus('error'));
    return () => {
      active = false;
    };
  }, [debouncedHandle, open, profile.handle]);

  // Close the photo menu on outside click or Esc; focus its first item when it opens.
  useEffect(() => {
    if (!menuOpen) return;
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not([disabled])')?.focus();
    const onPointer = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node) && !pencilRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        event.preventDefault();
        setMenuOpen(false);
        pencilRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [menuOpen]);

  function applySaved(saved: Profile) {
    setAvatarUrl(saved.avatarUrl);
    setProfile(saved);
    onSaved(saved);
  }

  async function uploadPhoto(file: File | null) {
    if (!file || !user) return;
    const problem = fileProblem('avatar', file);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setPhotoBusy(true);
    try {
      const url = await uploadAvatar(user.id, file);
      applySaved(await updateProfile(user.id, { avatarUrl: url }));
      toast('Profile photo updated');
    } catch (failure) {
      setError(errorMessage(failure, 'Your photo didn’t upload. Try again.'));
    } finally {
      setPhotoBusy(false);
    }
  }

  async function removePhoto() {
    if (!user) return;
    try {
      // Only the profile's reference is cleared; the stored file itself is kept.
      applySaved(await updateProfile(user.id, { avatarUrl: null }));
      setConfirmRemove(false);
      toast('Profile photo removed');
    } catch (failure) {
      setError(errorMessage(failure, 'Your photo couldn’t be removed. Try again.'));
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!user) return;
    if (!name.trim()) {
      setError('Add a display name.');
      return;
    }
    const handleChanged = handle !== profile.handle;
    if (handleChanged) {
      const problem = handleProblem(handle);
      if (problem) return setError(problem);
      if (handleStatus === 'taken') return setError('This username is already taken.');
      if (handleStatus === 'reserved') return setError('This username isn’t available.');
    }
    setBusy(true);
    setError(null);
    try {
      const newHandle = handleChanged ? await changeHandle(handle) : profile.handle;
      const privacyChanged = isPrivate !== profile.isPrivate;
      const saved = await updateProfile(user.id, { displayName: name, bio, ...(privacyChanged ? { isPrivate } : {}) });
      applySaved({ ...saved, handle: newHandle });
      onClose();
      toast(
        handleChanged
          ? `Profile updated. You’re now @${newHandle}`
          : privacyChanged
            ? isPrivate
              ? 'Your account is now private'
              : 'Your account is now public'
            : 'Profile updated',
      );
      if (handleChanged && location.pathname === `/u/${profile.handle}`) navigate(`/u/${newHandle}`, { replace: true });
    } catch (failure) {
      setError(errorMessage(failure, 'Your changes didn’t save. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  const menuItem =
    'flex w-full items-center gap-sm px-md py-2.5 text-left font-body text-body-md text-on-surface transition-colors duration-state-change hover:bg-surface-secondary focus-visible:bg-surface-secondary focus-visible:outline-none disabled:opacity-40';

  return (
    <>
      <Modal open={open} onClose={onClose} title="Edit profile" locked={busy || photoBusy}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-md">
          <div className="flex flex-col items-center gap-xs py-xs">
            <div className="relative">
              <div className="h-24 w-24 overflow-hidden rounded-full border border-outline-variant">
                <Avatar name={name || profile.displayName} url={avatarUrl} className="h-full w-full" textClassName="text-headline-md" />
              </div>
              {photoBusy && (
                <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/50 text-white" role="status">
                  <Icon name="progress_activity" className="animate-spin text-[26px]" />
                  <span className="sr-only">Uploading photo…</span>
                </div>
              )}
              <button
                ref={pencilRef}
                type="button"
                onClick={() => setMenuOpen((value) => !value)}
                disabled={photoBusy}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label="Change profile photo"
                className="absolute -bottom-0.5 -right-0.5 inline-flex h-8 w-8 items-center justify-center rounded-full border-2 border-surface bg-primary text-on-primary shadow-sm transition-opacity duration-state-change hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
              >
                <Icon name="edit" className="text-[15px]" />
              </button>
              {menuOpen && (
                <div
                  ref={menuRef}
                  role="menu"
                  aria-label="Profile photo"
                  className="absolute left-1/2 top-full z-10 mt-sm w-56 -translate-x-1/2 overflow-hidden rounded-md border border-outline-variant bg-surface py-xs shadow-lg"
                >
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!avatarUrl}
                    onClick={() => {
                      setMenuOpen(false);
                      setViewing(true);
                    }}
                    className={menuItem}
                  >
                    <Icon name="visibility" className="text-[18px]" />
                    View profile picture
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      fileInput.current?.click();
                    }}
                    className={menuItem}
                  >
                    <Icon name="upload" className="text-[18px]" />
                    Upload new picture
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!avatarUrl}
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmRemove(true);
                    }}
                    className={`${menuItem} text-error`}
                  >
                    <Icon name="delete" className="text-[18px]" />
                    Remove profile picture
                  </button>
                </div>
              )}
            </div>
            <input
              ref={fileInput}
              type="file"
              accept={acceptFor('avatar')}
              className="hidden"
              tabIndex={-1}
              aria-hidden="true"
              title={UPLOAD_RULES.avatar.hint}
              onChange={(event) => {
                void uploadPhoto(event.target.files?.[0] ?? null);
                event.target.value = '';
              }}
            />
          </div>

          <div className="field">
            <label htmlFor={`${ids}-name`} className="field-label">
              Display name
            </label>
            <input id={`${ids}-name`} value={name} maxLength={50} required disabled={busy} onChange={(e) => setName(e.target.value)} className="input" />
          </div>
          <div className="field">
            <label htmlFor={`${ids}-handle`} className="field-label">
              Username
            </label>
            <div className="relative flex items-center">
              <span aria-hidden="true" className="pointer-events-none absolute left-md font-body text-body-md text-on-surface-variant">
                @
              </span>
              <input
                id={`${ids}-handle`}
                value={handle}
                maxLength={30}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                disabled={busy}
                aria-describedby={`${ids}-handle-status`}
                aria-invalid={handleStatus === 'invalid' || handleStatus === 'taken' || handleStatus === 'reserved'}
                onChange={(e) => setHandle(normalizeHandle(e.target.value))}
                className="input pl-8"
              />
            </div>
            <p id={`${ids}-handle-status`} role="status" className={`min-h-[1.25rem] font-body text-body-sm ${handleStatus === 'available' ? 'text-success' : handleStatus && handleStatus !== 'checking' && handleStatus !== 'current' ? 'text-error' : 'text-on-surface-variant'}`}>
              {handleStatus === 'checking' && 'Checking…'}
              {handleStatus === 'available' && '✓ Username is available'}
              {handleStatus === 'taken' && 'This username is already taken'}
              {handleStatus === 'reserved' && 'This username isn’t available'}
              {handleStatus === 'invalid' && HANDLE_RULES}
              {handleStatus === 'error' && 'Couldn’t check right now. You can still try to save.'}
              {(handleStatus === null || handleStatus === 'current') && `realfeed.sbs/u/${handle || profile.handle}`}
            </p>
          </div>
          <div className="field">
            <label htmlFor={`${ids}-bio`} className="field-label">
              Bio
            </label>
            <textarea id={`${ids}-bio`} rows={3} value={bio} maxLength={160} disabled={busy} onChange={(e) => setBio(e.target.value)} className="input resize-y" />
            <p className="text-right font-body text-body-sm tabular-nums text-on-surface-variant">{bio.length}/160</p>
          </div>

          <fieldset className="field">
            <legend className="field-label">Account privacy</legend>
            <div className="grid grid-cols-2 gap-sm">
              {([
                [false, 'public', 'Public', 'Anyone can see your posts and follow you.'],
                [true, 'lock', 'Private', 'Only followers you approve can see your posts.'],
              ] as const).map(([value, icon, label, hint]) => (
                <label
                  key={label}
                  className={`flex cursor-pointer flex-col gap-1 rounded-lg border p-sm transition-colors ${
                    isPrivate === value ? 'border-primary bg-surface-secondary' : 'border-outline-variant hover:bg-surface-secondary'
                  }`}
                >
                  <span className="flex items-center gap-xs font-label text-label-lg text-on-surface">
                    <input type="radio" name={`${ids}-privacy`} checked={isPrivate === value} disabled={busy} onChange={() => setIsPrivate(value)} className="text-primary focus:ring-primary" />
                    <Icon name={icon} className="text-[16px]" />
                    {label}
                  </span>
                  <span className="font-body text-body-sm text-on-surface-variant">{hint}</span>
                </label>
              ))}
            </div>
            {profile.isPrivate && !isPrivate && (
              <p className="font-body text-body-sm text-on-surface-variant">Going public approves everyone who has asked to follow you.</p>
            )}
          </fieldset>

          <FormAlert message={error} />

          <div className="flex items-center justify-end gap-sm">
            <button type="button" onClick={onClose} disabled={busy} className="btn-secondary px-md py-2.5">
              Cancel
            </button>
            <button type="submit" disabled={busy || photoBusy || handleStatus === 'checking'} className="btn-primary py-2.5">
              {busy ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={viewing} onClose={() => setViewing(false)} title="Profile picture" size="md">
        {avatarUrl && (
          <img
            src={avatarUrl}
            alt={`${profile.displayName}’s profile picture`}
            referrerPolicy="no-referrer"
            className="mx-auto aspect-square w-full max-w-sm rounded-full object-cover"
          />
        )}
      </Modal>

      <ConfirmDialog
        open={confirmRemove}
        title="Remove profile picture?"
        message="Your profile will show your initial instead. You can upload a new picture any time."
        confirmLabel="Remove"
        danger
        onConfirm={removePhoto}
        onClose={() => setConfirmRemove(false)}
      />
    </>
  );
}
