import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CodeField, isValidCode } from '../components/auth/CodeField';
import { EmailField } from '../components/auth/EmailField';
import { FormAlert } from '../components/auth/FormAlert';
import { PasswordField } from '../components/auth/PasswordField';
import { AuthHeading, AuthLayout } from '../components/layout/AuthLayout';
import { Icon } from '../components/ui/Icon';
import { useToast } from '../context/ToastContext';
import { useCooldown } from '../hooks/useCooldown';
import { usePageMeta } from '../hooks/usePageMeta';
import { errorMessage } from '../lib/errors';
import { supabase } from '../lib/supabase';
import { MIN_PASSWORD_LENGTH } from '../lib/validation';

const RESEND_SECONDS = 60;

/** Two steps in the auth card style: ask for a code, then enter it with a new password. */
export function ForgotPasswordPage() {
  usePageMeta('Reset password · realfeed.');
  const navigate = useNavigate();
  const { toast } = useToast();
  const [params] = useSearchParams();

  const [step, setStep] = useState<'email' | 'reset'>('email');
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState<{ text: string; tone: 'error' | 'success' } | null>(null);
  const [busy, setBusy] = useState(false);
  const { remaining, start } = useCooldown();

  async function sendCode() {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${window.location.origin}/forgot-password`,
    });
    if (error) throw error;
    start(RESEND_SECONDS);
  }

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    setBusy(true);
    setMessage(null);
    try {
      await sendCode();
      setStep('reset');
    } catch (error) {
      setMessage({ text: errorMessage(error), tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    if (!isValidCode(code)) return setMessage({ text: 'Enter the code from your email.', tone: 'error' });
    if (password.length < MIN_PASSWORD_LENGTH) return setMessage({ text: 'Use at least 8 characters for your new password.', tone: 'error' });
    if (password !== confirm) return setMessage({ text: 'The two passwords don’t match.', tone: 'error' });

    setBusy(true);
    const address = email.trim().toLowerCase();
    const { error: verifyError } = await supabase.auth.verifyOtp({ email: address, token: code, type: 'recovery' });
    if (verifyError) {
      setMessage({ text: errorMessage(verifyError), tone: 'error' });
      setBusy(false);
      return;
    }
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      setMessage({ text: errorMessage(updateError), tone: 'error' });
      setBusy(false);
      return;
    }
    toast('Password updated. You’re logged in.');
    navigate('/', { replace: true });
  }

  async function resend() {
    setMessage(null);
    try {
      await sendCode();
      setMessage({ text: `A new code is on its way to ${email.trim()}.`, tone: 'success' });
    } catch (error) {
      setMessage({ text: errorMessage(error), tone: 'error' });
    }
  }

  return (
    <AuthLayout headerHint="Remembered it?" headerLink={{ to: '/login', label: 'Log in' }}>
      <Link to="/login" className="text-link inline-flex w-fit items-center gap-xs">
        <Icon name="arrow_back" className="text-[16px]" />
        Back to log in
      </Link>

      {step === 'email' ? (
        <>
          <AuthHeading icon="key" title="Reset your password." subtitle="Enter your email and we’ll send you a code to choose a new password." />
          <FormAlert message={message?.text ?? null} tone={message?.tone} />
          <form onSubmit={requestCode} className="flex flex-col gap-md">
            <EmailField id="reset-email" value={email} onChange={setEmail} />
            <button type="submit" disabled={busy} className="btn-primary w-full">
              {busy ? 'Sending code…' : 'Send code'}
              <Icon name="arrow_forward" className="text-[18px]" />
            </button>
          </form>
        </>
      ) : (
        <>
          <AuthHeading
            icon="mail"
            title="Check your inbox."
            subtitle={
              <>
                If <strong className="break-all font-label text-on-surface">{email.trim()}</strong> has an account, a code is on its way.
              </>
            }
          />
          <FormAlert message={message?.text ?? null} tone={message?.tone} />
          <form onSubmit={resetPassword} noValidate className="flex flex-col gap-md">
            <CodeField id="reset-code" value={code} onChange={setCode} />
            <PasswordField
              id="reset-password"
              label="New password"
              value={password}
              onChange={setPassword}
              autoComplete="new-password"
              placeholder="At least 8 characters"
              minLength={MIN_PASSWORD_LENGTH}
            />
            <PasswordField
              id="reset-confirm"
              label="Confirm new password"
              value={confirm}
              onChange={setConfirm}
              autoComplete="new-password"
              placeholder="Type it again"
              minLength={MIN_PASSWORD_LENGTH}
            />
            <button type="submit" disabled={busy} className="btn-primary w-full">
              {busy ? 'Saving…' : 'Save new password'}
              <Icon name="arrow_forward" className="text-[18px]" />
            </button>
          </form>
          <p className="text-center font-body text-body-sm text-on-surface-variant">
            Didn’t get a code?{' '}
            <button
              type="button"
              onClick={resend}
              disabled={remaining > 0}
              className="rounded-sm font-label text-on-surface underline underline-offset-4 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-default disabled:text-on-surface-variant disabled:no-underline"
            >
              {remaining > 0 ? `Resend code in ${remaining}s` : 'Resend code'}
            </button>
          </p>
        </>
      )}
    </AuthLayout>
  );
}
