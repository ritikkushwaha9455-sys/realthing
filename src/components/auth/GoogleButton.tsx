import { useState } from 'react';
import { ANDROID_AUTH_REDIRECT, androidApp } from '../../lib/androidApp';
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
    const app = androidApp();
    if (app) {
      // Inside the Realfeed Android app Google only allows signing in through the browser; it then
      // sends you back to the app, which finishes the sign-in here.
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: ANDROID_AUTH_REDIRECT, skipBrowserRedirect: true },
      });
      if (error || !data?.url) {
        onError(errorMessage(error, 'Google sign-in isn’t available right now.'));
      } else {
        const path = new URL(next, window.location.origin);
        app.signInExternally(data.url, `${path.pathname}${path.search}`);
      }
      setBusy(false);
      return;
    }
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
