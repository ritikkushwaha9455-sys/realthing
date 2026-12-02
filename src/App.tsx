import { Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { RequireAuth } from './components/layout/RequireAuth';
import { PageLoading } from './components/ui/PageLoading';
import { lazyPage } from './lib/lazyPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ProfilePage } from './pages/ProfilePage';

// Home, Log in and Profile are in the first download; every other screen loads the first time it is opened.
const AdminPage = lazyPage(() => import('./pages/AdminPage'), 'AdminPage');
const ExplorePage = lazyPage(() => import('./pages/ExplorePage'), 'ExplorePage');
const ForgotPasswordPage = lazyPage(() => import('./pages/ForgotPasswordPage'), 'ForgotPasswordPage');
const GuidelinesPage = lazyPage(() => import('./pages/GuidelinesPage'), 'GuidelinesPage');
const MessagesPage = lazyPage(() => import('./pages/MessagesPage'), 'MessagesPage');
const NotificationsPage = lazyPage(() => import('./pages/NotificationsPage'), 'NotificationsPage');
const PostPage = lazyPage(() => import('./pages/PostPage'), 'PostPage');
const ReelsPage = lazyPage(() => import('./pages/ReelsPage'), 'ReelsPage');
const SettingsPage = lazyPage(() => import('./pages/SettingsPage'), 'SettingsPage');
const SignupPage = lazyPage(() => import('./pages/SignupPage'), 'SignupPage');
const StoryLinkPage = lazyPage(() => import('./pages/StoryLinkPage'), 'StoryLinkPage');
const VerifyPage = lazyPage(() => import('./pages/VerifyPage'), 'VerifyPage');

export function App() {
  return (
    <Suspense fallback={<PageLoading fullScreen />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/verify" element={<VerifyPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />

        {/* Admin dashboard has its own layout, separate from the social app. */}
        <Route element={<RequireAuth />}>
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/admin/:section" element={<AdminPage />} />
        </Route>

        <Route element={<AppLayout />}>
          <Route index element={<HomePage />} />
          <Route path="/explore" element={<ExplorePage />} />
          <Route path="/reels" element={<ReelsPage />} />
          <Route path="/stories/:storyId" element={<StoryLinkPage />} />
          <Route path="/u/:handle" element={<ProfilePage />} />
          <Route path="/post/:postId" element={<PostPage />} />
          <Route path="/guidelines" element={<GuidelinesPage />} />
          <Route element={<RequireAuth />}>
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/messages" element={<MessagesPage />} />
            <Route path="/messages/:conversationId" element={<MessagesPage />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
