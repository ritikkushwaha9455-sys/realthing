-- =============================================================================
-- "New look" update. Run once in Supabase → SQL Editor (safe to run again).
-- 1. Photos, reels and songs can be posted without a caption.
-- 2. The feed shows the newest posts first by default.
-- =============================================================================
alter table public.posts alter column body set default '';
alter table public.posts drop constraint if exists posts_body_check;
alter table public.posts drop constraint if exists posts_body_length;
alter table public.posts add constraint posts_body_length check (
  char_length(body) <= 500 and (type in ('photo', 'reel', 'song') or char_length(btrim(body)) >= 1)
);

alter table public.user_settings alter column chronological_feed set default true;
update public.user_settings set chronological_feed = true where chronological_feed = false;

select 'New look is ready' as status;
