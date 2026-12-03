import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { EmailField } from '../components/auth/EmailField';
import { FormAlert } from '../components/auth/FormAlert';
import { GoogleButton } from '../components/auth/GoogleButton';
import { PasswordField } from '../components/auth/PasswordField';
import { AuthLayout } from '../components/layout/AuthLayout';
import { LogoMark } from '../components/ui/LogoMark';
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
      <div className="flex flex-col items-center gap-xs text-center">
        <LogoMark className="h-9 w-10 text-on-surface" />
        <h1 className="mt-xs font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">Log in</h1>
        <p className="font-body text-body-md text-on-surface-variant">Welcome back to realfeed.</p>
      </div>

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

      <div className="flex flex-col items-center gap-sm border-t border-outline-variant pt-md text-center font-body text-body-sm text-on-surface-variant">
        <p>
          Don’t have an account?{' '}
          <Link to={`/signup${next !== '/' ? `?next=${encodeURIComponent(next)}` : ''}`} className="link-accent">
            Sign up
          </Link>
        </p>
        <Link to="/" className="inline-flex items-center gap-1 hover:underline">
          Just looking? Browse the feed
          <Icon name="arrow_forward" className="text-[14px]" />
        </Link>
      </div>
    </AuthLayout>
  );
}
