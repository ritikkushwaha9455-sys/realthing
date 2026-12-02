import { useEffect, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useToast } from '../../context/ToastContext';
import { applyUpdate, dismissUpdate, useInstallApp } from '../../lib/pwa';
import { InstallGuide } from '../pwa/InstallGuide';
import { Icon } from '../ui/Icon';

const AUTH_PAGES = ['/login', '/signup', '/verify', '/forgot-password'];
// Full-screen or typing screens where a banner would cover videos, captions or the message box.
const NO_INSTALL_BANNER = [...AUTH_PAGES, '/admin', '/reels', '/messages', '/stories'];
const startsWithAny = (pathname: string, list: string[]) => list.some((path) => pathname === path || pathname.startsWith(`${path}/`));

/** Compact near-black floating card: icon · title + line · white pill · ×. */
function FloatingCard({ label, icon, title, text, actionLabel, onAction, closeLabel, onClose }: {
  label: string;
  icon: ReactNode;
  title: string;
  text: string;
  actionLabel: string;
  onAction: () => void;
  closeLabel: string;
  onClose: () => void;
}) {
  return (
    <section
      aria-label={label}
      className="pointer-events-auto flex w-full max-w-[440px] items-center gap-3 rounded-[20px] border border-white/10 bg-[#171717] py-2.5 pl-2.5 pr-1.5 text-white shadow-[0_10px_30px_rgba(0,0,0,0.22)] animate-[prompt-in_200ms_ease-out] max-[349px]:gap-2 max-[349px]:pl-2"
    >
      {icon}
      <div className="min-w-0 flex-1">
        <p className="truncate font-body text-[15px] font-semibold leading-5 tracking-[-0.01em] max-[349px]:text-[14px]">{title}</p>
        <p className="line-clamp-2 font-body text-[13px] leading-[17px] text-[#A3A3A3]">{text}</p>
      </div>
      <button
        type="button"
        onClick={onAction}
        className="inline-flex h-9 shrink-0 items-center justify-center rounded-full bg-white px-4 font-body max-[349px]:px-3 text-[14px] font-semibold text-[#171717] transition-[background-color,transform] duration-100 hover:bg-[#EDEDED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#171717] active:scale-[0.96] active:bg-[#D9D9D9]"
      >
        {actionLabel}
      </button>
      <button
        type="button"
        onClick={onClose}
        aria-label={closeLabel}
        className="flex h-10 w-9 shrink-0 items-center justify-center rounded-full text-[18px] max-[349px]:w-8 text-[#A3A3A3] transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        <Icon name="close" />
      </button>
    </section>
  );
}

const LOGO = (
  <img
    src="/icon-192.png"
    alt=""
    width={44}
    height={44}
    className="h-11 w-11 shrink-0 rounded-[12px] ring-1 ring-inset ring-white/10 max-[349px]:h-9 max-[349px]:w-9 max-[349px]:rounded-[10px]"
  />
);

/**
 * Floating prompts above the bottom nav: "Update ready → Refresh" and "Install Realfeed".
 * Install opens the browser's own install dialog when it offers one, otherwise the steps for this browser.
 * Also hosts the install steps sheet used by the header button and Settings.
 */
export function AppPrompts() {
  const { pathname } = useLocation();
  const { toast } = useToast();
  const { showInstallBanner, updateReady, startInstall, dismissInstall } = useInstallApp();

  // Let the page settle first; an install offer on the very first paint feels pushy.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(true), 3000);
    return () => window.clearTimeout(timer);
  }, []);

  const hasTabBar = !startsWithAny(pathname, [...AUTH_PAGES, '/admin']);
  let card: ReactNode = null;
  if (updateReady) {
    card = (
      <FloatingCard
        label="Update available"
        icon={
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-white/10 text-[20px] max-[349px]:hidden">
            <Icon name="refresh" />
          </span>
        }
        title="Update ready"
        text="Refresh for the newest Realfeed."
        actionLabel="Refresh"
        onAction={applyUpdate}
        closeLabel="Later"
        onClose={dismissUpdate}
      />
    );
  } else if (settled && showInstallBanner && !startsWithAny(pathname, NO_INSTALL_BANNER)) {
    card = (
      <FloatingCard
        label="Install Realfeed"
        icon={LOGO}
        title="Install Realfeed"
        text="Full screen, from your home screen."
        actionLabel="Install"
        onAction={async () => {
          if ((await startInstall()) === 'accepted') toast('Realfeed is on your home screen');
        }}
        closeLabel="Not now"
        onClose={dismissInstall}
      />
    );
  }

  return (
    <>
      {card && (
        <div
          data-app-prompt
          className={`pointer-events-none fixed inset-x-0 z-[45] flex justify-center px-3 lg:inset-x-auto lg:bottom-6 lg:right-6 lg:w-[400px] lg:px-0 ${
            hasTabBar ? 'bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px)+0.75rem)]' : 'bottom-[calc(env(safe-area-inset-bottom,0px)+0.75rem)]'
          }`}
        >
          {card}
        </div>
      )}
      <InstallGuide />
    </>
  );
}
