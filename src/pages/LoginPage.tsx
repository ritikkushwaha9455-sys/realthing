import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { EmailField } from '../components/auth/EmailField';
import { FormAlert } from '../components/auth/FormAlert';
import { GoogleButton } from '../components/auth/GoogleButton';
import { PasswordField } from '../components/auth/PasswordField';
import { AuthHeading, AuthLayout } from '../components/layout/AuthLayout';
import { Icon } from '../components/ui/Icon';
import { useAuth } from '../context/AuthContext';
import { usePageMeta } from '../hooks/usePageMeta';
import { errorMessage } from '../lib/errors';
import { setRememberMe } from '../lib/session-storage';
import { supabase } from '../lib/supabase';
import { safeNextPath } from '../lib/validation';

export function LoginPage() {
  usePageMeta('Log in · realfeed.', 'Log in to realfeed. A familiar place. A fresh perspective.');
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNextPath(params.get('next'));

  const [email, setEmail] = useState(params.get('email') ?? '');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(params.get('message'));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) navigate(next, { replace: true });
  }, [user, next, navigate]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    const address = email.trim().toLowerCase();
    setBusy(true);
    setError(null);
    setRememberMe(remember);

    const { error: signInError } = await supabase.auth.signInWithPassword({ email: address, password });
    if (signInError?.code === 'email_not_confirmed') {
      await supabase.auth.resend({ type: 'signup', email: address });
      navigate(`/verify?${new URLSearchParams({ email: address, type: 'signup', next })}`);
      return;
    }
    if (signInError) {
      setError(errorMessage(signInError));
      setBusy(false);
      return;
    }
    navigate(next, { replace: true });
  }

  return (
    <AuthLayout headerHint="New around here?" headerLink={{ to: '/signup', label: 'Join realfeed' }}>
      <AuthHeading icon="eco" title="Welcome back." subtitle="A familiar place. A fresh perspective. Let’s get you in.">
        <Link to="/" className="link-accent inline-flex w-fit items-center gap-1 text-label-lg">
          Take a look around the feed
          <Icon name="arrow_forward" className="text-[16px]" />
        </Link>
      </AuthHeading>

      <FormAlert message={error} />

      <form onSubmit={submit} className="flex flex-col gap-md">
        <EmailField id="login-email" value={email} onChange={setEmail} />
        <PasswordField
          id="login-password"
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
            <span className="font-body text-body-sm text-on-surface">Remember me</span>
          </label>
          <Link to={`/forgot-password${email ? `?email=${encodeURIComponent(email.trim())}` : ''}`} className="text-link">
            Forgot password?
          </Link>
        </div>

        <button type="submit" disabled={busy} className="btn-primary w-full">
          {busy ? 'Logging in…' : 'Log in'}
          <Icon name="arrow_forward" className="text-[18px]" />
        </button>

        <GoogleButton next={next} onError={setError} />
      </form>

      <p className="text-center font-body text-body-sm text-on-surface-variant">
        Not on realfeed yet?{' '}
        <Link to={`/signup${next !== '/' ? `?next=${encodeURIComponent(next)}` : ''}`} className="link-accent">
          Create an account
        </Link>
      </p>
    </AuthLayout>
  );
}
