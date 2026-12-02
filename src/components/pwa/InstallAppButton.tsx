import { useToast } from '../../context/ToastContext';
import { useInstallApp } from '../../lib/pwa';
import { Icon } from '../ui/Icon';

/**
 * Header "Install App" pill (beside Search). Opens the browser's install dialog when it offers one,
 * otherwise the steps for this browser. Hidden inside the installed app and where installing isn't possible.
 * Phones: "Install" (icon only on very narrow screens); 768px and up: "Install App".
 */
export function InstallAppButton({ compact = false }: { /** Icon only below 400px (busy headers). */ compact?: boolean }) {
  const { showInstallButton, startInstall } = useInstallApp();
  const { toast } = useToast();
  if (!showInstallButton) return null;

  return (
    <button
      type="button"
      data-install-button
      aria-label="Install Realfeed app"
      onClick={async () => {
        if ((await startInstall()) === 'accepted') toast('Realfeed is on your home screen');
      }}
      className={`inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#176B55] font-body text-[13px] font-semibold text-white transition-colors duration-150 hover:bg-[#135C49] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#176B55] focus-visible:ring-offset-2 focus-visible:ring-offset-surface active:bg-[#0F4A3B] sm:px-3.5 ${
        compact ? 'w-9 px-0 max-[359px]:h-[34px] max-[359px]:w-[34px] min-[400px]:w-auto min-[400px]:px-3' : 'w-9 px-0 max-[359px]:h-[34px] max-[359px]:w-[34px] min-[360px]:w-auto min-[360px]:px-3'
      }`}
    >
      <Icon name="download" strokeWidth={2.25} className="text-[16px]" />
      <span className={compact ? 'hidden min-[400px]:inline' : 'hidden min-[360px]:inline'}>
        Install<span className="hidden md:inline"> App</span>
      </span>
    </button>
  );
}
