import { createClient } from '@supabase/supabase-js';
import { rememberAwareStorage } from './session-storage';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey);

/** The single Supabase client. Only the public anon key is ever used in the browser. */
export const supabase = createClient(
  supabaseUrl || 'https://not-configured.supabase.co',
  supabaseKey || 'not-configured',
  {
    auth: {
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storage: rememberAwareStorage,
    },
  },
);

export const MEDIA_BUCKET = 'post-media';
export const AVATAR_BUCKET = 'avatars';
