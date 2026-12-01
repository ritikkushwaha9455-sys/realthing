import type { ReactNode } from 'react';
import { useToast } from '../../context/ToastContext';
import { useInstallApp } from '../../lib/pwa';
import { Icon } from '../ui/Icon';

/** "Get the app": install Realfeed on the home screen like a regular app. */
export function InstallAppCard() {
  const { canInstall, installed, isIOS, install } = useInstallApp();
  const { toast } = useToast();

  let body: ReactNode;
  if (installed) {
    body = <p className="font-body text-body-md text-on-surface">You’re using the Realfeed app. ✓</p>;
  } else if (canInstall) {
    body = (
      <button
        type="button"
        onClick={async () => {
          if (await install()) toast('Realfeed is on your home screen');
        }}
        className="btn-primary w-fit"
      >
        <Icon name="download" className="text-[18px]" />
        Install Realfeed
      </button>
    );
  } else if (isIOS) {
    body = (
      <ol className="flex list-decimal flex-col gap-xs pl-lg font-body text-body-md text-on-surface">
        <li>Open realfeed.sbs in <strong>Safari</strong>.</li>
        <li>Tap the <strong>Share</strong> button (square with an arrow).</li>
        <li>Choose <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</li>
      </ol>
    );
  } else {
    body = (
      <p className="font-body text-body-md text-on-surface">
        On your phone, open <strong>realfeed.sbs</strong> in Chrome, tap the <strong>⋮</strong> menu and choose <strong>Install app</strong> (or <strong>Add to Home screen</strong>).
      </p>
    );
  }

  return (
    <section aria-labelledby="get-app-heading" className="card-section">
      <div className="flex items-start gap-md">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-primary text-on-primary">
          <Icon name="smartphone" className="text-[22px]" />
        </span>
        <div>
          <h2 id="get-app-heading" className="font-title text-title-lg text-on-surface">
            Get the app
          </h2>
          <p className="font-body text-body-sm text-on-surface-variant">Add Realfeed to your home screen. It opens full screen, like any other app.</p>
        </div>
      </div>
      {body}
    </section>
  );
}
