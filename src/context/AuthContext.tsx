import type { Session, User } from '@supabase/supabase-js';
import { disablePush } from '../lib/push';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import { fetchIsAdmin } from '../services/moderation';
import { fetchProfileById, fetchSettings, updateProfile } from '../services/profiles';
import type { Profile, UserSettings } from '../types/models';
import { useToast } from './ToastContext';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  settings: UserSettings | null;
  /** Moderator (listed in the admins table). */
  isAdmin: boolean;
  /** True once the admin check for the current account has finished. */
  adminChecked: boolean;
  /** True until we know whether someone is logged in (and have their profile). */
  loading: boolean;
  profileError: boolean;
  setProfile: (profile: Profile) => void;
  setSettings: (settings: UserSettings) => void;
  reloadProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { toast } = useToast();
  const [session, setSession] = useState<Session | null>(null);
  const [initialized, setInitialized] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [profileError, setProfileError] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminCheckedFor, setAdminCheckedFor] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setInitialized(true);
    });
    // Keep this callback synchronous: calling Supabase inside it can deadlock the auth client.
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user.id ?? null;

  const loadProfile = useCallback(
    async (id: string) => {
      setProfileError(false);
      try {
        const [nextProfile, nextSettings] = await Promise.all([fetchProfileById(id), fetchSettings(id)]);
        if (!nextProfile) throw new Error('Profile not found');
        if (nextProfile.deactivatedAt) {
          // Signing back in reactivates a paused account.
          setProfile(await updateProfile(id, { deactivatedAt: null }));
          toast('Welcome back. Your account is active again.');
        } else {
          setProfile(nextProfile);
        }
        setSettings(nextSettings);
        fetchIsAdmin()
          .then(setIsAdmin)
          .catch(() => setIsAdmin(false))
          .finally(() => setAdminCheckedFor(id));
      } catch (error) {
        console.error('Could not load your profile', error);
        setProfileError(true);
      }
    },
    [toast],
  );

  useEffect(() => {
    if (!userId) {
      setProfile(null);
      setSettings(null);
      setProfileError(false);
      setIsAdmin(false);
      setAdminCheckedFor(null);
      return;
    }
    void loadProfile(userId);
  }, [userId, loadProfile]);

  const signOut = useCallback(async () => {
    // This device stops getting the notifications of the person logging out.
    await Promise.race([disablePush().catch(() => undefined), new Promise((resolve) => window.setTimeout(resolve, 3000))]);
    const { error } = await supabase.auth.signOut();
    if (error) console.error('Sign-out failed', error);
    setSession(null);
  }, []);

  const reloadProfile = useCallback(async () => {
    if (userId) await loadProfile(userId);
  }, [userId, loadProfile]);

  const loading = !initialized || (Boolean(userId) && profile?.id !== userId && !profileError);
  const adminChecked = Boolean(userId) && adminCheckedFor === userId;

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      profile,
      settings,
      isAdmin,
      adminChecked,
      loading,
      profileError,
      setProfile,
      setSettings,
      reloadProfile,
      signOut,
    }),
    [session, profile, settings, isAdmin, adminChecked, loading, profileError, reloadProfile, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
