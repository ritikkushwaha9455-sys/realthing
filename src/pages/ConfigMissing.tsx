import { StatusCard } from '../components/ui/StatusCard';

/** Shown instead of a blank page when the Supabase settings weren't provided at build time. */
export function ConfigMissing() {
  return (
    <div className="mx-auto flex min-h-screen max-w-lg items-center px-md">
      <StatusCard
        className="w-full"
        icon="settings_alert"
        title="realfeed. isn’t connected yet."
        text="The Supabase URL and key are missing. Locally, add them to a .env file. On GitHub, add the VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY repository secrets, then run the deploy workflow again."
      />
    </div>
  );
}
