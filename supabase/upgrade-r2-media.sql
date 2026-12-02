-- =============================================================================
-- Realfeed · Cloudflare R2 media (run once in Supabase → SQL Editor → New query → Run)
--
-- What this adds (nothing existing is changed or removed):
--   * media_access()      – who may read / upload / delete a media file. Same rules as the
--                           Supabase Storage policies: private accounts, story audience, chat members.
--                           The Cloudflare Worker asks this before every upload, link and delete.
--   * media_objects       – one row per file stored in R2 (size, type, owner) for the admin
--                           dashboard and clean-up. Rows are written only through the functions below.
--   * media_register() / media_unregister()
--   * admin_r2_usage()    – R2 totals for the admin Data usage page.
--   * admin_r2_story_cleanup_list() – expired story files in R2 that can be removed.
--
-- Safe to run more than once. To undo: supabase/rollback-r2-media.sql
-- =============================================================================

do $$
declare
  missing text[] := '{}';
begin
  if to_regprocedure('public.is_admin()') is null then missing := array_append(missing, 'is_admin()'); end if;
  if to_regprocedure('public.can_view_author(uuid)') is null then missing := array_append(missing, 'can_view_author(uuid)'); end if;
  if to_regprocedure('public.can_see_story_file(text)') is null then missing := array_append(missing, 'can_see_story_file(text) — run upgrade-stories.sql'); end if;
  if to_regprocedure('public.can_see_chat_photo(text)') is null then missing := array_append(missing, 'can_see_chat_photo(text) — run upgrade-messages.sql'); end if;
  if to_regprocedure('public.is_chat_folder_member(text)') is null then missing := array_append(missing, 'is_chat_folder_member(text) — run upgrade-messages.sql'); end if;
  if array_length(missing, 1) > 0 then
    raise exception 'Run the earlier upgrade files first. Missing: %', array_to_string(missing, ', ');
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Who may do what with a file. Returns the paths (from p_paths) that are allowed.
-- p_action: 'read' | 'upload' | 'delete'. p_bucket: 'post-media' | 'avatars' | 'stories' | 'chat-media'.
-- -----------------------------------------------------------------------------
create or replace function public.media_access(p_action text, p_bucket text, p_paths text[])
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select (select auth.uid()) as uid),
  input as (
    select distinct p from unnest(coalesce(p_paths, '{}'::text[])) as p
     where p is not null
       and char_length(p) between 3 and 300
       and p ~ '^[A-Za-z0-9._/-]+$'
       and p !~ '(^/|/$|//|\.\.)'
     limit 200
  )
  select coalesce(array_agg(input.p order by input.p), '{}'::text[])
    from input, me
   where case p_bucket
     when 'post-media' then case p_action
       when 'read' then split_part(input.p, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                        and public.can_view_author(split_part(input.p, '/', 1)::uuid)
       when 'upload' then me.uid is not null and split_part(input.p, '/', 1) = me.uid::text
       when 'delete' then me.uid is not null and (split_part(input.p, '/', 1) = me.uid::text or public.is_admin())
       else false end
     when 'avatars' then case p_action
       when 'read' then true
       when 'upload' then me.uid is not null and split_part(input.p, '/', 1) = me.uid::text
       when 'delete' then me.uid is not null and split_part(input.p, '/', 1) = me.uid::text
       else false end
     when 'stories' then case p_action
       when 'read' then me.uid is not null and (public.can_see_story_file(input.p) or public.is_admin())
       when 'upload' then me.uid is not null and split_part(input.p, '/', 1) = me.uid::text
       when 'delete' then me.uid is not null and (split_part(input.p, '/', 1) = me.uid::text or public.is_admin())
       else false end
     when 'chat-media' then case p_action
       when 'read' then me.uid is not null and public.can_see_chat_photo(input.p)
       when 'upload' then me.uid is not null and split_part(input.p, '/', 2) = me.uid::text and public.is_chat_folder_member(input.p)
       when 'delete' then me.uid is not null and split_part(input.p, '/', 2) = me.uid::text
       else false end
     else false
   end;
$$;
revoke all on function public.media_access(text, text, text[]) from public;
grant execute on function public.media_access(text, text, text[]) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Files stored in R2 (metadata only; the files themselves live in Cloudflare).
-- -----------------------------------------------------------------------------
create table if not exists public.media_objects (
  bucket       text not null check (bucket in ('post-media', 'avatars', 'stories', 'chat-media')),
  path         text not null check (char_length(path) between 3 and 300),
  owner_id     uuid references auth.users (id) on delete set null,
  bytes        bigint not null check (bytes >= 0),
  content_type text not null check (char_length(content_type) <= 100),
  created_at   timestamptz not null default now(),
  primary key (bucket, path)
);
create index if not exists media_objects_owner_idx on public.media_objects (owner_id);
create index if not exists media_objects_created_idx on public.media_objects (created_at);
alter table public.media_objects enable row level security;
-- No direct table access: only the functions below (and admins through admin_r2_usage).
revoke all on public.media_objects from anon, authenticated;

create or replace function public.media_register(p_bucket text, p_path text, p_bytes bigint, p_content_type text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_path is null or not (p_path = any (public.media_access('upload', p_bucket, array[p_path]))) then
    raise exception 'Not allowed to add this file.' using errcode = '42501';
  end if;
  insert into public.media_objects (bucket, path, owner_id, bytes, content_type)
  values (p_bucket, p_path, (select auth.uid()), greatest(coalesce(p_bytes, 0), 0), left(coalesce(p_content_type, ''), 100))
  on conflict (bucket, path) do nothing;
  return true;
end;
$$;
revoke all on function public.media_register(text, text, bigint, text) from public, anon;
grant execute on function public.media_register(text, text, bigint, text) to authenticated;

create or replace function public.media_unregister(p_bucket text, p_paths text[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed integer;
begin
  delete from public.media_objects
   where bucket = p_bucket
     and path = any (public.media_access('delete', p_bucket, p_paths));
  get diagnostics removed = row_count;
  return removed;
end;
$$;
revoke all on function public.media_unregister(text, text[]) from public, anon;
grant execute on function public.media_unregister(text, text[]) to authenticated;

-- -----------------------------------------------------------------------------
-- Admin: R2 totals (only what Realfeed recorded; Cloudflare's dashboard has the billing numbers).
-- -----------------------------------------------------------------------------
create or replace function public.admin_r2_usage()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can open the dashboard.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'total_bytes', (select coalesce(sum(bytes), 0) from public.media_objects),
    'total_files', (select count(*) from public.media_objects),
    'uploads_this_month', (select count(*) from public.media_objects where created_at >= date_trunc('month', now())),
    'bytes_this_month', (select coalesce(sum(bytes), 0) from public.media_objects where created_at >= date_trunc('month', now())),
    'buckets', coalesce((
      select jsonb_agg(jsonb_build_object('bucket', bucket, 'bytes', bytes, 'files', files) order by bytes desc)
        from (select bucket, sum(bytes) as bytes, count(*) as files from public.media_objects group by bucket) b
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.admin_r2_usage() from public, anon;
grant execute on function public.admin_r2_usage() to authenticated;

-- Story files in R2 whose story has expired or was deleted (admins remove them through the Worker).
create or replace function public.admin_r2_story_cleanup_list(p_limit integer default 100)
returns table (path text, bytes bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can open the dashboard.' using errcode = '42501';
  end if;
  return query
    select m.path, m.bytes
      from public.media_objects m
     where m.bucket = 'stories'
       and m.created_at < now() - interval '10 minutes'
       and not exists (select 1 from public.stories s where s.media_path = m.path and s.expires_at > now())
     order by m.created_at
     limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;
revoke all on function public.admin_r2_story_cleanup_list(integer) from public, anon;
grant execute on function public.admin_r2_story_cleanup_list(integer) to authenticated;

notify pgrst, 'reload schema';

select 'R2 media setup done' as status,
       to_regprocedure('public.media_access(text,text,text[])') is not null as media_access,
       to_regclass('public.media_objects') is not null as media_objects;
