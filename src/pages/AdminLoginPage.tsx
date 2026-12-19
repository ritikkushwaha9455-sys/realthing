import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { EmailField } from '../components/auth/EmailField';
import { FormAlert } from '../components/auth/FormAlert';
import { GoogleButton } from '../components/auth/GoogleButton';
import { PasswordField } from '../components/auth/PasswordField';
import { Icon } from '../components/ui/Icon';
import { useAuth } from '../context/AuthContext';
import { usePageMeta } from '../hooks/usePageMeta';
import { errorMessage } from '../lib/errors';
import { setRememberMe } from '../lib/session-storage';
import { supabase } from '../lib/supabase';
import { safeNextPath } from '../lib/validation';

const DASHBOARD = '/admin/dashboard';

/** Only admin pages are allowed as the place to go after signing in here. */
function adminNext(value: string | null): string {
  const path = safeNextPath(value, DASHBOARD);
  if (!path.startsWith('/admin') || path.startsWith('/admin/login')) return DASHBOARD;
  return path === '/admin' ? DASHBOARD : path;
}

/** /admin/login: the admin panel's own sign-in page, separate from the social app's login. */
export function AdminLoginPage() {
  usePageMeta('Admin login · Realfeed', 'Sign in to the Realfeed admin dashboard.');
  const { user, isAdmin, adminChecked, loading, profileError, signOut } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = adminNext(params.get('next'));

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ready = Boolean(user) && !loading && adminChecked;

  useEffect(() => {
    if (ready && isAdmin) navigate(next, { replace: true });
  }, [ready, isAdmin, next, navigate]);

  useEffect(() => {
    if (!user) setBusy(false);
  }, [user]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    setBusy(true);
    setError(null);
    setRememberMe(remember);
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (signInError) {
      setError(
        signInError.code === 'email_not_confirmed'
          ? 'This email isn’t confirmed yet. Log in once on Realfeed to confirm it, then come back here.'
          : errorMessage(signInError),
      );
      setBusy(false);
      return;
    }
    setPassword('');
  }

  async function switchAccount() {
    setBusy(true);
    await signOut();
    setBusy(false);
  }

  let body;
  if (user && profileError) {
    body = (
      <Notice icon="cloud_off" title="Your account didn’t load" text="Check your connection, then try again.">
        <button type="button" onClick={() => window.location.reload()} className="btn-primary w-full">Try again</button>
        <button type="button" onClick={() => void switchAccount()} className="btn-secondary w-full">Sign out</button>
      </Notice>
    );
  } else if (user && (!ready || isAdmin)) {
    body = (
      <div className="flex flex-col items-center gap-sm py-xl text-center" role="status">
        <Icon name="progress_activity" className="animate-spin text-[28px] text-on-surface-variant" />
        <p className="font-body text-body-md text-on-surface-variant">{ready ? 'Opening the dashboard…' : 'Checking admin access…'}</p>
      </div>
    );
  } else if (user) {
    body = (
      <Notice
        icon="shield_person"
        title="This account isn’t an admin"
        text={`You’re signed in as ${user.email ?? 'another account'}. Sign in with the owner or an admin account to open the dashboard.`}
      >
        <button type="button" disabled={busy} onClick={() => void switchAccount()} className="btn-primary w-full">
          <Icon name="logout" className="text-[18px]" />
          Sign in with another account
        </button>
        <Link to="/" className="btn-secondary w-full">Go to Realfeed</Link>
      </Notice>
    );
  } else {
    body = (
      <>
        <FormAlert message={error} />
        <form onSubmit={submit} className="flex flex-col gap-md">
          <EmailField id="admin-email" label="Admin email" value={email} onChange={setEmail} />
          <PasswordField
            id="admin-password"
            label="Password"
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
            placeholder="Enter your password"
          />
          <div className="flex flex-wrap items-center justify-between gap-sm">
            <label className="inline-flex cursor-pointer items-center gap-sm">
              <input
                type="checkbox"
                checked={remember}
                onChange={(event) => setRemember(event.target.checked)}
                className="rounded-sm border-outline text-accent focus:ring-accent"
              />
              <span className="font-body text-body-sm text-on-surface">Keep me signed in</span>
            </label>
            <Link to="/forgot-password" className="text-link">Forgot password?</Link>
          </div>
          <button type="submit" disabled={busy} className="btn-primary w-full">
            {busy ? 'Signing in…' : 'Sign in to dashboard'}
            <Icon name="arrow_forward" className="text-[18px]" />
          </button>
          <GoogleButton next={next} onError={setError} />
        </form>
      </>
    );
  }

  return (
    <div className="admin-theme relative flex min-h-dvh flex-col overflow-hidden bg-surface-container-low">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(40rem_26rem_at_85%_0%,rgba(214,41,118,0.16),transparent_65%),radial-gradient(44rem_30rem_at_10%_100%,rgba(109,74,255,0.18),transparent_65%)]"
      />
      <header className="relative flex h-16 items-center justify-between px-md lg:px-lg">
        <span className="flex items-center gap-sm font-headline text-title-lg text-on-surface">
          <span className="admin-brand-gradient flex h-9 w-9 items-center justify-center rounded-xl font-headline text-[17px] text-white shadow-[0_6px_16px_-6px_rgba(214,41,118,0.6)]">R</span>
          <span>Realfeed <span className="font-body text-body-md text-on-surface-variant">Admin</span></span>
        </span>
        <Link to="/" className="inline-flex items-center gap-1 font-body text-body-sm text-on-surface-variant hover:text-on-surface">
          <Icon name="home" className="text-[18px]" />
          <span className="hidden sm:inline">Back to Realfeed</span>
        </Link>
      </header>

      <main className="relative flex flex-1 items-center justify-center px-md py-xl">
        <section className="card flex w-full max-w-[420px] flex-col gap-lg p-lg sm:p-xl" aria-labelledby="admin-login-title">
          <div className="flex flex-col items-center gap-xs text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#6D4AFF,#D6246E)] text-white shadow-[0_10px_24px_-10px_rgba(109,74,255,0.8)]">
              <Icon name="dashboard" className="text-[22px]" />
            </span>
            <h1 id="admin-login-title" className="mt-xs font-headline text-headline-md text-on-surface">Admin dashboard</h1>
            <p className="font-body text-body-md text-on-surface-variant">Sign in to manage users, posts, reports and settings.</p>
          </div>
          {body}
          <p className="border-t border-outline-variant pt-md text-center font-body text-body-sm text-on-surface-variant">
            <Icon name="lock" className="mr-1 inline-block align-[-2px] text-[14px]" />
            Only Realfeed admins can open the dashboard.
          </p>
        </section>
      </main>
    </div>
  );
}

function Notice({ icon, title, text, children }: { icon: string; title: string; text: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-md text-center">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-surface-secondary">
        <Icon name={icon} className="text-[20px] text-on-surface" />
      </span>
      <div className="flex flex-col gap-1">
        <h2 className="font-headline text-title-lg text-on-surface">{title}</h2>
        <p className="font-body text-body-md text-on-surface-variant">{text}</p>
      </div>
      <div className="flex w-full flex-col gap-sm">{children}</div>
    </div>
  );
}
