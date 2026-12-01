import { useState } from 'react';
import { errorMessage } from '../../lib/errors';
import { setRememberMe } from '../../lib/session-storage';
import { supabase } from '../../lib/supabase';
import { Icon } from '../ui/Icon';

interface GoogleButtonProps {
  next: string;
  onError: (message: string) => void;
}

export function GoogleButton({ next, onError }: GoogleButtonProps) {
  const [busy, setBusy] = useState(false);

  async function signIn() {
    setBusy(true);
    setRememberMe(true);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: new URL(next, window.location.origin).href },
    });
    if (error) {
      onError(errorMessage(error, 'Google sign-in isn’t available right now.'));
      setBusy(false);
    }
  }

  return (
    <>
      <div className="flex items-center gap-md py-xs">
        <hr className="flex-1 border-outline-variant" />
        <span className="font-body text-body-sm text-on-surface-variant">or keep it simple</span>
        <hr className="flex-1 border-outline-variant" />
      </div>
      <button type="button" onClick={signIn} disabled={busy} className="btn-secondary w-full">
        <Icon name="account_circle" className="text-[18px]" />
        {busy ? 'Opening Google…' : 'Continue with Google'}
      </button>
    </>
  );
}
