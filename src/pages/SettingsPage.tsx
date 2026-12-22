import { useEffect, useId, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { FormAlert } from '../components/auth/FormAlert';
import { AppearanceCard } from '../components/settings/AppearanceCard';
import { InstallAppCard } from '../components/settings/InstallAppCard';
import { MessagesPrivacyCard } from '../components/settings/MessagesPrivacyCard';
import { PushCard } from '../components/settings/PushCard';
import { VerificationCard } from '../components/settings/VerificationCard';
import { SiteLinksCard } from '../components/layout/SiteLinksCard';
import { Avatar } from '../components/ui/Avatar';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Icon } from '../components/ui/Icon';
import { Toggle } from '../components/ui/Toggle';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { usePageMeta } from '../hooks/usePageMeta';
import { errorMessage } from '../lib/errors';
import { supabase } from '../lib/supabase';
import { handleProblem, normalizeHandle } from '../lib/validation';
import { isHandleAvailable, updateProfile, updateSetting } from '../services/profiles';
import type { UserSettings } from '../types/models';
import { VerifiedBadge } from '../components/ui/VerifiedBadge';

type ToggleKey = keyof UserSettings | 'isPrivate';

interface ToggleRowProps {
  title: string;
  description: string;
  checked: boolean;
  saving: boolean;
  onChange: (checked: boolean) => void;
}

function ToggleRow({ title, description, checked, saving, onChange }: ToggleRowProps) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-md py-md">
      <div>
        <p id={`${id}-title`} className="font-title text-title-md text-on-surface">
          {title}
        </p>
        <p id={`${id}-text`} className="font-body text-body-sm text-on-surface-variant">
          {description}
        </p>
      </div>
      <Toggle checked={checked} onChange={onChange} labelledBy={`${id}-title`} describedBy={`${id}-text`} disabled={saving} />
    </div>
  );
}

export function SettingsPage() {
  usePageMeta('Settings · realfeed.', 'Manage your identity, privacy, and how realfeed. feels.');
  // RequireAuth guarantees these are loaded.
  const { user, profile, settings, setProfile, setSettings, signOut, isAdmin } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [name, setName] = useState(profile?.displayName ?? '');
  const [handle, setHandle] = useState(profile?.handle ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [accountError, setAccountError] = useState<string | null>(null);
  const [savingAccount, setSavingAccount] = useState(false);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [savingToggle, setSavingToggle] = useState<ToggleKey | null>(null);
  const [confirmingPause, setConfirmingPause] = useState(false);

  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [location.hash]);

  useEffect(() => {
    if (!savedBanner) return;
    const timer = window.setTimeout(() => setSavedBanner(null), 5000);
    return () => window.clearTimeout(timer);
  }, [savedBanner]);

  if (!user || !profile || !settings) return null;

  async function saveAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !profile) return;
    if (!event.currentTarget.reportValidity()) return;
    setAccountError(null);

    const problem = handleProblem(handle);
    if (problem) return setAccountError(`Username: ${problem}`);

    setSavingAccount(true);
    try {
      if (handle !== profile.handle && !(await isHandleAvailable(handle))) {
        throw new Error(`@${handle} is taken. Try another username.`);
      }
      if (name.trim() !== profile.displayName || handle !== profile.handle) {
        setProfile(await updateProfile(user.id, { displayName: name, handle }));
      }
      const newEmail = email.trim().toLowerCase();
      if (newEmail !== (user.email ?? '').toLowerCase()) {
        const { error } = await supabase.auth.updateUser(
          { email: newEmail },
          { emailRedirectTo: `${window.location.origin}/settings` },
        );
        if (error) throw error;
        setSavedBanner(`Almost done: confirm the change from the email we sent to ${newEmail}.`);
      } else {
        setSavedBanner('Your settings have been saved.');
      }
    } catch (error) {
      setAccountError(errorMessage(error, 'Your changes didn’t save. Try again.'));
    } finally {
      setSavingAccount(false);
    }
  }

  async function changeToggle(key: ToggleKey, value: boolean) {
    if (!user || !settings) return;
    setSavingToggle(key);
    try {
      if (key === 'isPrivate') {
        setProfile(await updateProfile(user.id, { isPrivate: value }));
      } else {
        await updateSetting(user.id, key, value);
        setSettings({ ...settings, [key]: value });
      }
      setSavedBanner('Your settings have been saved.');
    } catch (error) {
      toast(errorMessage(error, 'That setting didn’t save. Try again.'));
    } finally {
      setSavingToggle(null);
    }
  }

  async function pauseAccount() {
    if (!user) return;
    try {
      await updateProfile(user.id, { deactivatedAt: new Date().toISOString() });
      await signOut();
      toast('Your account is paused. Log in any time to bring it back.');
      navigate('/login', { replace: true });
    } catch (error) {
      toast(errorMessage(error, 'Your account couldn’t be paused. Try again.'));
    }
  }

  return (
    <>
      <section className="flex flex-col gap-xs">
        <p className="font-label text-label-md uppercase text-accent">Account &amp; preferences</p>
        <h1 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">Settings</h1>
        <p className="font-body text-body-md text-on-surface-variant">Manage your identity, privacy, and how realfeed. feels.</p>
      </section>

      {isAdmin && (
        <Link to="/admin" className="card flex items-center gap-sm p-md hover:border-on-surface-variant">
          <Icon name="dashboard" className="text-[20px] text-on-surface" />
          <span className="flex-1">
            <span className="block font-label text-label-lg text-on-surface">Admin dashboard</span>
            <span className="block font-body text-body-sm text-on-surface-variant">Users, analytics, reports and data usage</span>
          </span>
          <Icon name="chevron_right" className="text-[20px] text-on-surface-variant" />
        </Link>
      )}

      <Link to="/scheduled" className="card flex items-center gap-sm p-md hover:border-on-surface-variant">
        <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[7px] bg-[#5856D6] text-white">
          <Icon name="calendar_today" className="text-[16px]" />
        </span>
        <span className="flex-1">
          <span className="block font-label text-label-lg text-on-surface">Scheduled content</span>
          <span className="block font-body text-body-sm text-on-surface-variant">Posts, reels and stories waiting to be shared</span>
        </span>
        <Icon name="chevron_right" className="text-[20px] text-on-surface-variant" />
      </Link>

      {savedBanner && (
        <div role="status" className="flex items-center justify-between gap-sm rounded border border-primary bg-brand-lime px-md py-3 text-on-brand-lime">
          <span className="font-label text-label-lg">{savedBanner}</span>
          <button type="button" onClick={() => setSavedBanner(null)} aria-label="Dismiss message" className="rounded-sm hover:opacity-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            <Icon name="close" className="text-[18px]" />
          </button>
        </div>
      )}

      <section aria-label="Account details" className="card flex flex-col gap-lg p-lg md:p-xl">
        <div className="flex flex-wrap items-center justify-between gap-md border-b border-outline-variant pb-md">
          <div className="flex min-w-0 items-center gap-md">
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full border border-outline-variant">
              <Avatar name={profile.displayName} url={profile.avatarUrl} className="h-full w-full" textClassName="text-title-md" />
            </div>
            <div className="min-w-0">
              <h2 className="flex items-center gap-1 font-title text-title-lg text-on-surface">
                <span className="truncate">{profile.displayName}</span>
              </h2>
              <p className="flex items-center gap-1 font-body text-body-sm text-on-surface-variant">
                <span className="truncate">@{profile.handle}</span>
                {profile.isVerified && <VerifiedBadge />}
              </p>
            </div>
          </div>
          <Link to="/profile" className="pill-outline">
            View profile
          </Link>
        </div>

        <form onSubmit={saveAccount} className="grid grid-cols-1 gap-md md:grid-cols-2">
          <div className="field">
            <label htmlFor="settings-name" className="field-label">
              Display name
            </label>
            <input id="settings-name" required maxLength={50} value={name} onChange={(e) => setName(e.target.value)} className="input" />
          </div>
          <div className="field">
            <label htmlFor="settings-handle" className="field-label">
              Username
            </label>
            <input
              id="settings-handle"
              required
              autoCapitalize="none"
              spellCheck={false}
              value={`@${handle}`}
              onChange={(e) => setHandle(normalizeHandle(e.target.value))}
              className="input"
            />
          </div>
          <div className="field md:col-span-2">
            <label htmlFor="settings-email" className="field-label">
              Email address
            </label>
            <div className="relative flex items-center">
              <Icon name="mail" className="input-icon" />
              <input
                id="settings-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input pl-10"
              />
            </div>
          </div>
          <div className="md:col-span-2">
            <FormAlert message={accountError} />
          </div>
          <div className="flex justify-end pt-xs md:col-span-2">
            <button type="submit" disabled={savingAccount} className="btn-primary">
              {savingAccount ? 'Saving…' : 'Save account changes'}
            </button>
          </div>
        </form>
      </section>

      <AppearanceCard />

      <section aria-labelledby="privacy-heading" className="card-section">
        <h2 id="privacy-heading" className="font-title text-title-lg text-on-surface">
          Feed &amp; privacy
        </h2>
        <div className="divide-y divide-outline-variant">
          <ToggleRow
            title="Private account"
            description="Only approved followers can see your camera-roll moments."
            checked={profile.isPrivate}
            saving={savingToggle === 'isPrivate'}
            onChange={(value) => changeToggle('isPrivate', value)}
          />
          <ToggleRow
            title="Chronological feed"
            description="Show posts in the order they were shared, no algorithmic sorting."
            checked={settings.chronologicalFeed}
            saving={savingToggle === 'chronologicalFeed'}
            onChange={(value) => changeToggle('chronologicalFeed', value)}
          />
          <ToggleRow
            title="Hide like counts"
            description="Keep your feed calm by hiding public reaction numbers."
            checked={settings.hideLikeCounts}
            saving={savingToggle === 'hideLikeCounts'}
            onChange={(value) => changeToggle('hideLikeCounts', value)}
          />
        </div>
      </section>

      <section id="notifications" aria-labelledby="notifications-heading" className="card-section">
        <h2 id="notifications-heading" className="font-title text-title-lg text-on-surface">
          Notifications
        </h2>
        <div className="divide-y divide-outline-variant">
          <ToggleRow
            title="Likes & replies"
            description="Get notified when someone replies to your thoughts or moments."
            checked={settings.notifyLikesReplies}
            saving={savingToggle === 'notifyLikesReplies'}
            onChange={(value) => changeToggle('notifyLikesReplies', value)}
          />
          <ToggleRow
            title="Weekly digest email"
            description="A Sunday summary of moments from people you follow."
            checked={settings.weeklyDigest}
            saving={savingToggle === 'weeklyDigest'}
            onChange={(value) => changeToggle('weeklyDigest', value)}
          />
        </div>
      </section>

      <PushCard />

      <MessagesPrivacyCard />

      <VerificationCard />

      <InstallAppCard />

      <SiteLinksCard />

      <section aria-labelledby="pause-heading" className="card flex flex-wrap items-center justify-between gap-md p-lg md:p-xl">
        <div>
          <h2 id="pause-heading" className="font-title text-title-md text-error">
            Deactivate account
          </h2>
          <p className="font-body text-body-sm text-on-surface-variant">Temporarily hide your profile and posts until you sign back in.</p>
        </div>
        <button type="button" onClick={() => setConfirmingPause(true)} className="btn-danger">
          Sign out &amp; pause
        </button>
      </section>

      <ConfirmDialog
        open={confirmingPause}
        title="Pause your account?"
        message="Your profile, posts and replies will be hidden until you log in again. You’ll be signed out now."
        confirmLabel="Sign out & pause"
        danger
        onConfirm={pauseAccount}
        onClose={() => setConfirmingPause(false)}
      />
    </>
  );
}
