import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { CodeField, isValidCode } from '../components/auth/CodeField';
import { FormAlert } from '../components/auth/FormAlert';
import { AuthHeading, AuthLayout } from '../components/layout/AuthLayout';
import { Icon } from '../components/ui/Icon';
import { useCooldown } from '../hooks/useCooldown';
import { usePageMeta } from '../hooks/usePageMeta';
import { errorMessage } from '../lib/errors';
import { supabase } from '../lib/supabase';
import { safeNextPath } from '../lib/validation';

// Supabase allows one auth email per address every 60 seconds by default.
const RESEND_SECONDS = 60;

export function VerifyPage() {
  usePageMeta('Check your inbox · realfeed.');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const email = (params.get('email') ?? '').trim();
  // "signup" confirms a new account; "email" is a one-time login code.
  const type = params.get('type') === 'email' ? 'email' : 'signup';
  const next = safeNextPath(params.get('next'));

  const [code, setCode] = useState('');
  const [message, setMessage] = useState<{ text: string; tone: 'error' | 'success' } | null>(null);
  const [busy, setBusy] = useState(false);
  const { remaining, start } = useCooldown(RESEND_SECONDS);

  useEffect(() => setMessage(null), [code]);

  if (!email) return <Navigate to="/login" replace />;

  async function verify(event: FormEvent) {
    event.preventDefault();
    if (!isValidCode(code)) {
      setMessage({ text: 'Enter the code from your email.', tone: 'error' });
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.verifyOtp({ email, token: code, type });
    if (error) {
      setMessage({ text: errorMessage(error), tone: 'error' });
      setBusy(false);
      return;
    }
    navigate(next, { replace: true });
  }

  async function resend() {
    const { error } =
      type === 'signup'
        ? await supabase.auth.resend({ type: 'signup', email })
        : await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
    if (error) {
      setMessage({ text: errorMessage(error), tone: 'error' });
      return;
    }
    setMessage({ text: `A new code is on its way to ${email}.`, tone: 'success' });
    start(RESEND_SECONDS);
  }

  return (
    <AuthLayout headerHint="New around here?" headerLink={{ to: '/signup', label: 'Join realfeed' }}>
      <Link to={`/login?email=${encodeURIComponent(email)}`} className="text-link inline-flex w-fit items-center gap-xs">
        <Icon name="arrow_back" className="text-[16px]" />
        Back to log in
      </Link>

      <AuthHeading
        icon="mail"
        title="Check your inbox."
        subtitle={
          <>
            Enter the code we sent to <strong className="break-all font-label text-on-surface">{email}</strong>.
          </>
        }
      />

      <FormAlert message={message?.text ?? null} tone={message?.tone} />

      <form onSubmit={verify} noValidate className="flex flex-col gap-md">
        <CodeField id="otp-input" value={code} onChange={setCode} hint="Can’t find it? Check your spam or promotions folder." />
        <button type="submit" disabled={busy} className="btn-primary w-full">
          {busy ? 'Verifying…' : type === 'signup' ? 'Verify email' : 'Log in'}
          <Icon name="arrow_forward" className="text-[18px]" />
        </button>
      </form>

      <p className="text-center font-body text-body-sm text-on-surface-variant">
        Didn’t get a code?{' '}
        <button
          type="button"
          onClick={resend}
          disabled={remaining > 0}
          className="rounded-sm font-label text-on-surface underline underline-offset-4 transition-colors duration-state-change hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-default disabled:text-on-surface-variant disabled:no-underline"
        >
          {remaining > 0 ? `Resend code in ${remaining}s` : 'Resend code'}
        </button>
      </p>
    </AuthLayout>
  );
}
