import { Suspense, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { ComposerProvider } from '../../context/ComposerContext';
import { CallProvider } from '../../context/CallContext';
import { MessagesProvider } from '../../context/MessagesContext';
import { NotificationsProvider } from '../../context/NotificationsContext';
import { AppHeader } from './AppHeader';
import { GuestLoginPrompt } from './GuestLoginPrompt';
import { PageLoading } from '../ui/PageLoading';
import { MobileTabBar } from './MobileTabBar';
import { PushBridge } from './PushBridge';
import { SiteFooter } from './SiteFooter';
import { Sidebar } from './Sidebar';

/** Shell of the Home feed, Profile, Settings and Activity screens. */
export function AppLayout() {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();

  useEffect(() => setMenuOpen(false), [location.pathname, location.search]);

  return (
    <NotificationsProvider>
      <MessagesProvider>
      <CallProvider>
      <ComposerProvider>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-md focus:top-md focus:z-[70] focus:rounded-full focus:bg-primary focus:px-md focus:py-2 focus:text-on-primary"
        >
          Skip to content
        </a>
        <div className="flex min-h-screen flex-col pb-[calc(3.5rem+env(safe-area-inset-bottom,0px)+0.5rem)] lg:pb-0">
          <AppHeader menuOpen={menuOpen} onToggleMenu={() => setMenuOpen((open) => !open)} />
          <div className="mx-auto grid w-full max-w-7xl flex-1 grid-cols-1 items-start gap-xl px-md py-lg lg:grid-cols-12 lg:px-lg">
            <Sidebar open={menuOpen} />
            <main id="main" tabIndex={-1} className="flex min-w-0 flex-col gap-lg focus:outline-none lg:col-span-9">
              {/* Header, sidebar and bottom nav stay put while a screen's code loads. */}
              <Suspense fallback={<PageLoading />}>
                <Outlet />
              </Suspense>
            </main>
          </div>
          <SiteFooter />
        </div>
        <MobileTabBar />
        <PushBridge />
        <GuestLoginPrompt />
      </ComposerProvider>
      </CallProvider>
      </MessagesProvider>
    </NotificationsProvider>
  );
}
