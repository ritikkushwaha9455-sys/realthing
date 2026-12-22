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
import { MIN_PASSWORD_LENGTH, handleProblem, normalizeHandle, safeNextPath } from '../lib/validation';
import { isHandleAvailable } from '../services/profiles';

type HandleState = { status: 'idle' | 'checking' | 'ok' | 'error'; message?: string };

export function SignupPage() {
  usePageMeta('Create account · realfeed.', 'Join realfeed. Create your space for candid moments and honest thoughts.');
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNextPath(params.get('next'));

  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [handleState, setHandleState] = useState<HandleState>({ status: 'idle' });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agreed, setAgreed] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) navigate(next, { replace: true });
  }, [user, next, navigate]);

  async function checkHandle(value = handle): Promise<boolean> {
    const problem = handleProblem(value);
    if (problem) {
      setHandleState({ status: 'error', message: problem });
      return false;
    }
    setHandleState({ status: 'checking' });
    try {
      const available = await isHandleAvailable(value);
      setHandleState(available ? { status: 'ok', message: `@${value} is yours if you want it.` } : { status: 'error', message: `@${value} is taken. Try another one.` });
      return available;
    } catch {
      setHandleState({ status: 'idle' }); // the database double-checks on sign-up anyway
      return true;
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!event.currentTarget.reportValidity()) return;
    if (!(await checkHandle())) return;

    const address = email.trim().toLowerCase();
    setBusy(true);
    setError(null);
    setRememberMe(true);

    const { data, error: signUpError } = await supabase.auth.signUp({
      email: address,
      password,
      options: {
        data: { full_name: name.trim(), handle },
        emailRedirectTo: new URL(next, window.location.origin).href,
      },
    });

    if (signUpError) {
      setError(errorMessage(signUpError));
      setBusy(false);
      return;
    }
    // With email confirmation on, Supabase hides "already registered" by returning a user without identities.
    if (data.user && data.user.identities?.length === 0) {
      setError('An account with this email already exists. Log in instead.');
      setBusy(false);
      return;
    }
    if (data.session) {
      navigate(next, { replace: true });
      return;
    }
    navigate(`/verify?${new URLSearchParams({ email: address, type: 'signup', next })}`);
  }

  return (
    <AuthLayout headerHint="Already on realfeed?" headerLink={{ to: '/login', label: 'Log in' }}>
      <AuthHeading icon="person_add" title="Join realfeed." subtitle="Create your space for candid moments and honest thoughts." />

      <FormAlert message={error} />

      <form onSubmit={submit} className="flex flex-col gap-md">
        <div className="grid grid-cols-1 gap-sm sm:grid-cols-2">
          <div className="field">
            <label htmlFor="signup-name" className="field-label">
              Full name
            </label>
            <input
              id="signup-name"
              required
              maxLength={50}
              autoComplete="name"
              placeholder="Jamie Parker"
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="input"
            />
          </div>
          <div className="field">
            <label htmlFor="signup-handle" className="field-label">
              Handle
            </label>
            <input
              id="signup-handle"
              required
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="@jamieparker"
              value={handle ? `@${handle}` : ''}
              onChange={(event) => {
                setHandle(normalizeHandle(event.target.value));
                setHandleState({ status: 'idle' });
              }}
              onBlur={() => handle && void checkHandle()}
              aria-invalid={handleState.status === 'error'}
              aria-describedby="signup-handle-hint"
              className="input"
            />
          </div>
          <p
            id="signup-handle-hint"
            aria-live="polite"
            className={`sm:col-span-2 ${handleState.status === 'error' ? 'field-error' : 'field-hint'} ${handleState.message || handleState.status === 'checking' ? '' : 'sr-only'}`}
          >
            {handleState.status === 'checking' ? 'Checking…' : handleState.message ?? 'Letters, numbers and underscores.'}
          </p>
        </div>

        <EmailField id="signup-email" value={email} onChange={setEmail} />
        <PasswordField
          id="signup-password"
          label="Password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          placeholder="At least 8 characters"
          minLength={MIN_PASSWORD_LENGTH}
        />

        <label className="inline-flex cursor-pointer items-start gap-sm pt-xs">
          <input
            type="checkbox"
            required
            checked={agreed}
            onChange={(event) => setAgreed(event.target.checked)}
            className="mt-0.5 rounded-sm border-outline text-accent focus:ring-accent"
          />
          <span className="font-body text-body-sm text-on-surface-variant">
            I agree to the{' '}
            <Link to="/terms" target="_blank" className="link-accent font-body">
              Terms of Service
            </Link>
            ,{' '}
            <Link to="/privacy" target="_blank" className="link-accent font-body">
              Privacy Policy
            </Link>{' '}
            and{' '}
            <Link to="/guidelines" target="_blank" className="link-accent font-body">
              community guidelines
            </Link>
            .
          </span>
        </label>

        <button type="submit" disabled={busy} className="btn-primary w-full">
          {busy ? 'Creating account…' : 'Create account'}
          <Icon name="arrow_forward" className="text-[18px]" />
        </button>

        <GoogleButton next={next} onError={setError} />
      </form>

      <p className="text-center font-body text-body-sm text-on-surface-variant">
        Already have an account?{' '}
        <Link to="/login" className="link-accent">
          Log in
        </Link>
      </p>
    </AuthLayout>
  );
}
