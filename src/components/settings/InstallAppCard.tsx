import type { ReactNode } from 'react';
import { useToast } from '../../context/ToastContext';
import { canGuide, useInstallApp } from '../../lib/pwa';
import { Icon } from '../ui/Icon';

/** "Get the app": install Realfeed on the home screen like a regular app. */
export function InstallAppCard() {
  const { installed, standalone, canInstall, info, startInstall } = useInstallApp();
  const { toast } = useToast();

  let body: ReactNode;
  if (standalone) {
    body = <p className="font-body text-body-md text-on-surface">You’re using the Realfeed app. ✓</p>;
  } else if (installed) {
    body = <p className="font-body text-body-md text-on-surface">Realfeed is installed on this device. Open it from your home screen or app list. ✓</p>;
  } else if (canInstall || canGuide(info)) {
    body = (
      <div className="flex flex-col gap-xs">
        <button
          type="button"
          onClick={async () => {
            if ((await startInstall()) === 'accepted') toast('Realfeed is on your home screen');
          }}
          className="btn-primary w-fit"
        >
          <Icon name="download" className="text-[18px]" />
          Install Realfeed
        </button>
        {!canInstall && <p className="font-body text-body-sm text-on-surface-variant">We’ll show you the exact steps for this browser.</p>}
      </div>
    );
  } else {
    body = (
      <p className="font-body text-body-md text-on-surface">
        This browser can’t install websites as apps. Open <strong>realfeed.sbs</strong> in Chrome, Edge or Safari, or on your phone, to install it.
      </p>
    );
  }

  return (
    <section aria-labelledby="get-app-heading" className="card-section">
      <div className="flex items-start gap-md">
        <img src="/icon-192.png" alt="" width={44} height={44} className="h-11 w-11 shrink-0 rounded-[12px] border border-outline-variant" />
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
