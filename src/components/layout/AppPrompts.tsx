import { useEffect, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useToast } from '../../context/ToastContext';
import { applyUpdate, dismissUpdate, useInstallApp } from '../../lib/pwa';
import { Icon } from '../ui/Icon';

const AUTH_PAGES = ['/login', '/signup', '/verify', '/forgot-password'];
// Full-screen or typing screens where a banner would cover the content or the message box.
const NO_INSTALL_PROMPT = [...AUTH_PAGES, '/admin', '/reels', '/messages', '/stories'];
const startsWithAny = (pathname: string, list: string[]) => list.some((path) => pathname === path || pathname.startsWith(`${path}/`));

function Card({ label, icon, title, text, action, onClose, closeLabel }: {
  label: string;
  icon: ReactNode;
  title: string;
  text: ReactNode;
  action?: ReactNode;
  onClose: () => void;
  closeLabel: string;
}) {
  return (
    <section
      aria-label={label}
      className="pointer-events-auto flex w-full max-w-[440px] items-center gap-3 rounded-[16px] border border-outline-variant bg-surface/95 py-2 pl-3 pr-1 shadow-[0_8px_28px_rgba(0,0,0,0.16)] backdrop-blur-md animate-[prompt-in_200ms_ease-out] dark:shadow-[0_8px_28px_rgba(0,0,0,0.5)]"
    >
      {icon}
      <div className="min-w-0 flex-1 py-0.5">
        <p className="truncate font-body text-[14px] font-semibold leading-5 text-on-surface">{title}</p>
        <p className="line-clamp-2 font-body text-[12.5px] leading-[18px] text-on-surface-variant">{text}</p>
      </div>
      {action}
      <button
        type="button"
        onClick={onClose}
        aria-label={closeLabel}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[20px] text-on-surface-variant hover:bg-surface-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Icon name="close" />
      </button>
    </section>
  );
}

const AppIcon = () => <img src="/icon-192.png" alt="" width={40} height={40} className="h-10 w-10 shrink-0 rounded-[10px] border border-outline-variant max-[359px]:hidden" />;

const actionClass =
  'tap-target relative inline-flex h-9 shrink-0 items-center justify-center rounded-full bg-primary px-4 font-body text-[14px] font-semibold text-on-primary transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';

/** Small banners above the bottom nav: "New version — Refresh", "Install Realfeed" (Android/desktop) and the iPhone Home Screen tip. */
export function AppPrompts() {
  const { pathname } = useLocation();
  const { toast } = useToast();
  const { showInstallBanner, showIOSGuide, updateReady, install, dismissInstall, dismissIOSGuide } = useInstallApp();

  // Let the page settle first; an install offer on the very first paint feels pushy.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(true), 3000);
    return () => window.clearTimeout(timer);
  }, []);

  const installAllowed = settled && !startsWithAny(pathname, NO_INSTALL_PROMPT);
  const hasTabBar = !startsWithAny(pathname, [...AUTH_PAGES, '/admin']);

  let card: ReactNode = null;
  if (updateReady) {
    card = (
      <Card
        label="Update available"
        icon={
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-surface-secondary text-[20px] text-on-surface max-[359px]:hidden">
            <Icon name="refresh" />
          </span>
        }
        title="Update ready"
        text="Refresh for the newest Realfeed."
        action={
          <button type="button" onClick={applyUpdate} className={actionClass}>
            Refresh
          </button>
        }
        onClose={dismissUpdate}
        closeLabel="Later"
      />
    );
  } else if (installAllowed && showInstallBanner) {
    card = (
      <Card
        label="Install Realfeed"
        icon={<AppIcon />}
        title="Install Realfeed"
        text="Full screen, from your home screen."
        action={
          <button
            type="button"
            onClick={async () => {
              if (await install()) toast('Realfeed is on your home screen');
            }}
            className={actionClass}
          >
            Install
          </button>
        }
        onClose={dismissInstall}
        closeLabel="Not now"
      />
    );
  } else if (installAllowed && showIOSGuide) {
    card = (
      <Card
        label="Add Realfeed to your Home Screen"
        icon={<AppIcon />}
        title="Add Realfeed to your Home Screen"
        text={
          <>
            Tap <Icon name="apple_share" className="relative -top-0.5 mx-0.5 inline-block align-middle text-[15px] text-[#007AFF] dark:text-[#0A84FF]" />
            <span className="sr-only">the Share button</span> then <strong className="font-semibold text-on-surface">Add to Home Screen</strong>.
          </>
        }
        onClose={dismissIOSGuide}
        closeLabel="Not now"
      />
    );
  }

  if (!card) return null;

  return (
    <div
      data-app-prompt
      className={`pointer-events-none fixed inset-x-0 z-[45] flex justify-center px-3 lg:inset-x-auto lg:bottom-6 lg:right-6 lg:w-[400px] lg:px-0 ${
        hasTabBar ? 'bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px)+0.5rem)]' : 'bottom-[calc(env(safe-area-inset-bottom,0px)+0.75rem)]'
      }`}
    >
      {card}
    </div>
  );
}
