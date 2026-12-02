import type { ReactNode } from 'react';
import { useToast } from '../../context/ToastContext';
import { closeInstallGuide, useInstallApp, type BrowserInfo } from '../../lib/pwa';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';

const B = ({ children }: { children: ReactNode }) => <strong className="font-semibold text-on-surface">{children}</strong>;
const ShareIcon = () => (
  <>
    <Icon name="apple_share" className="relative -top-0.5 mx-0.5 inline-block align-middle text-[16px] text-[#007AFF] dark:text-[#0A84FF]" />
    <span className="sr-only">(Share)</span>
  </>
);

interface Guide {
  heading: string;
  steps: ReactNode[];
  note?: string;
  copyLink?: boolean;
}

const BROWSER_NAMES: Record<BrowserInfo['browser'], string> = {
  chrome: 'Chrome',
  safari: 'Safari',
  edge: 'Edge',
  firefox: 'Firefox',
  samsung: 'Samsung Internet',
  opera: 'Opera',
  inapp: 'an in-app browser',
  other: 'your browser',
};

/** Exact steps for the browser in use (only the browser itself can install an app; we can't press its buttons). */
export function guideFor(info: BrowserInfo): Guide {
  if (info.platform === 'ios') {
    if (info.browser === 'inapp') {
      return {
        heading: 'Open Realfeed in Safari first',
        steps: [
          <>Apps like Instagram open links inside themselves, where Add to Home Screen isn’t available. Tap <B>⋯</B> and choose <B>Open in browser</B> (or copy the link below and paste it into Safari).</>,
          <>In Safari, tap Share <ShareIcon />, then <B>Add to Home Screen</B>.</>,
        ],
        copyLink: true,
      };
    }
    if (info.browser === 'safari') {
      return {
        heading: 'Add to Home Screen',
        steps: [
          <>Tap the <B>Share</B> button <ShareIcon /> in Safari’s toolbar. (On iOS 26, tap <B>⋯</B> first, then <B>Share</B>.)</>,
          <>Scroll down and tap <B>Add to Home Screen</B>.</>,
          <>If you see <B>Open as Web App</B>, keep it on. Then tap <B>Add</B>.</>,
        ],
      };
    }
    if (info.version && info.version < 1604) {
      return {
        heading: 'Use Safari for this',
        steps: [<>On this iOS version only Safari can add websites to the Home Screen. Copy the link below and open it in <B>Safari</B>.</>, <>Tap Share <ShareIcon />, then <B>Add to Home Screen</B>.</>],
        copyLink: true,
      };
    }
    return {
      heading: 'Add to Home Screen',
      steps: [
        <>Tap the <B>Share</B> button <ShareIcon /> — in the address bar, or inside the <B>⋯</B> / <B>☰</B> menu.</>,
        <>Tap <B>Add to Home Screen</B>, then <B>Add</B>.</>,
      ],
    };
  }

  if (info.platform === 'android') {
    switch (info.browser) {
      case 'samsung':
        return { heading: 'Add to Home screen', steps: [<>Tap the <B>☰</B> menu at the bottom right.</>, <>Tap <B>Add page to</B>, then <B>Home screen</B>.</>] };
      case 'firefox':
        return { heading: 'Add to Home screen', steps: [<>Tap the <B>⋮</B> menu.</>, <>Tap <B>Add app to Home screen</B> (or <B>Install</B>), then confirm.</>] };
      case 'edge':
        return { heading: 'Add to phone', steps: [<>Tap the <B>⋯</B> menu at the bottom.</>, <>Tap <B>Add to phone</B>, then <B>Install</B>.</>] };
      case 'opera':
        return { heading: 'Add to Home screen', steps: [<>Tap the <B>⋮</B> menu.</>, <>Tap <B>Add to</B>, then <B>Home screen</B>.</>] };
      case 'inapp':
        return {
          heading: 'Open Realfeed in Chrome first',
          steps: [
            <>Apps like Instagram open links inside themselves, where installing isn’t available. Tap <B>⋮</B> and choose <B>Open in Chrome</B> (or <B>Open in browser</B>).</>,
            <>In Chrome, tap <B>⋮</B> → <B>Add to Home screen</B> → <B>Install</B>.</>,
          ],
          copyLink: true,
        };
      case 'chrome':
        return {
          heading: 'Install from the Chrome menu',
          steps: [<>Tap <B>⋮</B> at the top right of Chrome.</>, <>Tap <B>Add to Home screen</B> (or <B>Install app</B>).</>, <>Tap <B>Install</B>.</>],
        };
      default:
        return { heading: 'Add to Home screen', steps: [<>Open your browser’s menu.</>, <>Choose <B>Add to Home screen</B> or <B>Install app</B>.</>] };
    }
  }

  switch (info.browser) {
    case 'chrome':
      return {
        heading: 'Install on this computer',
        steps: [<>Click the <B>Install</B> icon at the right end of the address bar.</>, <>Or open <B>⋮</B> → <B>Cast, save and share</B> → <B>Install page as app</B>.</>],
      };
    case 'edge':
      return {
        heading: 'Install on this computer',
        steps: [<>Click the <B>App available</B> icon in the address bar.</>, <>Or open <B>⋯</B> → <B>Apps</B> → <B>Install this site as an app</B>.</>],
      };
    case 'safari':
      return {
        heading: 'Add to Dock',
        steps: [<>In the menu bar choose <B>File</B> → <B>Add to Dock</B>.</>, <>Click <B>Add</B>. (Needs macOS Sonoma or later.)</>],
      };
    default:
      return {
        heading: 'Use Chrome, Edge or Safari',
        steps: [<>This browser can’t install websites as apps. Open <B>realfeed.sbs</B> in Chrome, Edge or Safari and install it from there.</>],
        copyLink: true,
      };
  }
}

/** Bottom sheet (phones) / dialog (computers) with install steps for the browser in use. */
export function InstallGuide() {
  const { guideOpen, info } = useInstallApp();
  const { toast } = useToast();
  if (!guideOpen) return null;
  const guide = guideFor(info);
  const where = info.platform === 'ios' ? 'iPhone / iPad' : info.platform === 'android' ? 'Android' : 'computer';

  return (
    <Modal open onClose={closeInstallGuide} title="Install Realfeed" size="md">
      <div className="flex items-center gap-3">
        <img src="/icon-192.png" alt="" width={48} height={48} className="h-12 w-12 shrink-0 rounded-[12px] border border-outline-variant" />
        <div className="min-w-0">
          <p className="font-body text-[15px] font-semibold text-on-surface">{guide.heading}</p>
          <p className="font-body text-[13px] text-on-surface-variant">
            Steps for {BROWSER_NAMES[info.browser]} on {where}. Realfeed then opens full screen from your {info.platform === 'desktop' ? 'Dock / Start menu' : 'home screen'}.
          </p>
        </div>
      </div>
      <ol className="flex flex-col gap-3" aria-label="Install steps">
        {guide.steps.map((step, index) => (
          <li key={index} className="flex gap-3 font-body text-[14px] leading-6 text-on-surface-variant">
            <span aria-hidden="true" className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-on-surface text-[11px] font-semibold text-surface">
              {index + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <div className="flex flex-col gap-2 sm:flex-row-reverse">
        <button type="button" onClick={closeInstallGuide} className="btn-primary w-full sm:w-auto">
          Got it
        </button>
        {guide.copyLink && (
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(`${window.location.origin}/`);
                toast('Link copied');
              } catch {
                toast(`Copy this link: ${window.location.origin}/`);
              }
            }}
            className="btn-secondary w-full sm:w-auto"
          >
            <Icon name="link" className="text-[18px]" />
            Copy link
          </button>
        )}
      </div>
    </Modal>
  );
}
