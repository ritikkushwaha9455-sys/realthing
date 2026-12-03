import { useState } from 'react';
import { usePushState } from '../../lib/push';
import { useTurnOnNotifications } from '../settings/PushCard';
import { Icon } from '../ui/Icon';

const DISMISS_KEY = 'realfeed-push-prompt-dismissed';

function wasDismissed() {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return Date.now() - at < 14 * 24 * 3600 * 1000; // ask again after two weeks
  } catch {
    return false;
  }
}

/** Small card at the top of Messages: "Don't miss calls" → Turn on. */
export function PushPrompt() {
  const [dismissed, setDismissed] = useState(wasDismissed);
  const state = usePushState(!dismissed);
  const { turnOn, busy } = useTurnOnNotifications();
  if (dismissed || state !== 'off') return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
    setDismissed(true);
  };

  return (
    <div role="region" aria-label="Turn on notifications" className="mx-md mb-sm flex items-start gap-sm rounded-2xl border border-outline-variant bg-surface-secondary p-sm">
      <span aria-hidden="true" className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary">
        <Icon name="notifications" className="text-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-label text-label-lg text-on-surface">Don’t miss calls</p>
        <p className="font-body text-body-sm text-on-surface-variant">Ring this device for calls and show new messages when Realfeed is closed.</p>
        <button type="button" onClick={() => void turnOn()} disabled={busy} className="btn-primary mt-xs px-md py-2">
          {busy ? 'Turning on…' : 'Turn on'}
        </button>
      </div>
      <button type="button" onClick={dismiss} aria-label="Not now" className="icon-btn -mr-1 -mt-1 h-9 w-9">
        <Icon name="close" className="text-[18px]" />
      </button>
    </div>
  );
}
