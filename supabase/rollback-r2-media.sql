-- =============================================================================
-- Realfeed · undo upgrade-r2-media.sql (Supabase → SQL Editor → Run)
--
-- Only removes what upgrade-r2-media.sql added. Posts, stories, messages and every
-- Supabase Storage file stay exactly as they are.
-- Before running this, switch uploads back to Supabase (see README → Cloudflare R2 → Rollback).
-- Note: media_objects only holds the list of files stored in R2 (sizes for the dashboard);
-- the files themselves stay in your Cloudflare bucket.
-- =============================================================================
drop function if exists public.admin_r2_story_cleanup_list(integer);
drop function if exists public.admin_r2_usage();
drop function if exists public.media_unregister(text, text[]);
drop function if exists public.media_register(text, text, bigint, text);
drop function if exists public.media_access(text, text, text[]);
drop table if exists public.media_objects;
notify pgrst, 'reload schema';
select 'R2 media functions removed' as status;
