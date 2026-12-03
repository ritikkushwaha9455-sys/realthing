import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { disablePush, enablePush, usePushState, type PushState } from '../../lib/push';
import { Icon } from '../ui/Icon';

const BLOCKED_HELP = 'Notifications are blocked for Realfeed. Tap the 🔒 (or ⓘ) next to the website address → Permissions → Notifications → Allow. In the installed app: phone Settings → Apps → Realfeed → Notifications.';

/** Shared "Turn on" logic for the Settings card and the Messages prompt. */
export function useTurnOnNotifications() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const turnOn = async () => {
    if (!user || busy) return;
    setBusy(true);
    try {
      const result: PushState = await enablePush(user.id);
      if (result === 'on') toast('Notifications are on for this device');
      else if (result === 'denied') toast('Notifications are blocked. Allow them in the browser’s site settings.');
      else if (result === 'not-setup') toast('Notifications aren’t set up on the server yet.');
    } catch (error) {
      toast((error as Error)?.message || 'Couldn’t turn on notifications. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return { turnOn, busy };
}

/** Settings → "Calls & messages on this device": ring for calls and show messages when Realfeed is closed. */
export function PushCard() {
  const { isAdmin } = useAuth();
  const { toast } = useToast();
  const state = usePushState();
  const { turnOn, busy } = useTurnOnNotifications();
  const [turningOff, setTurningOff] = useState(false);

  if (state === 'not-setup' && !isAdmin) return null;

  let body;
  if (state === 'checking') {
    body = <p className="font-body text-body-md text-on-surface-variant">Checking…</p>;
  } else if (state === 'on') {
    body = (
      <div className="flex flex-col gap-sm">
        <p className="flex items-start gap-xs font-body text-body-md text-on-surface">
          <Icon name="check" className="mt-[3px] shrink-0 text-[18px] text-[#15803D] dark:text-[#4ADE80]" strokeWidth={3} />
          On for this device. Calls ring and new messages show even when Realfeed is closed.
        </p>
        <button
          type="button"
          disabled={turningOff}
          onClick={async () => {
            setTurningOff(true);
            await disablePush().catch(() => toast('Couldn’t turn off. Try again.'));
            setTurningOff(false);
          }}
          className="btn-secondary w-fit"
        >
          {turningOff ? 'Turning off…' : 'Turn off on this device'}
        </button>
      </div>
    );
  } else if (state === 'off') {
    body = (
      <div className="flex flex-col gap-xs">
        <button type="button" onClick={() => void turnOn()} disabled={busy} className="btn-primary w-fit">
          <Icon name="notifications" className="text-[18px]" />
          {busy ? 'Turning on…' : 'Turn on notifications'}
        </button>
        <p className="font-body text-body-sm text-on-surface-variant">Your browser will ask once. Tap Allow.</p>
      </div>
    );
  } else if (state === 'denied') {
    body = <p className="font-body text-body-md text-on-surface">{BLOCKED_HELP}</p>;
  } else if (state === 'needs-install') {
    body = (
      <p className="font-body text-body-md text-on-surface">
        On iPhone and iPad, notifications work in the Realfeed app: add it to your Home Screen (Share → Add to Home Screen), open it from there, then turn this on.
      </p>
    );
  } else if (state === 'not-setup') {
    body = (
      <p className="font-body text-body-md text-on-surface">
        Not set up on the server yet (only admins see this). Run <code>npm run setup:push</code> and <code>supabase/upgrade-push.sql</code>.
      </p>
    );
  } else {
    body = <p className="font-body text-body-md text-on-surface">This browser can’t show notifications. Use Chrome, Edge, Firefox or Samsung Internet, or the installed app.</p>;
  }

  return (
    <section id="phone-notifications" aria-labelledby="push-heading" data-push-state={state} className="card-section">
      <div>
        <h2 id="push-heading" className="font-title text-title-lg text-on-surface">
          Calls &amp; messages on this device
        </h2>
        <p className="font-body text-body-sm text-on-surface-variant">
          Get a ringing notification with Answer / Decline for calls, and new messages, even when Realfeed is closed or the phone is locked.
        </p>
      </div>
      {body}
    </section>
  );
}
