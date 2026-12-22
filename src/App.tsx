import { Suspense, useEffect } from 'react';
import { Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { RequireAuth } from './components/layout/RequireAuth';
import { PageLoading } from './components/ui/PageLoading';
import { lazyPage } from './lib/lazyPage';
import { useAuth } from './context/AuthContext';
import { publishDueScheduled } from './services/scheduled';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ProfilePage } from './pages/ProfilePage';

// Home, Log in and Profile are in the first download; every other screen loads the first time it is opened.
const AdminPage = lazyPage(() => import('./pages/AdminPage'), 'AdminPage');
const AboutPage = lazyPage(() => import('./pages/AboutPage'), 'AboutPage');
const AdminLoginPage = lazyPage(() => import('./pages/AdminLoginPage'), 'AdminLoginPage');
const ContactPage = lazyPage(() => import('./pages/ContactPage'), 'ContactPage');
const ExplorePage = lazyPage(() => import('./pages/ExplorePage'), 'ExplorePage');
const ForgotPasswordPage = lazyPage(() => import('./pages/ForgotPasswordPage'), 'ForgotPasswordPage');
const GuidelinesPage = lazyPage(() => import('./pages/GuidelinesPage'), 'GuidelinesPage');
const LegalPage = lazyPage(() => import('./pages/LegalPage'), 'LegalPage');
const MessagesPage = lazyPage(() => import('./pages/MessagesPage'), 'MessagesPage');
const NotificationsPage = lazyPage(() => import('./pages/NotificationsPage'), 'NotificationsPage');
const PostPage = lazyPage(() => import('./pages/PostPage'), 'PostPage');
const ReelsPage = lazyPage(() => import('./pages/ReelsPage'), 'ReelsPage');
const ScheduledPage = lazyPage(() => import('./pages/ScheduledPage'), 'ScheduledPage');
const SettingsPage = lazyPage(() => import('./pages/SettingsPage'), 'SettingsPage');
const SignupPage = lazyPage(() => import('./pages/SignupPage'), 'SignupPage');
const StoryLinkPage = lazyPage(() => import('./pages/StoryLinkPage'), 'StoryLinkPage');
const VerifyPage = lazyPage(() => import('./pages/VerifyPage'), 'VerifyPage');

/**
 * After the first screen is up, quietly fetch the screens behind the bottom bar and header,
 * so tapping them is instant. Skipped when the phone's Data Saver is on.
 */
function usePrefetchScreens() {
  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (connection?.saveData) return;
    let timer = 0;
    const run = () => {
      for (const load of [
        () => import('./pages/MessagesPage'),
        () => import('./pages/ReelsPage'),
        () => import('./pages/ExplorePage'),
        () => import('./pages/NotificationsPage'),
        () => import('./pages/PostPage'),
      ])
        load().catch(() => undefined);
    };
    const schedule = () => {
      timer = window.setTimeout(() => ('requestIdleCallback' in window ? window.requestIdleCallback(run, { timeout: 3000 }) : run()), 2000);
    };
    if (document.readyState === 'complete') schedule();
    else window.addEventListener('load', schedule, { once: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('load', schedule);
    };
  }, []);
}

/**
 * Scheduled posts are shared by a database job every minute. As a fallback (if that job is off),
 * signed-in visitors ask the database to share anything that is due: on opening and every 2 minutes.
 */
function usePublishScheduled() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  useEffect(() => {
    if (!userId) return;
    const run = () => {
      if (document.visibilityState === 'visible') void publishDueScheduled();
    };
    const first = window.setTimeout(run, 3000);
    const timer = window.setInterval(run, 120_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [userId]);
}

export function App() {
  usePrefetchScreens();
  usePublishScheduled();
  return (
    <Suspense fallback={<PageLoading fullScreen />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/verify" element={<VerifyPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />

        {/* Admin dashboard has its own login and layout, separate from the social app. */}
        <Route path="/admin/login" element={<AdminLoginPage />} />
        <Route element={<RequireAuth loginPath="/admin/login" />}>
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/admin/:section" element={<AdminPage />} />
          <Route path="/admin/users/:userId" element={<AdminPage />} />
        </Route>

        <Route element={<AppLayout />}>
          <Route index element={<HomePage />} />
          <Route path="/explore" element={<ExplorePage />} />
          <Route path="/reels" element={<ReelsPage />} />
          <Route path="/stories/:storyId" element={<StoryLinkPage />} />
          <Route path="/u/:handle" element={<ProfilePage />} />
          <Route path="/post/:postId" element={<PostPage />} />
          <Route path="/guidelines" element={<GuidelinesPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/privacy" element={<LegalPage doc="privacy" />} />
          <Route path="/terms" element={<LegalPage doc="terms" />} />
          <Route path="/copyright" element={<LegalPage doc="copyright" />} />
          <Route element={<RequireAuth />}>
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/scheduled" element={<ScheduledPage />} />
            <Route path="/messages" element={<MessagesPage />} />
            <Route path="/messages/:conversationId" element={<MessagesPage />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
