-- =====================================================================
-- realfeed. · Admin: manage one person from the dashboard + permanent history
-- Everything about one account on one page (/admin/users/<id>):
-- account details, all their posts, reels, stories and comments with
-- exact dates, and admin edits (profile, captions, comments, login block).
-- History (/admin/history): every deleted account, post, reel, comment and
-- live story is recorded for good (what it was, whose, who removed it, when),
-- as are admin edits and login blocks. Nobody can delete history from the app.
--
-- Supabase → SQL Editor → New query → paste this whole file → Run.
-- Safe to run more than once.
-- Chats stay private: only message COUNTS are shown, never the text.
-- =====================================================================

-- 0) Permanent history -------------------------------------------------------------
create table if not exists public.admin_history (
  id              bigint generated always as identity primary key,
  action          text not null check (action in ('deleted', 'edited', 'blocked', 'unblocked')),
  item_type       text not null check (item_type in ('account', 'post', 'comment', 'story')),
  item_id         uuid,
  owner_id        uuid,            -- no foreign key: the record stays after the account is gone
  owner_handle    text,
  owner_name      text,
  owner_email     text,
  summary         text not null default '',
  before_data     jsonb,
  after_data      jsonb,
  done_by         uuid,
  done_by_handle  text,
  -- admin | owner (the person themself) | other (e.g. a post owner removing a comment)
  -- | system (Supabase dashboard or automatic) | with_account | with_post
  done_by_kind    text not null,
  item_created_at timestamptz,
  created_at      timestamptz not null default now()
);
create index if not exists admin_history_created_idx on public.admin_history (created_at desc);
create index if not exists admin_history_owner_idx on public.admin_history (owner_id, created_at desc);
alter table public.admin_history enable row level security;  -- no policies: only the functions below use it
revoke all on public.admin_history from anon, authenticated;

-- Who is doing this right now, seen from the owner of the item.
create or replace function public.history_kind(p_owner uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select auth.uid()) is null then 'system'
    when (select auth.uid()) = p_owner then 'owner'
    when exists (select 1 from public.admins where user_id = (select auth.uid())) then 'admin'
    else 'other'
  end;
$$;
revoke execute on function public.history_kind(uuid) from public, anon, authenticated;

create or replace function public.history_actor_handle()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select handle from public.profiles where id = (select auth.uid());
$$;
revoke execute on function public.history_actor_handle() from public, anon, authenticated;

-- Accounts: recorded just before the login is deleted, while the profile still exists.
create or replace function public.history_account_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.profiles%rowtype;
begin
  select * into p from public.profiles where id = old.id;
  insert into public.admin_history (action, item_type, item_id, owner_id, owner_handle, owner_name, owner_email, summary,
                                    before_data, done_by, done_by_handle, done_by_kind, item_created_at)
  values ('deleted', 'account', old.id, old.id, p.handle, p.display_name, old.email,
          coalesce('@' || p.handle, old.email::text, 'Account'),
          jsonb_build_object(
            'email', old.email, 'phone', old.phone,
            'providers', coalesce(old.raw_app_meta_data -> 'providers', '[]'::jsonb),
            'joined', old.created_at, 'last_login', old.last_sign_in_at, 'email_confirmed', old.email_confirmed_at,
            'name', p.display_name, 'username', p.handle, 'bio', p.bio, 'location', p.location,
            'avatar_url', p.avatar_url, 'private', p.is_private, 'verified', coalesce(p.is_verified, false),
            'posts', (select count(*) from public.posts x where x.author_id = old.id and x.type <> 'reel'),
            'reels', (select count(*) from public.posts x where x.author_id = old.id and x.type = 'reel'),
            'comments', (select count(*) from public.comments c where c.author_id = old.id),
            'stories', (select count(*) from public.stories s where s.author_id = old.id),
            'followers', (select count(*) from public.follows f where f.following_id = old.id and f.status = 'accepted'),
            'following', (select count(*) from public.follows f where f.follower_id = old.id and f.status = 'accepted'),
            'messages_sent', (select count(*) from public.messages m where m.sender_id = old.id)
          ),
          (select auth.uid()), public.history_actor_handle(), public.history_kind(old.id), old.created_at);
  return old;
end;
$$;
drop trigger if exists history_account_deleted on auth.users;
create trigger history_account_deleted before delete on auth.users
  for each row execute function public.history_account_deleted();

-- Posts and reels (also the ones removed together with an account).
create or replace function public.history_post_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner public.profiles%rowtype;
begin
  select * into owner from public.profiles where id = old.author_id;
  insert into public.admin_history (action, item_type, item_id, owner_id, owner_handle, owner_name, summary,
                                    before_data, done_by, done_by_handle, done_by_kind, item_created_at)
  values ('deleted', 'post', old.id, old.author_id, owner.handle, owner.display_name,
          left(coalesce(nullif(btrim(old.body), ''), old.song_title, ''), 200),
          jsonb_build_object(
            'type', old.type, 'text', old.body, 'song_title', old.song_title, 'song_artist', old.song_artist,
            'likes', old.like_count, 'comments', old.comment_count,
            'media_path', old.media_path, 'audio_path', old.audio_path, 'poster_path', old.poster_path,
            'poll_options', (select jsonb_agg(jsonb_build_object('option', o.label, 'votes', o.vote_count) order by o.position)
                               from public.poll_options o where o.post_id = old.id),
            'posted', old.created_at
          ),
          (select auth.uid()), public.history_actor_handle(),
          case when owner.id is null then 'with_account' else public.history_kind(old.author_id) end,
          old.created_at);
  return old;
end;
$$;
drop trigger if exists history_post_deleted on public.posts;
create trigger history_post_deleted before delete on public.posts
  for each row execute function public.history_post_deleted();

-- Comments and replies.
create or replace function public.history_comment_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner public.profiles%rowtype;
  post_row public.posts%rowtype;
  post_owner text;
begin
  select * into owner from public.profiles where id = old.author_id;
  select * into post_row from public.posts where id = old.post_id;
  select handle into post_owner from public.profiles where id = post_row.author_id;
  insert into public.admin_history (action, item_type, item_id, owner_id, owner_handle, owner_name, summary,
                                    before_data, done_by, done_by_handle, done_by_kind, item_created_at)
  values ('deleted', 'comment', old.id, old.author_id, owner.handle, owner.display_name, left(old.body, 200),
          jsonb_build_object(
            'text', old.body, 'post_id', old.post_id, 'post_type', post_row.type,
            'post_owner', post_owner, 'post_text', left(post_row.body, 200), 'commented', old.created_at
          ),
          (select auth.uid()), public.history_actor_handle(),
          case when owner.id is null then 'with_account'
               when post_row.id is null then 'with_post'
               else public.history_kind(old.author_id) end,
          old.created_at);
  return old;
end;
$$;
drop trigger if exists history_comment_deleted on public.comments;
create trigger history_comment_deleted before delete on public.comments
  for each row execute function public.history_comment_deleted();

-- Stories removed while still live (stories that simply expired after 24 hours are not recorded).
create or replace function public.history_story_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner public.profiles%rowtype;
begin
  if old.expires_at <= now() then
    return old;
  end if;
  select * into owner from public.profiles where id = old.author_id;
  insert into public.admin_history (action, item_type, item_id, owner_id, owner_handle, owner_name, summary,
                                    before_data, done_by, done_by_handle, done_by_kind, item_created_at)
  values ('deleted', 'story', old.id, old.author_id, owner.handle, owner.display_name,
          initcap(old.kind) || ' story',
          jsonb_build_object('kind', old.kind, 'media_path', old.media_path, 'posted', old.created_at, 'would_end', old.expires_at),
          (select auth.uid()), public.history_actor_handle(),
          case when owner.id is null then 'with_account' else public.history_kind(old.author_id) end,
          old.created_at);
  return old;
end;
$$;
drop trigger if exists history_story_deleted on public.stories;
create trigger history_story_deleted before delete on public.stories
  for each row execute function public.history_story_deleted();

-- Read the history (admins only), newest first.
-- p_action: all | deleted | edited | blocked (blocked + unblocked)
-- p_type:   all | account | post | reel | comment | story
drop function if exists public.admin_history_list(text, text, text, uuid, integer, integer);
create or replace function public.admin_history_list(
  p_search text default null,
  p_action text default 'all',
  p_type   text default 'all',
  p_owner  uuid default null,
  p_limit  integer default 30,
  p_offset integer default 0
)
returns table (
  id bigint, action text, item_type text, item_id uuid, owner_id uuid, owner_handle text, owner_name text, owner_email text,
  summary text, before_data jsonb, after_data jsonb, done_by uuid, done_by_handle text, done_by_kind text,
  item_created_at timestamptz, created_at timestamptz, owner_exists boolean, total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  term text := nullif(btrim(ltrim(btrim(coalesce(p_search, '')), '@')), '');
  pattern text;
begin
  if not public.is_admin() then
    raise exception 'Only admins can open the dashboard.' using errcode = '42501';
  end if;
  pattern := '%' || replace(replace(replace(coalesce(term, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query
  with rows as (
    select h.*,
           acct.owner_handle as acct_handle, acct.owner_name as acct_name, acct.owner_email as acct_email
      from public.admin_history h
      left join lateral (
        select a.owner_handle, a.owner_name, a.owner_email
          from public.admin_history a
         where a.item_type = 'account' and a.action = 'deleted' and a.owner_id = h.owner_id
         order by a.id desc
         limit 1
      ) acct on h.owner_handle is null or h.owner_email is null
  )
  select r.id, r.action, r.item_type, r.item_id, r.owner_id,
         coalesce(r.owner_handle, r.acct_handle, (select p.handle from public.profiles p where p.id = r.owner_id)),
         coalesce(r.owner_name, r.acct_name, (select p.display_name from public.profiles p where p.id = r.owner_id)),
         coalesce(r.owner_email, r.acct_email, (select u.email::text from auth.users u where u.id = r.owner_id)),
         r.summary, r.before_data, r.after_data, r.done_by, r.done_by_handle, r.done_by_kind,
         r.item_created_at, r.created_at,
         exists (select 1 from public.profiles p where p.id = r.owner_id),
         count(*) over ()
    from rows r
   where (p_owner is null or r.owner_id = p_owner)
     and (coalesce(p_action, 'all') = 'all'
          or (p_action = 'blocked' and r.action in ('blocked', 'unblocked'))
          or r.action = p_action)
     and (coalesce(p_type, 'all') = 'all'
          or (p_type = 'reel' and r.item_type = 'post' and r.before_data ->> 'type' = 'reel')
          or (p_type = 'post' and r.item_type = 'post' and coalesce(r.before_data ->> 'type', '') <> 'reel')
          or (p_type not in ('reel', 'post') and r.item_type = p_type))
     and (term is null
          or coalesce(r.owner_handle, r.acct_handle, '') ilike pattern
          or coalesce(r.owner_name, r.acct_name, '') ilike pattern
          or coalesce(r.owner_email, r.acct_email, '') ilike pattern
          or r.summary ilike pattern
          or coalesce(r.done_by_handle, '') ilike pattern)
   order by r.created_at desc, r.id desc
   limit least(greatest(coalesce(p_limit, 30), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;
revoke execute on function public.admin_history_list(text, text, text, uuid, integer, integer) from public, anon;
grant execute on function public.admin_history_list(text, text, text, uuid, integer, integer) to authenticated;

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
  old_row public.profiles%rowtype;
  new_row public.profiles%rowtype;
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
  select * into old_row from public.profiles where id = p_user;
  update public.profiles
     set display_name = btrim(coalesce(p_display_name, '')),
         handle       = next_handle,
         bio          = coalesce(p_bio, ''),
         location     = btrim(coalesce(p_location, '')),
         is_private   = coalesce(p_is_private, is_private),
         avatar_url   = case when coalesce(p_remove_avatar, false) then null else avatar_url end
   where id = p_user
  returning * into new_row;
  if new_row.id is null then
    raise exception 'This account doesn’t exist any more.' using errcode = 'P0002';
  end if;
  if (old_row.display_name, old_row.handle, old_row.bio, old_row.location, old_row.is_private, old_row.avatar_url)
     is distinct from (new_row.display_name, new_row.handle, new_row.bio, new_row.location, new_row.is_private, new_row.avatar_url) then
    insert into public.admin_history (action, item_type, item_id, owner_id, owner_handle, owner_name, summary,
                                      before_data, after_data, done_by, done_by_handle, done_by_kind, item_created_at)
    values ('edited', 'account', p_user, p_user, new_row.handle, new_row.display_name, 'Profile edited',
            jsonb_build_object('name', old_row.display_name, 'username', old_row.handle, 'bio', old_row.bio,
                               'location', old_row.location, 'private', old_row.is_private, 'avatar_url', old_row.avatar_url),
            jsonb_build_object('name', new_row.display_name, 'username', new_row.handle, 'bio', new_row.bio,
                               'location', new_row.location, 'private', new_row.is_private, 'avatar_url', new_row.avatar_url),
            (select auth.uid()), public.history_actor_handle(), 'admin', old_row.created_at);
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
  old_row public.posts%rowtype;
  post_type text;
  owner public.profiles%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Only admins can do this.' using errcode = '42501';
  end if;
  select * into old_row from public.posts where id = p_post;
  post_type := old_row.type;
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
  if old_row.body is distinct from coalesce(p_body, '') then
    select * into owner from public.profiles where id = old_row.author_id;
    insert into public.admin_history (action, item_type, item_id, owner_id, owner_handle, owner_name, summary,
                                      before_data, after_data, done_by, done_by_handle, done_by_kind, item_created_at)
    values ('edited', 'post', p_post, old_row.author_id, owner.handle, owner.display_name, left(coalesce(p_body, ''), 200),
            jsonb_build_object('type', old_row.type, 'text', old_row.body),
            jsonb_build_object('type', old_row.type, 'text', coalesce(p_body, '')),
            (select auth.uid()), public.history_actor_handle(), 'admin', old_row.created_at);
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
declare
  old_row public.comments%rowtype;
  owner public.profiles%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Only admins can do this.' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_body, ''))) not between 1 and 500 then
    raise exception 'A comment must be 1–500 characters.' using errcode = '22023';
  end if;
  select * into old_row from public.comments where id = p_comment;
  if old_row.id is null then
    raise exception 'This comment doesn’t exist any more.' using errcode = 'P0002';
  end if;
  if old_row.body is distinct from btrim(coalesce(p_body, '')) then
    update public.comments set body = btrim(coalesce(p_body, '')), edited_at = now() where id = p_comment;
    select * into owner from public.profiles where id = old_row.author_id;
    insert into public.admin_history (action, item_type, item_id, owner_id, owner_handle, owner_name, summary,
                                      before_data, after_data, done_by, done_by_handle, done_by_kind, item_created_at)
    values ('edited', 'comment', p_comment, old_row.author_id, owner.handle, owner.display_name, left(btrim(coalesce(p_body, '')), 200),
            jsonb_build_object('text', old_row.body, 'post_id', old_row.post_id),
            jsonb_build_object('text', btrim(coalesce(p_body, '')), 'post_id', old_row.post_id),
            (select auth.uid()), public.history_actor_handle(), 'admin', old_row.created_at);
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
declare
  was_blocked boolean;
  account auth.users%rowtype;
  owner public.profiles%rowtype;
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
  select * into account from auth.users where id = p_user;
  if account.id is null then
    raise exception 'This account doesn’t exist any more.' using errcode = 'P0002';
  end if;
  was_blocked := account.banned_until is not null and account.banned_until > now();
  update auth.users
     set banned_until = case when coalesce(p_blocked, false) then now() + interval '100 years' else null end
   where id = p_user;
  if was_blocked is distinct from coalesce(p_blocked, false) then
    select * into owner from public.profiles where id = p_user;
    insert into public.admin_history (action, item_type, item_id, owner_id, owner_handle, owner_name, owner_email, summary,
                                      done_by, done_by_handle, done_by_kind, item_created_at)
    values (case when coalesce(p_blocked, false) then 'blocked' else 'unblocked' end, 'account', p_user, p_user,
            owner.handle, owner.display_name, account.email,
            case when coalesce(p_blocked, false) then 'Login blocked' else 'Login unblocked' end,
            (select auth.uid()), public.history_actor_handle(), 'admin', account.created_at);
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

-- 8) The history of one person (for their page) uses admin_history_list(p_owner => id).

-- Done. You should see "Success. No rows returned".
