/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  /** Cloudflare media Worker address (public), e.g. https://realfeed-media.NAME.workers.dev */
  readonly VITE_MEDIA_WORKER_URL?: string;
  /** "r2" = new uploads go to Cloudflare R2; anything else = Supabase Storage. */
  readonly VITE_MEDIA_UPLOADS?: string;
  /** Optional TURN relay for calls on strict networks (comma-separated turn: URLs). */
  readonly VITE_TURN_URLS?: string;
  readonly VITE_TURN_USERNAME?: string;
  readonly VITE_TURN_CREDENTIAL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
