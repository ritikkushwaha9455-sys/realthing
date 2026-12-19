import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { AppPrompts } from './components/layout/AppPrompts';
import { PageViewTracker } from './components/layout/PageViewTracker';
import { ScrollToTop } from './components/layout/ScrollToTop';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { initPwa } from './lib/pwa';
import { isSupabaseConfigured } from './lib/supabase';
import { applyTheme, watchSystemTheme } from './lib/theme';
import { ConfigMissing } from './pages/ConfigMissing';
import '@fontsource-variable/inter';
import './index.css';

applyTheme();
watchSystemTheme();
initPwa();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      {isSupabaseConfigured ? (
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <ScrollToTop />
          <PageViewTracker />
          <ToastProvider>
            <AuthProvider>
              <App />
              <AppPrompts />
            </AuthProvider>
          </ToastProvider>
        </BrowserRouter>
      ) : (
        <ConfigMissing />
      )}
    </ErrorBoundary>
  </StrictMode>,
);
