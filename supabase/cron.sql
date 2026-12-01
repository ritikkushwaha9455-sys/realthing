-- =============================================================================
-- Schedules the weekly digest (every Sunday 09:00 UTC).
-- Run AFTER deploying the weekly-digest Edge Function. See README → "Weekly digest".
--
-- Before running this file, store two secrets in Vault by running these two
-- lines separately in the SQL Editor with YOUR values (don't save them in git):
--
--   select vault.create_secret('https://YOUR-PROJECT-REF.supabase.co', 'project_url');
--   select vault.create_secret('THE-SAME-CRON_SECRET-YOU-SET-FOR-THE-FUNCTION', 'digest_cron_secret');
-- =============================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'realfeed-weekly-digest',
  '0 9 * * 0',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
           || '/functions/v1/weekly-digest',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'digest_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);
