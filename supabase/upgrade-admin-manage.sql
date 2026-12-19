-- =====================================================================
-- realfeed. · Admin: manage one person from the dashboard
-- Everything about one account on one page (/admin/users/<id>):
-- account details, all their posts, reels, stories and comments with
-- exact dates, and admin edits (profile, captions, comments, login block).
--
-- Supabase → SQL Editor → New query → paste this whole file → Run.
-- Safe to run more than once.
-- Chats stay private: only message COUNTS are shown, never the text.
-- =====================================================================

-- 1) One account in full ----------------------------------------------------------
create or replace function public.admin_user_detail(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if not public.is_admin() then
    raise exception 'Only admins can open the dashboard.' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'id', p.id,
    'handle', p.handle,
    'display_name', p.display_name,
    'bio', p.bio,
    'location', p.location,
    'avatar_url', p.avatar_url,
    'is_private', p.is_private,
    'deactivated_at', p.deactivated_at,
    'is_verified', coalesce(p.is_verified, false),
    'verified_category', p.verified_category,
    'verified_at', p.verified_at,
    'profile_created_at', p.created_at,
    'email', u.email,
    'phone', u.phone,
    'providers', coalesce(u.raw_app_meta_data -> 'providers', '[]'::jsonb),
    'created_at', u.created_at,
    'last_sign_in_at', u.last_sign_in_at,
    'email_confirmed_at', u.email_confirmed_at,
    'banned_until', u.banned_until,
    'is_admin', exists (select 1 from public.admins a where a.user_id = p.id),
    'counts', jsonb_build_object(
      'photos',    (select count(*) from public.posts x where x.author_id = p.id and x.type = 'photo'),
      'reels',     (select count(*) from public.posts x where x.author_id = p.id and x.type = 'reel'),
      'thoughts',  (select count(*) from public.posts x where x.author_id = p.id and x.type = 'thought'),
      'songs',     (select count(*) from public.posts x where x.author_id = p.id and x.type = 'song'),
      'polls',     (select count(*) from public.posts x where x.author_id = p.id and x.type = 'poll'),
      'stories',   (select count(*) from public.stories s where s.author_id = p.id),
      'comments',  (select count(*) from public.comments c where c.author_id = p.id),
      'likes_given', (select count(*) from public.post_likes l where l.user_id = p.id),
      'likes_received', (select coalesce(sum(x.like_count), 0) from public.posts x where x.author_id = p.id),
      'followers', (select count(*) from public.follows f where f.following_id = p.id and f.status = 'accepted'),
      'following', (select count(*) from public.follows f where f.follower_id = p.id and f.status = 'accepted'),
      'requests',  (select count(*) from public.follows f where f.following_id = p.id and f.status = 'pending'),
      'messages_sent', (select count(*) from public.messages m where m.sender_id = p.id and m.deleted_at is null)
    )
  )
  into result
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.id = p_user;

  if result is null then
    raise exception 'This account doesn’t exist any more.' using errcode = 'P0002';
  end if;
  return result;
end;
$$;
revoke execute on function public.admin_user_detail(uuid) from public, anon;
grant execute on function public.admin_user_detail(uuid) to authenticated;

-- 2) Their posts and reels, newest first (also from private accounts) ---------------
-- p_kind: 'all' | 'reel' | 'photo' | 'thought' | 'song' | 'poll'
drop function if exists public.admin_user_posts(uuid, text, integer, integer);
create or replace function public.admin_user_posts(p_user uuid, p_kind text default 'all', p_limit integer default 30, p_offset integer default 0)
returns table (
  id uuid, type text, body text, media_path text, audio_path text, poster_path text, song_title text,
  like_count integer, comment_count integer, created_at timestamptz, total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'Only admins can open the dashboard.' using errcode = '42501';
  end if;
  return query
  select x.id, x.type, x.body, x.media_path, x.audio_path, x.poster_path, x.song_title,
         x.like_count, x.comment_count, x.created_at, count(*) over ()
    from public.posts x
   where x.author_id = p_user
     and (coalesce(p_kind, 'all') = 'all' or x.type = p_kind)
   order by x.created_at desc
   limit least(greatest(coalesce(p_limit, 30), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;
revoke execute on function public.admin_user_posts(uuid, text, integer, integer) from public, anon;
grant execute on function public.admin_user_posts(uuid, text, integer, integer) to authenticated;

-- 3) Their comments, with the post each one is on ------------------------------------
drop function if exists public.admin_user_comments(uuid, integer, integer);
create or replace function public.admin_user_comments(p_user uuid, p_limit integer default 30, p_offset integer default 0)
returns table (
  id uuid, body text, created_at timestamptz, post_id uuid, post_type text, post_body text,
  post_author_handle text, total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'Only admins can open the dashboard.' using errcode = '42501';
  end if;
  return query
  select c.id, c.body, c.created_at, c.post_id, x.type, left(x.body, 120), a.handle, count(*) over ()
    from public.comments c
    join public.posts x on x.id = c.post_id
    join public.profiles a on a.id = x.author_id
   where c.author_id = p_user
   order by c.created_at desc
   limit least(greatest(coalesce(p_limit, 30), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;
revoke execute on function public.admin_user_comments(uuid, integer, integer) from public, anon;
grant execute on function public.admin_user_comments(uuid, integer, integer) to authenticated;

-- 4) Their stories (live and expired rows that are still kept) ----------------------
drop function if exists public.admin_user_stories(uuid, integer, integer);
create or replace function public.admin_user_stories(p_user uuid, p_limit integer default 30, p_offset integer default 0)
returns table (id uuid, kind text, media_path text, background text, created_at timestamptz, expires_at timestamptz, total_count bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'Only admins can open the dashboard.' using errcode = '42501';
  end if;
  return query
  select s.id, s.kind, s.media_path, s.background, s.created_at, s.expires_at, count(*) over ()
    from public.stories s
   where s.author_id = p_user
   order by s.created_at desc
   limit least(greatest(coalesce(p_limit, 30), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;
revoke execute on function public.admin_user_stories(uuid, integer, integer) from public, anon;
grant execute on function public.admin_user_stories(uuid, integer, integer) to authenticated;

-- 5) Edit someone's profile ---------------------------------------------------------
-- The table's own rules still apply (username 3–20 of a–z 0–9 _, name 1–50, bio 160, location 60).
drop function if exists public.admin_update_profile(uuid, text, text, text, text, boolean, boolean);
create or replace function public.admin_update_profile(
  p_user uuid,
  p_display_name text,
  p_handle text,
  p_bio text,
  p_location text,
  p_is_private boolean,
  p_remove_avatar boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_handle text := lower(btrim(coalesce(p_handle, '')));
begin
  if not public.is_admin() then
    raise exception 'Only admins can do this.' using errcode = '42501';
  end if;
  if next_handle !~ '^[a-z0-9_]{3,20}$' then
    raise exception 'Usernames are 3–20 characters: a–z, 0–9 and _.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_display_name, ''))) not between 1 and 50 then
    raise exception 'The name must be 1–50 characters.' using errcode = '22023';
  end if;
  if char_length(coalesce(p_bio, '')) > 160 then
    raise exception 'The bio can be at most 160 characters.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_location, ''))) > 60 then
    raise exception 'The location can be at most 60 characters.' using errcode = '22023';
  end if;
  if exists (select 1 from public.profiles where handle = next_handle and id <> p_user) then
    raise exception 'That username is already taken.' using errcode = '23505';
  end if;
  update public.profiles
     set display_name = btrim(coalesce(p_display_name, '')),
         handle       = next_handle,
         bio          = coalesce(p_bio, ''),
         location     = btrim(coalesce(p_location, '')),
         is_private   = coalesce(p_is_private, is_private),
         avatar_url   = case when coalesce(p_remove_avatar, false) then null else avatar_url end
   where id = p_user;
  if not found then
    raise exception 'This account doesn’t exist any more.' using errcode = 'P0002';
  end if;
end;
$$;
revoke execute on function public.admin_update_profile(uuid, text, text, text, text, boolean, boolean) from public, anon;
grant execute on function public.admin_update_profile(uuid, text, text, text, text, boolean, boolean) to authenticated;

-- 6) Edit a caption or a comment ------------------------------------------------------
create or replace function public.admin_update_post(p_post uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  post_type text;
begin
  if not public.is_admin() then
    raise exception 'Only admins can do this.' using errcode = '42501';
  end if;
  select type into post_type from public.posts where id = p_post;
  if post_type is null then
    raise exception 'This post doesn’t exist any more.' using errcode = 'P0002';
  end if;
  if char_length(coalesce(p_body, '')) > 500 then
    raise exception 'The text can be at most 500 characters.' using errcode = '22023';
  end if;
  if post_type in ('thought', 'poll') and char_length(btrim(coalesce(p_body, ''))) = 0 then
    raise exception 'Thoughts and polls need some text.' using errcode = '22023';
  end if;
  update public.posts set body = coalesce(p_body, '') where id = p_post;
  if not found then
    raise exception 'This post doesn’t exist any more.' using errcode = 'P0002';
  end if;
end;
$$;
revoke execute on function public.admin_update_post(uuid, text) from public, anon;
grant execute on function public.admin_update_post(uuid, text) to authenticated;

create or replace function public.admin_update_comment(p_comment uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can do this.' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_body, ''))) not between 1 and 500 then
    raise exception 'A comment must be 1–500 characters.' using errcode = '22023';
  end if;
  update public.comments set body = btrim(coalesce(p_body, '')) where id = p_comment;
  if not found then
    raise exception 'This comment doesn’t exist any more.' using errcode = 'P0002';
  end if;
end;
$$;
revoke execute on function public.admin_update_comment(uuid, text) from public, anon;
grant execute on function public.admin_update_comment(uuid, text) to authenticated;

-- 7) Block or unblock someone's login -------------------------------------------------
-- Blocked: they can't log in, and their devices are signed out within about an hour.
-- Their profile and posts stay until you delete them.
create or replace function public.admin_set_login_blocked(p_user uuid, p_blocked boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can do this.' using errcode = '42501';
  end if;
  if p_user = (select auth.uid()) then
    raise exception 'You can’t block your own account.';
  end if;
  if coalesce(p_blocked, false) and exists (select 1 from public.admins where user_id = p_user) then
    raise exception 'This account is an admin. Remove it from the admins table first.';
  end if;
  update auth.users
     set banned_until = case when coalesce(p_blocked, false) then now() + interval '100 years' else null end
   where id = p_user;
  if not found then
    raise exception 'This account doesn’t exist any more.' using errcode = 'P0002';
  end if;
  if coalesce(p_blocked, false) then
    -- End their sessions, so no device can refresh its login.
    begin
      delete from auth.sessions where user_id = p_user;
    exception when others then
      null;
    end;
  end if;
end;
$$;
revoke execute on function public.admin_set_login_blocked(uuid, boolean) from public, anon;
grant execute on function public.admin_set_login_blocked(uuid, boolean) to authenticated;

-- Done. You should see "Success. No rows returned".
