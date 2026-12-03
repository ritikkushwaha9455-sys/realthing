-- =============================================================================
-- realfeed. database
-- Run once on a NEW Supabase project: SQL Editor → New query → paste → Run.
-- (Or let `npm run setup:supabase` do it for you.)
-- Already ran an earlier version without reports/moderation? Run upgrade-moderation.sql instead.
--
-- Make yourself a moderator afterwards (SQL Editor):
--   insert into public.admins (user_id) select id from public.profiles where handle = 'your_handle';
--
-- Every table has Row Level Security. The browser uses the public anon key,
-- so these policies are what keep people's data safe.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------

-- Public profile (visible to everyone, except deactivated accounts).
create table public.profiles (
  id             uuid primary key references auth.users (id) on delete cascade,
  handle         text not null unique check (handle ~ '^[a-z0-9_]{3,20}$'),
  display_name   text not null check (char_length(btrim(display_name)) between 1 and 50),
  bio            text not null default '' check (char_length(bio) <= 160),
  location       text not null default '' check (char_length(location) <= 60),
  avatar_url     text check (avatar_url is null or avatar_url ~ '^https://'),
  is_private     boolean not null default false,
  deactivated_at timestamptz,
  created_at     timestamptz not null default now()
);

-- Private preferences (only the owner can read or change them).
create table public.user_settings (
  user_id              uuid primary key references public.profiles (id) on delete cascade,
  chronological_feed   boolean not null default true,
  hide_like_counts     boolean not null default false,
  notify_likes_replies boolean not null default true,
  weekly_digest        boolean not null default false,
  updated_at           timestamptz not null default now()
);

create table public.posts (
  id            uuid primary key default gen_random_uuid(),
  author_id     uuid not null,
  type          text not null check (type in ('thought', 'photo', 'reel', 'song', 'poll')),
  body          text not null default '',
  media_path    text,           -- photo, reel video, or song cover image
  audio_path    text,           -- song MP3
  song_title    text check (song_title is null or char_length(btrim(song_title)) between 1 and 100),
  song_artist   text check (song_artist is null or char_length(song_artist) <= 100),
  like_count    integer not null default 0 check (like_count >= 0),
  comment_count integer not null default 0 check (comment_count >= 0),
  created_at    timestamptz not null default now(),

  constraint posts_author_id_fkey foreign key (author_id) references public.profiles (id) on delete cascade,
  -- Captions are optional for photos, reels and songs; thoughts and polls need text.
  constraint posts_body_length check (
    char_length(body) <= 500 and (type in ('photo', 'reel', 'song') or char_length(btrim(body)) >= 1)
  ),
  -- Note: every regex test is paired with "is not null", because a CHECK passes when it evaluates to NULL.
  constraint posts_shape check (
       (type in ('thought', 'poll') and media_path is null and audio_path is null and song_title is null)
    or (type = 'photo' and media_path is not null and media_path ~ '\.(jpg|png|webp|gif)$'
                       and audio_path is null and song_title is null)
    or (type = 'reel'  and media_path is not null and media_path ~ '\.(mp4|webm)$'
                       and audio_path is null and song_title is null)
    or (type = 'song'  and audio_path is not null and audio_path ~ '\.mp3$' and song_title is not null
                       and (media_path is null or media_path ~ '\.(jpg|png|webp|gif)$'))
  ),
  -- Files must live in the author's own storage folder.
  constraint posts_files_in_author_folder check (
        (media_path is null or split_part(media_path, '/', 1) = author_id::text)
    and (audio_path is null or split_part(audio_path, '/', 1) = author_id::text)
  )
);

create table public.poll_options (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.posts (id) on delete cascade,
  position   smallint not null check (position between 1 and 4),
  label      text not null check (char_length(btrim(label)) between 1 and 80),
  vote_count integer not null default 0 check (vote_count >= 0),
  unique (post_id, position),
  unique (post_id, id)
);

create table public.poll_votes (
  post_id    uuid not null,
  option_id  uuid not null,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id),
  foreign key (post_id, option_id) references public.poll_options (post_id, id) on delete cascade
);

create table public.post_likes (
  post_id    uuid not null references public.posts (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table public.bookmarks (
  post_id    uuid not null references public.posts (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table public.comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.posts (id) on delete cascade,
  author_id  uuid not null,
  body       text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now(),
  constraint comments_author_id_fkey foreign key (author_id) references public.profiles (id) on delete cascade
);

create table public.follows (
  follower_id  uuid not null,
  following_id uuid not null,
  status       text not null default 'accepted' check (status in ('pending', 'accepted')),
  created_at   timestamptz not null default now(),
  primary key (follower_id, following_id),
  constraint follows_follower_id_fkey foreign key (follower_id) references public.profiles (id) on delete cascade,
  constraint follows_following_id_fkey foreign key (following_id) references public.profiles (id) on delete cascade,
  constraint follows_not_self check (follower_id <> following_id)
);

create table public.notifications (
  id           uuid primary key default gen_random_uuid(),
  recipient_id uuid not null,
  actor_id     uuid not null,
  kind         text not null check (kind in ('like', 'comment', 'follow', 'follow_request', 'follow_accept')),
  post_id      uuid references public.posts (id) on delete cascade,
  excerpt      text,
  read_at      timestamptz,
  created_at   timestamptz not null default now(),
  constraint notifications_recipient_id_fkey foreign key (recipient_id) references public.profiles (id) on delete cascade,
  constraint notifications_actor_id_fkey foreign key (actor_id) references public.profiles (id) on delete cascade
);

-- Moderators. Managed only from the Supabase SQL Editor (no API access at all).
create table public.admins (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Reports people send about posts. Reviewed by admins on /admin.
create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.posts (id) on delete cascade,
  reporter_id uuid not null,
  reason      text not null check (reason in ('spam', 'harassment', 'hate', 'nudity', 'violence', 'copyright', 'privacy', 'other')),
  details     text not null default '' check (char_length(details) <= 500),
  status      text not null default 'open' check (status in ('open', 'dismissed')),
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  constraint reports_reporter_id_fkey foreign key (reporter_id) references public.profiles (id) on delete cascade,
  unique (post_id, reporter_id)
);

create index posts_created_at_idx         on public.posts (created_at desc);
create index posts_author_created_idx     on public.posts (author_id, created_at desc);
create index comments_post_created_idx    on public.comments (post_id, created_at);
create index post_likes_user_idx          on public.post_likes (user_id);
create index bookmarks_user_created_idx   on public.bookmarks (user_id, created_at desc);
create index poll_votes_user_idx          on public.poll_votes (user_id);
create index follows_following_idx        on public.follows (following_id, status);
create index notifications_recipient_idx  on public.notifications (recipient_id, created_at desc);
create index reports_open_idx             on public.reports (status, created_at desc);
-- One like/follow notification per actor and post; comments can repeat.
create unique index notifications_dedupe_idx
  on public.notifications (recipient_id, actor_id, kind, post_id) nulls not distinct
  where kind <> 'comment';

-- -----------------------------------------------------------------------------
-- 2. Helper functions
-- -----------------------------------------------------------------------------

-- Can the current viewer see this author's posts?
-- Yes if it's you, or the account is active and either public or you're an approved follower.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;

create or replace function public.can_view_author(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select target = (select auth.uid())
      or public.is_admin()
      or exists (
           select 1 from public.profiles pr
           where pr.id = target
             and pr.deactivated_at is null
             and (
                  not pr.is_private
               or exists (
                    select 1 from public.follows f
                    where f.following_id = target
                      and f.follower_id = (select auth.uid())
                      and f.status = 'accepted')));
$$;

create or replace function public.handle_available(p_handle text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_handle ~ '^[a-z0-9_]{3,20}$'
     and not exists (select 1 from public.profiles where handle = p_handle);
$$;

-- Creates a notification unless it's your own action or the person turned that kind off.
create or replace function public.create_notification(
  p_recipient uuid, p_actor uuid, p_kind text, p_post uuid default null, p_excerpt text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_recipient is null or p_recipient = p_actor then
    return;
  end if;
  if p_kind in ('like', 'comment') and not coalesce(
       (select s.notify_likes_replies from public.user_settings s where s.user_id = p_recipient), true) then
    return;
  end if;
  insert into public.notifications (recipient_id, actor_id, kind, post_id, excerpt)
  values (p_recipient, p_actor, p_kind, p_post, left(p_excerpt, 120))
  on conflict do nothing;
end;
$$;
revoke execute on function public.create_notification(uuid, uuid, text, uuid, text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Triggers
-- -----------------------------------------------------------------------------

-- New account → profile with a unique handle + default settings.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta      jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  wanted    text  := lower(coalesce(meta ->> 'handle', ''));
  base      text;
  candidate text;
  name      text;
  avatar    text;
begin
  if wanted ~ '^[a-z0-9_]{3,20}$' and not exists (select 1 from public.profiles where handle = wanted) then
    candidate := wanted;
  else
    base := left(regexp_replace(lower(coalesce(
              nullif(wanted, ''),
              nullif(split_part(new.email, '@', 1), ''),
              'member')), '[^a-z0-9_]', '', 'g'), 15);
    if char_length(base) < 3 then
      base := rpad(base, 3, '0');
    end if;
    candidate := base;
    while exists (select 1 from public.profiles where handle = candidate) loop
      candidate := base || '_' || (floor(random() * 9000) + 1000)::int;
    end loop;
  end if;

  name := left(coalesce(
            nullif(btrim(meta ->> 'full_name'), ''),
            nullif(btrim(meta ->> 'name'), ''),
            nullif(split_part(new.email, '@', 1), ''),
            'New member'), 50);
  avatar := coalesce(meta ->> 'avatar_url', meta ->> 'picture');
  if avatar !~ '^https://' then
    avatar := null;
  end if;

  insert into public.profiles (id, handle, display_name, avatar_url)
  values (new.id, candidate, name, avatar);
  insert into public.user_settings (user_id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Likes: keep like_count in sync and notify the author.
create or replace function public.on_post_like()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  author uuid;
begin
  if tg_op = 'INSERT' then
    update public.posts set like_count = like_count + 1 where id = new.post_id returning author_id into author;
    perform public.create_notification(author, new.user_id, 'like', new.post_id);
  else
    update public.posts set like_count = greatest(like_count - 1, 0) where id = old.post_id;
  end if;
  return null;
end;
$$;

create trigger post_likes_count
  after insert or delete on public.post_likes
  for each row execute function public.on_post_like();

-- Comments: keep comment_count in sync and notify the author.
create or replace function public.on_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  author uuid;
begin
  if tg_op = 'INSERT' then
    update public.posts set comment_count = comment_count + 1 where id = new.post_id returning author_id into author;
    perform public.create_notification(author, new.author_id, 'comment', new.post_id, new.body);
  else
    update public.posts set comment_count = greatest(comment_count - 1, 0) where id = old.post_id;
  end if;
  return null;
end;
$$;

create trigger comments_count
  after insert or delete on public.comments
  for each row execute function public.on_comment();

-- Poll votes: keep vote_count in sync (votes themselves stay private).
create or replace function public.on_poll_vote()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.poll_options set vote_count = vote_count + 1 where id = new.option_id;
  else
    update public.poll_options set vote_count = greatest(vote_count - 1, 0) where id = old.option_id;
  end if;
  return null;
end;
$$;

create trigger poll_votes_count
  after insert or delete on public.poll_votes
  for each row execute function public.on_poll_vote();

-- Follows: private accounts get a request, public accounts an instant follow.
create or replace function public.before_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.status := case
      when (select is_private from public.profiles where id = new.following_id) then 'pending'
      else 'accepted'
    end;
    new.created_at := now();
  elsif new.follower_id <> old.follower_id or new.following_id <> old.following_id then
    raise exception 'A follow cannot be moved to other people.';
  end if;
  return new;
end;
$$;

create trigger follows_before
  before insert or update on public.follows
  for each row execute function public.before_follow();

create or replace function public.after_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.create_notification(
      new.following_id, new.follower_id,
      case when new.status = 'pending' then 'follow_request' else 'follow' end);
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'accepted' then
    delete from public.notifications
      where recipient_id = new.following_id and actor_id = new.follower_id and kind = 'follow_request';
    perform public.create_notification(new.follower_id, new.following_id, 'follow_accept');
  elsif tg_op = 'DELETE' and old.status = 'pending' then
    delete from public.notifications
      where recipient_id = old.following_id and actor_id = old.follower_id and kind = 'follow_request';
  end if;
  return null;
end;
$$;

create trigger follows_after
  after insert or update or delete on public.follows
  for each row execute function public.after_follow();

-- Making an account public approves everyone who was waiting.
create or replace function public.on_privacy_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.is_private and not new.is_private then
    update public.follows set status = 'accepted'
      where following_id = new.id and status = 'pending';
  end if;
  return null;
end;
$$;

create trigger profiles_privacy_change
  after update of is_private on public.profiles
  for each row execute function public.on_privacy_change();

-- -----------------------------------------------------------------------------
-- 4. RPC functions used by the app
-- -----------------------------------------------------------------------------

-- Home feed: filters, search, and either "For you" (ranked) or chronological order.
-- Runs as the caller, so Row Level Security still decides what they can see.
create or replace function public.get_feed(
  p_filter text default 'all',
  p_order  text default 'ranked',
  p_query  text default null,
  p_limit  integer default 20,
  p_offset integer default 0
)
returns setof public.posts
language sql
stable
set search_path = ''
as $$
  with q as (
    select nullif(btrim(p_query), '') as term
  ), pattern as (
    select '%' || replace(replace(replace(term, '\', '\\'), '%', '\%'), '_', '\_') || '%' as like_term
    from q
  )
  select p.*
  from public.posts p
  join public.profiles a on a.id = p.author_id
  cross join pattern
  where (
          p_filter = 'all'
       or (p_filter = 'following' and (
             p.author_id = (select auth.uid())
          or exists (select 1 from public.follows f
                     where f.follower_id = (select auth.uid())
                       and f.following_id = p.author_id
                       and f.status = 'accepted')))
       or (p_filter = 'thought' and p.type in ('thought', 'poll'))
       or (p_filter in ('photo', 'reel', 'song') and p.type = p_filter)
        )
    and (
          pattern.like_term is null
       or p.body ilike pattern.like_term
       or p.song_title ilike pattern.like_term
       or a.display_name ilike pattern.like_term
       or a.handle ilike pattern.like_term
        )
  order by
    case when p_order = 'ranked'
         then (p.like_count + 2 * p.comment_count + 1)
              / power(extract(epoch from (now() - p.created_at)) / 3600 + 2, 1.5)
    end desc nulls last,
    p.created_at desc
  limit least(greatest(p_limit, 1), 50)
  offset greatest(p_offset, 0);
$$;

-- Creates a poll and its options in one transaction.
create or replace function public.create_poll(p_question text, p_options text[])
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  new_id uuid;
  total  integer := coalesce(array_length(p_options, 1), 0);
begin
  if total < 2 or total > 4 then
    raise exception 'A poll needs between 2 and 4 options.';
  end if;
  insert into public.posts (author_id, type, body)
  values ((select auth.uid()), 'poll', p_question)
  returning id into new_id;
  for i in 1..total loop
    insert into public.poll_options (post_id, position, label)
    values (new_id, i, btrim(p_options[i]));
  end loop;
  return new_id;
end;
$$;
revoke execute on function public.create_poll(text, text[]) from public, anon;
grant execute on function public.create_poll(text, text[]) to authenticated;

-- Weekly digest data, used only by the weekly-digest Edge Function (service role).
create or replace function public.weekly_digest_batch()
returns table (user_id uuid, email text, display_name text, posts jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select pr.id, u.email::text, pr.display_name,
         (select jsonb_agg(x)
            from (select p.id, p.type, left(p.body, 140) as body, a.display_name as author, a.handle
                    from public.posts p
                    join public.profiles a on a.id = p.author_id
                    join public.follows f on f.following_id = p.author_id
                                         and f.follower_id = pr.id
                                         and f.status = 'accepted'
                   where p.created_at > now() - interval '7 days'
                     and a.deactivated_at is null
                   order by p.like_count + 2 * p.comment_count desc, p.created_at desc
                   limit 5) x) as posts
    from public.profiles pr
    join public.user_settings s on s.user_id = pr.id
    join auth.users u on u.id = pr.id
   where s.weekly_digest
     and pr.deactivated_at is null
     and u.email is not null
     and u.email_confirmed_at is not null;
$$;
revoke execute on function public.weekly_digest_batch() from public, anon, authenticated;
grant execute on function public.weekly_digest_batch() to service_role;

-- -----------------------------------------------------------------------------
-- 5. Row Level Security
-- -----------------------------------------------------------------------------

alter table public.profiles      enable row level security;
alter table public.user_settings enable row level security;
alter table public.posts         enable row level security;
alter table public.poll_options  enable row level security;
alter table public.poll_votes    enable row level security;
alter table public.post_likes    enable row level security;
alter table public.bookmarks     enable row level security;
alter table public.comments      enable row level security;
alter table public.follows       enable row level security;
alter table public.notifications enable row level security;
alter table public.admins        enable row level security; -- no policies: invisible to the API
alter table public.reports       enable row level security;

-- Profiles
create policy "Active profiles are public"
  on public.profiles for select to anon, authenticated
  using (deactivated_at is null or id = (select auth.uid()));
create policy "People edit their own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Settings
create policy "People read their own settings"
  on public.user_settings for select to authenticated using (user_id = (select auth.uid()));
create policy "People change their own settings"
  on public.user_settings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Posts
create policy "Posts follow the author's privacy"
  on public.posts for select to anon, authenticated using (public.can_view_author(author_id));
create policy "People post as themselves"
  on public.posts for insert to authenticated with check (author_id = (select auth.uid()));
create policy "People delete their own posts; admins delete any"
  on public.posts for delete to authenticated using (author_id = (select auth.uid()) or public.is_admin());

-- Poll options
create policy "Poll options follow the post"
  on public.poll_options for select to anon, authenticated
  using (exists (select 1 from public.posts p where p.id = post_id));
create policy "Authors add options to their own polls"
  on public.poll_options for insert to authenticated
  with check (exists (select 1 from public.posts p
                      where p.id = post_id and p.author_id = (select auth.uid()) and p.type = 'poll'));

-- Poll votes (private: counts are public through poll_options.vote_count)
create policy "People see their own votes"
  on public.poll_votes for select to authenticated using (user_id = (select auth.uid()));
create policy "People vote on polls they can see"
  on public.poll_votes for insert to authenticated
  with check (user_id = (select auth.uid())
              and exists (select 1 from public.posts p where p.id = post_id and p.type = 'poll'));

-- Likes
create policy "Likes on visible posts are public"
  on public.post_likes for select to anon, authenticated
  using (exists (select 1 from public.posts p where p.id = post_id));
create policy "People like visible posts as themselves"
  on public.post_likes for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post_id));
create policy "People remove their own likes"
  on public.post_likes for delete to authenticated using (user_id = (select auth.uid()));

-- Bookmarks
create policy "People see their own saved posts"
  on public.bookmarks for select to authenticated using (user_id = (select auth.uid()));
create policy "People save visible posts"
  on public.bookmarks for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post_id));
create policy "People remove their own saved posts"
  on public.bookmarks for delete to authenticated using (user_id = (select auth.uid()));

-- Comments
create policy "Comments on visible posts are visible"
  on public.comments for select to anon, authenticated
  using (exists (select 1 from public.posts p where p.id = post_id)
         and exists (select 1 from public.profiles pr where pr.id = author_id));
create policy "People reply to visible posts as themselves"
  on public.comments for insert to authenticated
  with check (author_id = (select auth.uid()) and exists (select 1 from public.posts p where p.id = post_id));
create policy "Authors and post owners delete replies"
  on public.comments for delete to authenticated
  using (author_id = (select auth.uid())
         or public.is_admin()
         or exists (select 1 from public.posts p where p.id = post_id and p.author_id = (select auth.uid())));

-- Follows
create policy "Accepted follows are public; requests are private"
  on public.follows for select to anon, authenticated
  using (status = 'accepted'
         or follower_id = (select auth.uid())
         or following_id = (select auth.uid()));
create policy "People follow as themselves"
  on public.follows for insert to authenticated with check (follower_id = (select auth.uid()));
create policy "People approve requests sent to them"
  on public.follows for update to authenticated
  using (following_id = (select auth.uid()))
  with check (following_id = (select auth.uid()) and status = 'accepted');
create policy "Either side can end a follow"
  on public.follows for delete to authenticated
  using (follower_id = (select auth.uid()) or following_id = (select auth.uid()));

-- Notifications
create policy "People read their own notifications"
  on public.notifications for select to authenticated using (recipient_id = (select auth.uid()));
create policy "People mark their own notifications read"
  on public.notifications for update to authenticated
  using (recipient_id = (select auth.uid())) with check (recipient_id = (select auth.uid()));
create policy "People clear their own notifications"
  on public.notifications for delete to authenticated using (recipient_id = (select auth.uid()));


-- Reports
create policy "People report posts they can see"
  on public.reports for insert to authenticated
  with check (reporter_id = (select auth.uid())
              and status = 'open'
              and exists (select 1 from public.posts p where p.id = post_id and p.author_id <> (select auth.uid())));
create policy "Reporters see their reports; admins see all"
  on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()) or public.is_admin());
create policy "Admins resolve reports"
  on public.reports for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- 6. Storage
-- -----------------------------------------------------------------------------

-- Post files are PRIVATE: the app gets short-lived signed links, and only people
-- allowed to see the author's posts can get one (protects private accounts).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-media', 'post-media', false, 52428800,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif',
              'video/mp4', 'video/webm', 'audio/mpeg'])
on conflict (id) do nothing;

-- Avatars are public.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

create policy "Post files follow the author's privacy"
  on storage.objects for select to anon, authenticated
  using (bucket_id = 'post-media'
         and case when (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
                  then public.can_view_author(((storage.foldername(name))[1])::uuid)
                  else false
             end);
create policy "People upload post files to their own folder"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'post-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "People delete their own post files; admins delete any"
  on storage.objects for delete to authenticated
  using (bucket_id = 'post-media'
         and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_admin()));

create policy "People upload their own avatar"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "People read their own avatar files"
  on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "People delete their own avatar"
  on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- -----------------------------------------------------------------------------
-- 7. API access (Row Level Security above still decides which rows)
-- -----------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.posts, public.poll_options, public.post_likes,
                public.comments, public.follows to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function public.get_feed(text, text, text, integer, integer) to anon, authenticated;
grant execute on function public.handle_available(text) to anon, authenticated;
grant execute on function public.can_view_author(uuid) to anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
revoke all on public.admins from anon, authenticated;

-- -----------------------------------------------------------------------------
-- 8. Admin dashboard and visitor counts (same as upgrade-admin-dashboard.sql)
-- -----------------------------------------------------------------------------

-- Key numbers + 14-day charts. p_tz is the viewer's time zone, so "today" means your today.
create or replace function public.admin_stats(p_tz text default 'UTC')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  tz            text := p_tz;
  day_start     timestamptz;
  storage_bytes bigint;
begin
  if not public.is_admin() then
    raise exception 'Only admins can open the dashboard.' using errcode = '42501';
  end if;
  if tz is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = tz) then
    tz := 'UTC';
  end if;
  day_start := date_trunc('day', now() at time zone tz) at time zone tz;

  -- File storage used (all buckets: posts, avatars, chat photos, stories). Never let this break the dashboard.
  begin
    select coalesce(sum((o.metadata ->> 'size')::bigint), 0) into storage_bytes
      from storage.objects o;
  exception when others then
    storage_bytes := null;
  end;

  return jsonb_build_object(
    'storage_bytes',  storage_bytes,
    'saves_total',    (select count(*) from public.bookmarks),
    'votes_total',    (select count(*) from public.poll_votes),
    'follows_total',  (select count(*) from public.follows where status = 'accepted'),
    'requests_pending', (select count(*) from public.follows where status = 'pending'),
    'top_posts',      (select coalesce(jsonb_agg(t), '[]'::jsonb) from (
                         select p.id, p.type, left(p.body, 90) as body, a.handle, a.display_name,
                                p.like_count as likes, p.comment_count as replies
                           from public.posts p join public.profiles a on a.id = p.author_id
                          where p.created_at >= now() - interval '30 days'
                          order by p.like_count + 2 * p.comment_count desc, p.created_at desc
                          limit 5) t),
    'active_members', (select coalesce(jsonb_agg(t), '[]'::jsonb) from (
                         select a.handle, a.display_name, a.avatar_url, count(*) as posts
                           from public.posts p join public.profiles a on a.id = p.author_id
                          where p.created_at >= now() - interval '30 days'
                          group by a.id
                          order by posts desc, a.handle
                          limit 5) t),
    'timezone',       tz,
    'users_total',    (select count(*) from auth.users),
    'users_today',    (select count(*) from auth.users where created_at >= day_start),
    'users_7d',       (select count(*) from auth.users where created_at >= now() - interval '7 days'),
    'active_7d',      (select count(*) from auth.users where last_sign_in_at >= now() - interval '7 days'),
    'logins_today',   (select count(*) from auth.users where last_sign_in_at >= day_start),
    'google_users',   (select count(*) from auth.users where coalesce(raw_app_meta_data -> 'providers', '[]'::jsonb) ? 'google'),
    'email_users',    (select count(*) from auth.users where coalesce(raw_app_meta_data -> 'providers', '[]'::jsonb) ? 'email'),
    'unconfirmed',    (select count(*) from auth.users where email_confirmed_at is null),
    'paused',         (select count(*) from public.profiles where deactivated_at is not null),
    'posts_total',    (select count(*) from public.posts),
    'posts_today',    (select count(*) from public.posts where created_at >= day_start),
    'posts_by_type',  (select coalesce(jsonb_object_agg(type, n), '{}'::jsonb)
                         from (select type, count(*) as n from public.posts group by type) t),
    'comments_total', (select count(*) from public.comments),
    'likes_total',    (select count(*) from public.post_likes),
    'reports_open',   (select count(*) from public.reports where status = 'open'),
    'signups_by_day', (select jsonb_agg(jsonb_build_object('day', d.day, 'count', (
                                select count(*) from auth.users u where (u.created_at at time zone tz)::date = d.day))
                              order by d.day)
                         from (select generate_series((now() at time zone tz)::date - 13, (now() at time zone tz)::date, interval '1 day')::date as day) d),
    'posts_by_day',   (select jsonb_agg(jsonb_build_object('day', d.day, 'count', (
                                select count(*) from public.posts p where (p.created_at at time zone tz)::date = d.day))
                              order by d.day)
                         from (select generate_series((now() at time zone tz)::date - 13, (now() at time zone tz)::date, interval '1 day')::date as day) d)
  );
end;
$$;

-- Members list with email, sign-in method, join date and last login. p_order: 'last_login' or 'newest'.
create or replace function public.admin_users(
  p_search text default null,
  p_order  text default 'last_login',
  p_limit  integer default 50,
  p_offset integer default 0
)
returns table (
  id uuid, handle text, display_name text, avatar_url text, email text, providers text[],
  created_at timestamptz, last_sign_in_at timestamptz, email_confirmed boolean,
  is_private boolean, deactivated boolean, is_admin boolean, post_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  term text := nullif(btrim(p_search), '');
  pattern text;
begin
  if not public.is_admin() then
    raise exception 'Only admins can open the dashboard.' using errcode = '42501';
  end if;
  pattern := '%' || replace(replace(replace(coalesce(term, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';

  return query
  select p.id, p.handle, p.display_name, p.avatar_url, u.email::text,
         coalesce(array(select jsonb_array_elements_text(coalesce(u.raw_app_meta_data -> 'providers', '[]'::jsonb))), array[]::text[]),
         u.created_at, u.last_sign_in_at, u.email_confirmed_at is not null,
         p.is_private, p.deactivated_at is not null,
         exists (select 1 from public.admins a where a.user_id = p.id),
         (select count(*) from public.posts x where x.author_id = p.id)
    from public.profiles p
    join auth.users u on u.id = p.id
   where term is null
      or p.handle ilike pattern
      or p.display_name ilike pattern
      or u.email ilike pattern
   order by
     case when p_order = 'newest' then u.created_at end desc nulls last,
     u.last_sign_in_at desc nulls last,
     u.created_at desc
   limit least(greatest(p_limit, 1), 200)
  offset greatest(p_offset, 0);
end;
$$;

revoke execute on function public.admin_stats(text) from public, anon;
revoke execute on function public.admin_users(text, text, integer, integer) from public, anon;
grant execute on function public.admin_stats(text) to authenticated;
grant execute on function public.admin_users(text, text, integer, integer) to authenticated;


-- -----------------------------------------------------------------------------
-- Visitors: one anonymous row per browser, page and day (no names, no IP addresses).
-- -----------------------------------------------------------------------------
create table if not exists public.page_views (
  visitor_id uuid not null,
  page       text not null check (page in ('home', 'login', 'signup', 'verify', 'reset', 'profile', 'my_profile',
                                           'post', 'settings', 'notifications', 'guidelines', 'other')),
  day        date not null default ((now() at time zone 'utc')::date),
  user_id    uuid references public.profiles (id) on delete set null,
  source     text not null default 'direct' check (source ~ '^[a-z0-9.-]{1,80}$'),
  device     text not null default 'desktop' check (device in ('mobile', 'tablet', 'desktop')),
  created_at timestamptz not null default now(),
  primary key (visitor_id, page, day)
);
create index if not exists page_views_created_idx on public.page_views (created_at);
alter table public.page_views enable row level security; -- no policies: only the functions below use it
revoke all on public.page_views from anon, authenticated;

-- Called by the website on every page change. Duplicates (same browser, page, day) are ignored.
create or replace function public.track_view(
  p_visitor uuid, p_page text, p_source text default 'direct', p_device text default 'desktop'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_visitor is null or p_page is null then
    return;
  end if;
  if p_page not in ('home', 'login', 'signup', 'verify', 'reset', 'profile', 'my_profile',
                    'post', 'settings', 'notifications', 'guidelines', 'other') then
    p_page := 'other';
  end if;
  if p_device is null or p_device not in ('mobile', 'tablet', 'desktop') then
    p_device := 'desktop';
  end if;
  p_source := lower(coalesce(nullif(btrim(p_source), ''), 'direct'));
  if p_source !~ '^[a-z0-9.-]{1,80}$' then
    p_source := 'other';
  end if;
  -- Safety limits for the free plan: at most 20,000 rows a day, kept for 120 days.
  if (select count(*) from public.page_views where created_at >= now() - interval '1 day') >= 20000 then
    return;
  end if;
  insert into public.page_views (visitor_id, page, user_id, source, device)
  values (p_visitor, p_page, (select auth.uid()), p_source, p_device)
  on conflict do nothing;
  if random() < 0.01 then
    delete from public.page_views where created_at < now() - interval '120 days';
  end if;
end;
$$;

-- Visitor numbers for the dashboard.
create or replace function public.admin_traffic(p_tz text default 'UTC')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  tz         text := p_tz;
  day_start  timestamptz;
  week_start timestamptz := now() - interval '7 days';
begin
  if not public.is_admin() then
    raise exception 'Only admins can open the dashboard.' using errcode = '42501';
  end if;
  if tz is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = tz) then
    tz := 'UTC';
  end if;
  day_start := date_trunc('day', now() at time zone tz) at time zone tz;

  return jsonb_build_object(
    'visitors_today', (select count(distinct visitor_id) from public.page_views where created_at >= day_start),
    'visitors_7d',    (select count(distinct visitor_id) from public.page_views where created_at >= week_start),
    'visits_today',   (select count(*) from public.page_views where created_at >= day_start),
    'visits_7d',      (select count(*) from public.page_views where created_at >= week_start),
    'signed_in_7d',   (select count(distinct user_id) from public.page_views where created_at >= week_start and user_id is not null),
    'tracking_since', (select min(created_at) from public.page_views),
    'visitors_by_day', (select jsonb_agg(jsonb_build_object('day', d.day, 'count', (
                                 select count(distinct v.visitor_id) from public.page_views v
                                  where (v.created_at at time zone tz)::date = d.day))
                               order by d.day)
                          from (select generate_series((now() at time zone tz)::date - 13, (now() at time zone tz)::date, interval '1 day')::date as day) d),
    'top_pages',  (select coalesce(jsonb_agg(jsonb_build_object('name', page, 'count', n) order by n desc), '[]'::jsonb)
                     from (select page, count(*) as n from public.page_views where created_at >= week_start
                            group by page order by n desc limit 8) t),
    'sources',    (select coalesce(jsonb_agg(jsonb_build_object('name', source, 'count', n) order by n desc), '[]'::jsonb)
                     from (select source, count(distinct visitor_id) as n from public.page_views where created_at >= week_start
                            group by source order by n desc limit 6) t),
    'devices',    (select coalesce(jsonb_object_agg(device, n), '{}'::jsonb)
                     from (select device, count(distinct visitor_id) as n from public.page_views where created_at >= week_start
                            group by device) t)
  );
end;
$$;

revoke execute on function public.track_view(uuid, text, text, text) from public;
grant execute on function public.track_view(uuid, text, text, text) to anon, authenticated;
revoke execute on function public.admin_traffic(text) from public, anon;
grant execute on function public.admin_traffic(text) to authenticated;


-- -----------------------------------------------------------------------------
-- 9. Messages (same as upgrade-messages.sql)
-- -----------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Blocking + who may start a chat with you
-- ---------------------------------------------------------------------------
create table if not exists public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint blocks_not_self check (blocker_id <> blocked_id)
);
create index if not exists blocks_blocked_idx on public.blocks (blocked_id);
alter table public.blocks enable row level security;
drop policy if exists "See your own blocks" on public.blocks;
create policy "See your own blocks" on public.blocks for select to authenticated using (blocker_id = (select auth.uid()));
drop policy if exists "Block someone" on public.blocks;
create policy "Block someone" on public.blocks for insert to authenticated with check (blocker_id = (select auth.uid()));
drop policy if exists "Unblock someone" on public.blocks;
create policy "Unblock someone" on public.blocks for delete to authenticated using (blocker_id = (select auth.uid()));

create or replace function public.is_blocked_between(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks
     where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a)
  );
$$;

alter table public.user_settings add column if not exists message_privacy text not null default 'everyone';
alter table public.user_settings drop constraint if exists user_settings_message_privacy_check;
alter table public.user_settings add constraint user_settings_message_privacy_check
  check (message_privacy in ('everyone', 'following', 'nobody'));

-- ---------------------------------------------------------------------------
-- Conversations (one-to-one), members, messages
-- ---------------------------------------------------------------------------
create table if not exists public.conversations (
  id              uuid primary key default gen_random_uuid(),
  pair_key        text not null unique, -- "smaller-id:larger-id", so two people only ever share one chat
  created_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  joined_at       timestamptz not null default now(),
  last_read_at    timestamptz not null default now(),
  cleared_at      timestamptz,             -- "Delete conversation" hides everything before this, for you only
  muted           boolean not null default false,
  primary key (conversation_id, user_id)
);
create index if not exists conversation_members_user_idx on public.conversation_members (user_id);

create table if not exists public.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id       uuid not null references public.profiles (id) on delete cascade,
  client_id       uuid not null,           -- sent by the app so a retried send can never create a duplicate
  body            text not null default '' check (char_length(body) <= 2000),
  image_path      text,
  created_at      timestamptz not null default now(),
  edited_at       timestamptz,
  deleted_at      timestamptz,             -- "Delete for everyone"
  constraint messages_sender_client_unique unique (sender_id, client_id),
  constraint messages_has_content check (deleted_at is not null or char_length(btrim(body)) > 0 or image_path is not null)
);
create index if not exists messages_conversation_created_idx on public.messages (conversation_id, created_at desc);
create index if not exists messages_sender_created_idx on public.messages (sender_id, created_at desc);

alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;

create or replace function public.is_conversation_member(p_conversation uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversation_members
     where conversation_id = p_conversation and user_id = (select auth.uid())
  );
$$;

create or replace function public.can_read_message(p_conversation uuid, p_created timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversation_members m
     where m.conversation_id = p_conversation and m.user_id = (select auth.uid())
       and (m.cleared_at is null or p_created > m.cleared_at)
  );
$$;

-- Storage paths look like "<conversation id>/<sender id>/<file>".
create or replace function public.is_chat_folder_member(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversation_members m
     where m.conversation_id::text = split_part(p_name, '/', 1) and m.user_id = (select auth.uid())
  );
$$;

-- Only members can see a conversation, its members (for "Seen") and its messages.
-- Nobody can write these tables directly: every change goes through the functions below.
drop policy if exists "Members see their conversations" on public.conversations;
create policy "Members see their conversations" on public.conversations
  for select to authenticated using (public.is_conversation_member(id));
drop policy if exists "Members see who is in the chat" on public.conversation_members;
create policy "Members see who is in the chat" on public.conversation_members
  for select to authenticated using (public.is_conversation_member(conversation_id));
drop policy if exists "Members read messages" on public.messages;
create policy "Members read messages" on public.messages
  for select to authenticated using (public.can_read_message(conversation_id, created_at));

revoke all on public.conversations, public.conversation_members, public.messages from anon;
revoke insert, update, delete on public.conversations, public.conversation_members, public.messages from authenticated;
grant select on public.conversations, public.conversation_members, public.messages to authenticated;
revoke all on public.blocks from anon;
grant select, insert, delete on public.blocks to authenticated;

-- ---------------------------------------------------------------------------
-- Functions the app calls
-- ---------------------------------------------------------------------------

-- Open the chat with someone (reuses the existing one). Respects blocks and their message privacy.
create or replace function public.start_conversation(p_other uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  key text;
  conversation uuid;
  privacy text;
begin
  if me is null then
    raise exception 'Log in to send messages.' using errcode = '42501';
  end if;
  if p_other is null or p_other = me then
    raise exception 'You can’t message yourself.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_other and deactivated_at is null) then
    raise exception 'This account isn’t available.' using errcode = 'P0002';
  end if;
  if public.is_blocked_between(me, p_other) then
    raise exception 'You can’t message this account.' using errcode = '42501';
  end if;

  key := least(me::text, p_other::text) || ':' || greatest(me::text, p_other::text);
  select id into conversation from public.conversations where pair_key = key;
  if conversation is not null then
    -- Existing chat: make sure both people are (still) members.
    insert into public.conversation_members (conversation_id, user_id)
    values (conversation, me), (conversation, p_other)
    on conflict do nothing;
    return conversation;
  end if;

  select coalesce(s.message_privacy, 'everyone') into privacy from public.user_settings s where s.user_id = p_other;
  if privacy = 'nobody' then
    raise exception 'This account isn’t accepting new messages.' using errcode = '42501';
  end if;
  if privacy = 'following' and not exists (
    select 1 from public.follows f where f.follower_id = p_other and f.following_id = me and f.status = 'accepted'
  ) then
    raise exception 'This account only accepts messages from people they follow.' using errcode = '42501';
  end if;

  insert into public.conversations (pair_key, created_by) values (key, me)
  on conflict (pair_key) do update set pair_key = excluded.pair_key
  returning id into conversation;
  insert into public.conversation_members (conversation_id, user_id)
  values (conversation, me), (conversation, p_other)
  on conflict do nothing;
  return conversation;
end;
$$;

-- Send a message (text and/or a photo). The same client_id twice returns the first message instead of a copy.
create or replace function public.send_message(
  p_conversation uuid, p_client_id uuid, p_body text default '', p_image_path text default null
)
returns public.messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  other uuid;
  result public.messages;
  msg_body text := btrim(coalesce(p_body, ''));
begin
  if me is null then
    raise exception 'Log in to send messages.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.conversation_members where conversation_id = p_conversation and user_id = me) then
    raise exception 'This conversation isn’t available.' using errcode = '42501';
  end if;

  select * into result from public.messages where sender_id = me and client_id = p_client_id;
  if found then
    return result; -- retry of a message that already arrived
  end if;

  select user_id into other from public.conversation_members where conversation_id = p_conversation and user_id <> me limit 1;
  if other is not null and public.is_blocked_between(me, other) then
    raise exception 'You can’t message this account.' using errcode = '42501';
  end if;
  if char_length(msg_body) > 2000 then
    raise exception 'Messages can be up to 2,000 characters.' using errcode = '22001';
  end if;
  if msg_body = '' and p_image_path is null then
    raise exception 'Write a message or add a photo.' using errcode = '22023';
  end if;
  if p_image_path is not null and split_part(p_image_path, '/', 1) <> p_conversation::text then
    raise exception 'That photo doesn’t belong to this conversation.' using errcode = '42501';
  end if;
  if (select count(*) from public.messages where sender_id = me and created_at > now() - interval '30 seconds') >= 20 then
    raise exception 'You’re sending messages too fast. Wait a few seconds.' using errcode = '53400';
  end if;

  insert into public.messages (conversation_id, sender_id, client_id, body, image_path)
  values (p_conversation, me, p_client_id, msg_body, p_image_path)
  on conflict (sender_id, client_id) do nothing
  returning * into result;
  if result.id is null then
    select * into result from public.messages where sender_id = me and client_id = p_client_id;
  end if;

  update public.conversations set last_message_at = result.created_at where id = p_conversation;
  update public.conversation_members set last_read_at = result.created_at
   where conversation_id = p_conversation and user_id = me;
  return result;
end;
$$;

create or replace function public.edit_message(p_message uuid, p_body text)
returns public.messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  result public.messages;
  new_body text := btrim(coalesce(p_body, ''));
begin
  if new_body = '' or char_length(new_body) > 2000 then
    raise exception 'Messages need 1–2,000 characters.' using errcode = '22023';
  end if;
  update public.messages set body = new_body, edited_at = now()
   where id = p_message and sender_id = (select auth.uid()) and deleted_at is null
  returning * into result;
  if result.id is null then
    raise exception 'You can only edit your own messages.' using errcode = '42501';
  end if;
  return result;
end;
$$;

-- "Delete for everyone": the text and photo are removed; the bubble shows "Message deleted".
create or replace function public.delete_message(p_message uuid)
returns public.messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  result public.messages;
begin
  update public.messages set body = '', image_path = null, deleted_at = now()
   where id = p_message and sender_id = (select auth.uid()) and deleted_at is null
  returning * into result;
  if result.id is null then
    raise exception 'You can only delete your own messages.' using errcode = '42501';
  end if;
  return result;
end;
$$;

create or replace function public.mark_conversation_read(p_conversation uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.conversation_members set last_read_at = now()
   where conversation_id = p_conversation and user_id = (select auth.uid());
$$;

create or replace function public.set_conversation_muted(p_conversation uuid, p_muted boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.conversation_members set muted = p_muted
   where conversation_id = p_conversation and user_id = (select auth.uid());
$$;

-- "Delete conversation": clears the history for you only. It comes back if a new message arrives.
create or replace function public.clear_conversation(p_conversation uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.conversation_members set cleared_at = now(), last_read_at = now()
   where conversation_id = p_conversation and user_id = (select auth.uid());
$$;

-- The inbox: newest activity first, with the other person, last message and unread count.
create or replace function public.list_conversations()
returns table (
  conversation_id uuid, other_id uuid, other_handle text, other_name text, other_avatar text,
  last_body text, last_sender uuid, last_has_image boolean, last_deleted boolean, last_at timestamptz,
  unread integer, muted boolean, blocked_by_me boolean, other_last_read timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, o.id, o.handle, o.display_name, o.avatar_url,
         lm.body, lm.sender_id, lm.image_path is not null, lm.deleted_at is not null,
         coalesce(lm.created_at, c.created_at),
         (select count(*)::int from public.messages x
           where x.conversation_id = c.id and x.sender_id <> me.user_id and x.deleted_at is null
             and x.created_at > me.last_read_at
             and (me.cleared_at is null or x.created_at > me.cleared_at)),
         me.muted,
         exists (select 1 from public.blocks b where b.blocker_id = me.user_id and b.blocked_id = o.id),
         om.last_read_at
    from public.conversation_members me
    join public.conversations c on c.id = me.conversation_id
    join public.conversation_members om on om.conversation_id = c.id and om.user_id <> me.user_id
    join public.profiles o on o.id = om.user_id
    left join lateral (
      select m.* from public.messages m
       where m.conversation_id = c.id and (me.cleared_at is null or m.created_at > me.cleared_at)
       order by m.created_at desc limit 1
    ) lm on true
   where me.user_id = (select auth.uid())
     and (lm.id is not null or (c.created_by = me.user_id and me.cleared_at is null))
   order by coalesce(lm.created_at, c.created_at) desc;
$$;

-- Number for the Messages badge (muted chats don't count).
create or replace function public.unread_message_total()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(n), 0)::int from (
    select (select count(*) from public.messages x
             where x.conversation_id = me.conversation_id and x.sender_id <> me.user_id and x.deleted_at is null
               and x.created_at > me.last_read_at
               and (me.cleared_at is null or x.created_at > me.cleared_at)) as n
      from public.conversation_members me
     where me.user_id = (select auth.uid()) and not me.muted
  ) t;
$$;

revoke execute on function public.start_conversation(uuid) from public, anon;
revoke execute on function public.send_message(uuid, uuid, text, text) from public, anon;
revoke execute on function public.edit_message(uuid, text) from public, anon;
revoke execute on function public.delete_message(uuid) from public, anon;
revoke execute on function public.mark_conversation_read(uuid) from public, anon;
revoke execute on function public.set_conversation_muted(uuid, boolean) from public, anon;
revoke execute on function public.clear_conversation(uuid) from public, anon;
revoke execute on function public.list_conversations() from public, anon;
revoke execute on function public.unread_message_total() from public, anon;
revoke execute on function public.can_read_message(uuid, timestamptz) from public, anon;
revoke execute on function public.is_chat_folder_member(text) from public, anon;
grant execute on function public.start_conversation(uuid), public.send_message(uuid, uuid, text, text),
  public.edit_message(uuid, text), public.delete_message(uuid), public.mark_conversation_read(uuid),
  public.set_conversation_muted(uuid, boolean), public.clear_conversation(uuid),
  public.list_conversations(), public.unread_message_total(),
  public.can_read_message(uuid, timestamptz), public.is_chat_folder_member(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Live updates (Supabase Realtime respects the policies above)
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
      alter publication supabase_realtime add table public.messages;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversation_members') then
      alter publication supabase_realtime add table public.conversation_members;
    end if;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Chat photos: private bucket, path = <conversation id>/<sender id>/<file>
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-media', 'chat-media', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Chat members upload photos" on storage.objects;
create policy "Chat members upload photos" on storage.objects for insert to authenticated with check (
  bucket_id = 'chat-media'
  and (storage.foldername(name))[2] = (select auth.uid())::text
  and public.is_chat_folder_member(name)
);
drop policy if exists "Chat members see photos" on storage.objects;
create policy "Chat members see photos" on storage.objects for select to authenticated using (
  bucket_id = 'chat-media' and public.is_chat_folder_member(name)
);
drop policy if exists "Senders delete their chat photos" on storage.objects;
create policy "Senders delete their chat photos" on storage.objects for delete to authenticated using (
  bucket_id = 'chat-media' and (storage.foldername(name))[2] = (select auth.uid())::text
);

-- Make the API see the new functions right away.
notify pgrst, 'reload schema';

-- =============================================================================
-- Messages v2: Sent / Delivered / Seen, read-receipt privacy, replies, unsend,
-- delete for me, 15-minute edits and message reports.
-- =============================================================================

-- Replies + "last changed" time
alter table public.messages add column if not exists reply_to_id uuid references public.messages (id) on delete set null;
alter table public.messages add column if not exists updated_at timestamptz not null default now();

-- Read receipts can be switched off in Settings → Messages
alter table public.user_settings add column if not exists read_receipts boolean not null default true;

-- Shared receipt cursors: what each person has received (Delivered) and seen (Seen).
-- Private read position (for unread counts) stays in conversation_members.last_read_at.
create table if not exists public.read_receipts (
  conversation_id   uuid not null references public.conversations (id) on delete cascade,
  user_id           uuid not null references public.profiles (id) on delete cascade,
  delivered_up_to   timestamptz,
  seen_up_to        timestamptz,
  updated_at        timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
alter table public.read_receipts enable row level security;
drop policy if exists "Members see receipts" on public.read_receipts;
create policy "Members see receipts" on public.read_receipts
  for select to authenticated using (public.is_conversation_member(conversation_id));
revoke all on public.read_receipts from anon;
revoke insert, update, delete on public.read_receipts from authenticated;
grant select on public.read_receipts to authenticated;

-- "Delete for me"
create table if not exists public.message_hidden (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  message_id uuid not null references public.messages (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, message_id)
);
alter table public.message_hidden enable row level security;
drop policy if exists "See what you hid" on public.message_hidden;
create policy "See what you hid" on public.message_hidden
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.message_hidden from anon;
revoke insert, update, delete on public.message_hidden from authenticated;
grant select on public.message_hidden to authenticated;

-- Message reports (for moderators)
create table if not exists public.message_reports (
  id          uuid primary key default gen_random_uuid(),
  message_id  uuid not null references public.messages (id) on delete cascade,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  reason      text not null check (reason in ('spam', 'harassment', 'hate', 'nudity', 'violence', 'copyright', 'privacy', 'other')),
  details     text not null default '' check (char_length(details) <= 500),
  status      text not null default 'open' check (status in ('open', 'resolved')),
  created_at  timestamptz not null default now(),
  constraint message_reports_once unique (message_id, reporter_id)
);
alter table public.message_reports enable row level security;
drop policy if exists "Reporters see their reports" on public.message_reports;
create policy "Reporters see their reports" on public.message_reports
  for select to authenticated using (reporter_id = (select auth.uid()) or public.is_admin());
revoke all on public.message_reports from anon;
revoke insert, update, delete on public.message_reports from authenticated;
grant select on public.message_reports to authenticated;

-- Your own membership row only: other people can't read your private read position, mute or clear time.
drop policy if exists "Members see who is in the chat" on public.conversation_members;
drop policy if exists "See your own membership" on public.conversation_members;
create policy "See your own membership" on public.conversation_members
  for select to authenticated using (user_id = (select auth.uid()));

-- A message is visible to you if you're a member, it isn't before your "delete conversation", and you didn't hide it.
create or replace function public.message_visible(p_message uuid, p_conversation uuid, p_created timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.can_read_message(p_conversation, p_created)
     and not exists (select 1 from public.message_hidden h where h.message_id = p_message and h.user_id = (select auth.uid()));
$$;

drop policy if exists "Members read messages" on public.messages;
create policy "Members read messages" on public.messages
  for select to authenticated using (public.message_visible(id, conversation_id, created_at));

-- Chat photos: recipients only see a photo while its message is still visible to them (not unsent).
create or replace function public.can_see_chat_photo(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select split_part(p_name, '/', 2) = (select auth.uid())::text and public.is_chat_folder_member(p_name)
      or exists (
           select 1 from public.messages m
            where m.image_path = p_name and m.deleted_at is null
              and public.message_visible(m.id, m.conversation_id, m.created_at)
         );
$$;
drop policy if exists "Chat members see photos" on storage.objects;
create policy "Chat members see photos" on storage.objects for select to authenticated using (
  bucket_id = 'chat-media' and public.can_see_chat_photo(name)
);

-- Send (now with optional reply). Replaces the 4-argument version.
drop function if exists public.send_message(uuid, uuid, text, text);
create or replace function public.send_message(
  p_conversation uuid, p_client_id uuid, p_body text default '', p_image_path text default null, p_reply_to uuid default null
)
returns public.messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  other uuid;
  result public.messages;
  msg_body text := btrim(coalesce(p_body, ''));
begin
  if me is null then
    raise exception 'Log in to send messages.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.conversation_members where conversation_id = p_conversation and user_id = me) then
    raise exception 'This conversation isn’t available.' using errcode = '42501';
  end if;

  select * into result from public.messages where sender_id = me and client_id = p_client_id;
  if found then
    return result; -- a retry of a message that already arrived: never a duplicate
  end if;

  select user_id into other from public.conversation_members where conversation_id = p_conversation and user_id <> me limit 1;
  if other is not null and public.is_blocked_between(me, other) then
    raise exception 'You can’t message this account.' using errcode = '42501';
  end if;
  if char_length(msg_body) > 2000 then
    raise exception 'Messages can be up to 2,000 characters.' using errcode = '22001';
  end if;
  if msg_body = '' and p_image_path is null then
    raise exception 'Write a message or add a photo.' using errcode = '22023';
  end if;
  if p_image_path is not null and split_part(p_image_path, '/', 1) <> p_conversation::text then
    raise exception 'That photo doesn’t belong to this conversation.' using errcode = '42501';
  end if;
  if p_reply_to is not null and not exists (select 1 from public.messages where id = p_reply_to and conversation_id = p_conversation) then
    raise exception 'You can only reply to a message in this conversation.' using errcode = '22023';
  end if;
  if (select count(*) from public.messages where sender_id = me and created_at > now() - interval '30 seconds') >= 20 then
    raise exception 'You’re sending messages too fast. Wait a few seconds.' using errcode = '53400';
  end if;

  insert into public.messages (conversation_id, sender_id, client_id, body, image_path, reply_to_id)
  values (p_conversation, me, p_client_id, msg_body, p_image_path, p_reply_to)
  on conflict (sender_id, client_id) do nothing
  returning * into result;
  if result.id is null then
    select * into result from public.messages where sender_id = me and client_id = p_client_id;
  end if;

  update public.conversations set last_message_at = result.created_at where id = p_conversation;
  update public.conversation_members set last_read_at = greatest(last_read_at, result.created_at)
   where conversation_id = p_conversation and user_id = me;
  return result;
end;
$$;

-- Edit your own text message within 15 minutes (keep in step with EDIT_WINDOW_MINUTES in the app).
create or replace function public.edit_message(p_message uuid, p_body text)
returns public.messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  result public.messages;
  new_body text := btrim(coalesce(p_body, ''));
  edit_window constant interval := interval '15 minutes';
begin
  if new_body = '' or char_length(new_body) > 2000 then
    raise exception 'Messages need 1–2,000 characters.' using errcode = '22023';
  end if;
  select * into result from public.messages where id = p_message;
  if result.id is null or result.sender_id is distinct from (select auth.uid()) then
    raise exception 'You can only edit your own messages.' using errcode = '42501';
  end if;
  if result.deleted_at is not null then
    raise exception 'Unsent messages can’t be edited.' using errcode = '22023';
  end if;
  if result.body = '' then
    raise exception 'Only text messages can be edited.' using errcode = '22023';
  end if;
  if result.created_at < now() - edit_window then
    raise exception 'Messages can only be edited for 15 minutes after sending.' using errcode = '22023';
  end if;
  update public.messages set body = new_body, edited_at = now(), updated_at = now()
   where id = p_message
  returning * into result;
  return result;
end;
$$;

-- Unsend = remove for everyone. The text and photo link are wiped from the database.
create or replace function public.unsend_message(p_message uuid)
returns public.messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  result public.messages;
begin
  update public.messages set body = '', image_path = null, deleted_at = now(), updated_at = now()
   where id = p_message and sender_id = (select auth.uid()) and deleted_at is null
  returning * into result;
  if result.id is null then
    raise exception 'You can only unsend your own messages.' using errcode = '42501';
  end if;
  return result;
end;
$$;

-- Older app versions called this name.
create or replace function public.delete_message(p_message uuid)
returns public.messages
language sql
security definer
set search_path = ''
as $$
  select * from public.unsend_message(p_message);
$$;

-- Delete for me: hides one message from your own view only.
create or replace function public.hide_message(p_message uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  conversation uuid;
  created timestamptz;
begin
  select conversation_id, created_at into conversation, created from public.messages where id = p_message;
  if conversation is null or not public.can_read_message(conversation, created) then
    raise exception 'This message isn’t available.' using errcode = '42501';
  end if;
  insert into public.message_hidden (user_id, message_id) values ((select auth.uid()), p_message)
  on conflict do nothing;
end;
$$;

create or replace function public.report_message(p_message uuid, p_reason text, p_details text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  conversation uuid;
  created timestamptz;
begin
  select conversation_id, created_at into conversation, created from public.messages where id = p_message;
  if conversation is null or not public.can_read_message(conversation, created) then
    raise exception 'This message isn’t available.' using errcode = '42501';
  end if;
  insert into public.message_reports (message_id, reporter_id, reason, details)
  values (p_message, (select auth.uid()), p_reason, left(btrim(coalesce(p_details, '')), 500))
  on conflict (message_id, reporter_id) do nothing;
end;
$$;

-- The app calls this when the conversation is open and visible. "Seen" is only shared if read receipts are on.
drop function if exists public.mark_conversation_read(uuid);
create or replace function public.mark_conversation_read(p_conversation uuid, p_up_to timestamptz default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  up_to timestamptz := least(coalesce(p_up_to, now()), now());
  share boolean;
begin
  if not exists (select 1 from public.conversation_members where conversation_id = p_conversation and user_id = me) then
    raise exception 'This conversation isn’t available.' using errcode = '42501';
  end if;
  update public.conversation_members set last_read_at = greatest(last_read_at, up_to)
   where conversation_id = p_conversation and user_id = me;
  select coalesce((select read_receipts from public.user_settings where user_id = me), true) into share;
  insert into public.read_receipts (conversation_id, user_id, delivered_up_to, seen_up_to)
  values (p_conversation, me, up_to, case when share then up_to end)
  on conflict (conversation_id, user_id) do update set
    delivered_up_to = greatest(read_receipts.delivered_up_to, excluded.delivered_up_to),
    seen_up_to = case when share then greatest(read_receipts.seen_up_to, excluded.seen_up_to) else read_receipts.seen_up_to end,
    updated_at = now();
end;
$$;

-- The recipient's app calls this when a message actually reaches it ("Delivered").
create or replace function public.ack_delivered(p_conversation uuid, p_up_to timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  up_to timestamptz := least(coalesce(p_up_to, now()), now());
begin
  if not exists (select 1 from public.conversation_members where conversation_id = p_conversation and user_id = me) then
    raise exception 'This conversation isn’t available.' using errcode = '42501';
  end if;
  insert into public.read_receipts (conversation_id, user_id, delivered_up_to)
  values (p_conversation, me, up_to)
  on conflict (conversation_id, user_id) do update set
    delivered_up_to = greatest(read_receipts.delivered_up_to, excluded.delivered_up_to),
    updated_at = now();
end;
$$;

-- Inbox, skipping messages you hid; "other_last_read" is now the other person's shared Seen position.
create or replace function public.list_conversations()
returns table (
  conversation_id uuid, other_id uuid, other_handle text, other_name text, other_avatar text,
  last_body text, last_sender uuid, last_has_image boolean, last_deleted boolean, last_at timestamptz,
  unread integer, muted boolean, blocked_by_me boolean, other_last_read timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, o.id, o.handle, o.display_name, o.avatar_url,
         lm.body, lm.sender_id, lm.image_path is not null, lm.deleted_at is not null,
         coalesce(lm.created_at, c.created_at),
         (select count(*)::int from public.messages x
           where x.conversation_id = c.id and x.sender_id <> me.user_id and x.deleted_at is null
             and x.created_at > me.last_read_at
             and (me.cleared_at is null or x.created_at > me.cleared_at)
             and not exists (select 1 from public.message_hidden h where h.message_id = x.id and h.user_id = me.user_id)),
         me.muted,
         exists (select 1 from public.blocks b where b.blocker_id = me.user_id and b.blocked_id = o.id),
         (select r.seen_up_to from public.read_receipts r where r.conversation_id = c.id and r.user_id = o.id)
    from public.conversation_members me
    join public.conversations c on c.id = me.conversation_id
    join public.conversation_members om on om.conversation_id = c.id and om.user_id <> me.user_id
    join public.profiles o on o.id = om.user_id
    left join lateral (
      select m.* from public.messages m
       where m.conversation_id = c.id and (me.cleared_at is null or m.created_at > me.cleared_at)
         and not exists (select 1 from public.message_hidden h where h.message_id = m.id and h.user_id = me.user_id)
       order by m.created_at desc limit 1
    ) lm on true
   where me.user_id = (select auth.uid())
     and (lm.id is not null or (c.created_by = me.user_id and me.cleared_at is null))
   order by coalesce(lm.created_at, c.created_at) desc;
$$;

create or replace function public.unread_message_total()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(n), 0)::int from (
    select (select count(*) from public.messages x
             where x.conversation_id = me.conversation_id and x.sender_id <> me.user_id and x.deleted_at is null
               and x.created_at > me.last_read_at
               and (me.cleared_at is null or x.created_at > me.cleared_at)
               and not exists (select 1 from public.message_hidden h where h.message_id = x.id and h.user_id = me.user_id)) as n
      from public.conversation_members me
     where me.user_id = (select auth.uid()) and not me.muted
  ) t;
$$;

revoke execute on function public.send_message(uuid, uuid, text, text, uuid) from public, anon;
revoke execute on function public.unsend_message(uuid) from public, anon;
revoke execute on function public.hide_message(uuid) from public, anon;
revoke execute on function public.report_message(uuid, text, text) from public, anon;
revoke execute on function public.mark_conversation_read(uuid, timestamptz) from public, anon;
revoke execute on function public.ack_delivered(uuid, timestamptz) from public, anon;
revoke execute on function public.message_visible(uuid, uuid, timestamptz) from public, anon;
revoke execute on function public.can_see_chat_photo(text) from public, anon;
grant execute on function public.send_message(uuid, uuid, text, text, uuid), public.unsend_message(uuid),
  public.hide_message(uuid), public.report_message(uuid, text, text),
  public.mark_conversation_read(uuid, timestamptz), public.ack_delivered(uuid, timestamptz),
  public.message_visible(uuid, uuid, timestamptz), public.can_see_chat_photo(text) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'read_receipts') then
      alter publication supabase_realtime add table public.read_receipts;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_hidden') then
      alter publication supabase_realtime add table public.message_hidden;
    end if;
  end if;
end $$;



-- -----------------------------------------------------------------------------
-- 10. Usernames, comment replies, reels (same as upgrade-usernames-reels.sql)
-- -----------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Usernames: 3–30 characters of a–z, 0–9, "_" and "."; stored lowercase (so they're
-- case-insensitive); no dot at the start/end and no "..". Unique at the database level.
-- ---------------------------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_handle_check;
alter table public.profiles drop constraint if exists profiles_handle_format;
alter table public.profiles add constraint profiles_handle_format check (
  handle ~ '^[a-z0-9._]{3,30}$' and handle !~ '^\.' and handle !~ '\.$' and handle !~ '\.\.'
);

-- Reserved names and an obvious-abuse filter (edit these lists any time).
create or replace function public.is_reserved_handle(p_handle text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select lower(coalesce(p_handle, '')) = any (array[
           'admin', 'administrator', 'root', 'support', 'help', 'helpdesk', 'realfeed', 'official', 'moderator',
           'mod', 'mods', 'staff', 'team', 'system', 'security', 'settings', 'login', 'logout', 'signup', 'register',
           'explore', 'search', 'reels', 'messages', 'inbox', 'notifications', 'activity', 'profile', 'post', 'posts',
           'api', 'www', 'mail', 'email', 'about', 'terms', 'privacy', 'guidelines', 'verify', 'dashboard', 'null',
           'undefined', 'owner', 'info', 'contact', 'billing', 'legal'])
      or lower(coalesce(p_handle, '')) ~ 'realfeed_?(team|support|official|admin)'
      or lower(coalesce(p_handle, '')) ~ '(fuck|shit|bitch|cunt|nigg|fagg|whore|slut|rape|porn|nazi|hitler)';
$$;

-- Old usernames keep working as links (they redirect) until someone else claims them.
create table if not exists public.handle_history (
  handle     text primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  changed_at timestamptz not null default now()
);
create index if not exists handle_history_user_idx on public.handle_history (user_id, changed_at desc);
alter table public.handle_history enable row level security; -- no policies: only the functions below use it
revoke all on public.handle_history from anon, authenticated;

-- Every change is logged separately for the daily limit (history rows can disappear when a name is reclaimed).
create table if not exists public.handle_changes (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  old_handle text not null,
  new_handle text not null,
  changed_at timestamptz not null default now()
);
create index if not exists handle_changes_user_idx on public.handle_changes (user_id, changed_at desc);
alter table public.handle_changes enable row level security;
revoke all on public.handle_changes from anon, authenticated;

-- Every username change — from the app or straight through the API — passes through here.
create or replace function public.profiles_handle_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.handle := lower(btrim(new.handle));
  if new.handle = old.handle then
    return new;
  end if;
  if public.is_reserved_handle(new.handle) then
    raise exception 'This username isn’t available.' using errcode = '22023';
  end if;
  if (select count(*) from public.handle_changes where user_id = old.id and changed_at > now() - interval '1 day') >= 5 then
    raise exception 'You’ve changed your username a lot today. Try again tomorrow.' using errcode = '53400';
  end if;
  insert into public.handle_changes (user_id, old_handle, new_handle) values (old.id, old.handle, new.handle);
  insert into public.handle_history (handle, user_id, changed_at) values (old.handle, old.id, now())
  on conflict (handle) do update set user_id = excluded.user_id, changed_at = excluded.changed_at;
  delete from public.handle_history where handle = new.handle;
  return new;
end;
$$;
drop trigger if exists profiles_handle_change on public.profiles;
create trigger profiles_handle_change before update of handle on public.profiles
  for each row execute function public.profiles_handle_change();

-- Live check while typing: 'available' | 'taken' | 'current' | 'reserved' | 'invalid'
create or replace function public.check_handle(p_handle text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_handle is null or lower(btrim(p_handle)) !~ '^[a-z0-9._]{3,30}$'
         or lower(btrim(p_handle)) ~ '^\.|\.$|\.\.' then 'invalid'
    when public.is_reserved_handle(btrim(p_handle)) then 'reserved'
    when exists (select 1 from public.profiles where handle = lower(btrim(p_handle)) and id = (select auth.uid())) then 'current'
    when exists (select 1 from public.profiles where handle = lower(btrim(p_handle))) then 'taken'
    else 'available'
  end;
$$;

-- Sign-up uses the same rules.
create or replace function public.handle_available(p_handle text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.check_handle(p_handle) = 'available';
$$;

-- Change your own username (friendly errors; two people racing for one name: the unique index decides).
create or replace function public.change_handle(p_handle text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  wanted text := lower(btrim(coalesce(p_handle, '')));
  verdict text := public.check_handle(wanted);
begin
  if me is null then
    raise exception 'Log in to change your username.' using errcode = '42501';
  end if;
  if verdict = 'current' then
    return wanted;
  elsif verdict = 'invalid' then
    raise exception 'Use 3–30 characters: letters, numbers, underscores, or periods.' using errcode = '22023';
  elsif verdict = 'reserved' then
    raise exception 'This username isn’t available.' using errcode = '22023';
  elsif verdict = 'taken' then
    raise exception 'This username is already taken.' using errcode = '22023';
  end if;
  begin
    update public.profiles set handle = wanted where id = me;
  exception when unique_violation then
    raise exception 'This username is already taken.' using errcode = '22023';
  end;
  return wanted;
end;
$$;

-- /u/old-name → the person's current username (or null).
create or replace function public.resolve_handle(p_handle text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select handle from public.profiles where handle = lower(btrim(p_handle))),
    (select p.handle from public.handle_history h join public.profiles p on p.id = h.user_id
      where h.handle = lower(btrim(p_handle)))
  );
$$;

revoke execute on function public.change_handle(text) from public, anon;
grant execute on function public.change_handle(text) to authenticated;
grant execute on function public.check_handle(text), public.resolve_handle(text), public.handle_available(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Comment replies (one level) and edits
-- ---------------------------------------------------------------------------
alter table public.comments add column if not exists parent_id uuid references public.comments (id) on delete cascade;
alter table public.comments add column if not exists edited_at timestamptz;
create index if not exists comments_parent_idx on public.comments (parent_id);

create or replace function public.comments_parent_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.parent_id is not null and not exists (
    select 1 from public.comments c where c.id = new.parent_id and c.post_id = new.post_id and c.parent_id is null
  ) then
    raise exception 'You can only reply to a comment on the same post.' using errcode = '22023';
  end if;
  return new;
end;
$$;
drop trigger if exists comments_parent_check on public.comments;
create trigger comments_parent_check before insert on public.comments
  for each row execute function public.comments_parent_check();

create or replace function public.edit_comment(p_comment uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_body text := btrim(coalesce(p_body, ''));
begin
  if char_length(new_body) not between 1 and 500 then
    raise exception 'Replies need 1–500 characters.' using errcode = '22023';
  end if;
  update public.comments set body = new_body, edited_at = now()
   where id = p_comment and author_id = (select auth.uid());
  if not found then
    raise exception 'You can only edit your own replies.' using errcode = '42501';
  end if;
end;
$$;
revoke execute on function public.edit_comment(uuid, text) from public, anon;
grant execute on function public.edit_comment(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Reels: a reel is a post of type 'reel' (an MP4/WebM video). Optional poster frame.
-- ---------------------------------------------------------------------------
alter table public.posts add column if not exists poster_path text;
alter table public.posts drop constraint if exists posts_poster_shape;
alter table public.posts add constraint posts_poster_shape check (
  poster_path is null or (type = 'reel' and poster_path ~ '\.jpg$')
);
create index if not exists posts_reels_created_idx on public.posts (created_at desc) where type = 'reel';



-- -----------------------------------------------------------------------------
-- 11. Verified accounts (same as upgrade-verification.sql)
-- -----------------------------------------------------------------------------

alter table public.profiles add column if not exists is_verified boolean not null default false;
alter table public.profiles add column if not exists verified_category text;
alter table public.profiles add column if not exists verified_at timestamptz;
alter table public.profiles drop constraint if exists profiles_verified_category_check;
alter table public.profiles add constraint profiles_verified_category_check
  check (verified_category is null or verified_category in ('creator', 'business', 'public_figure', 'organization'));

-- Nobody can change these three columns themselves (not from the app, not straight through the API).
-- Only the admin functions below switch this guard off, inside their own transaction.
create or replace function public.profiles_protect_verification()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('realfeed.verification_change', true), '') = 'allowed' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.is_verified := false;
    new.verified_category := null;
    new.verified_at := null;
  elsif new.is_verified is distinct from old.is_verified
     or new.verified_category is distinct from old.verified_category
     or new.verified_at is distinct from old.verified_at then
    raise exception 'Only Realfeed admins can change verification.' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_protect_verification on public.profiles;
create trigger profiles_protect_verification before insert or update on public.profiles
  for each row execute function public.profiles_protect_verification();

-- Requests
create table if not exists public.verification_requests (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  category      text not null check (category in ('creator', 'business', 'public_figure', 'organization')),
  details       text not null default '' check (char_length(details) <= 1000),
  links         text not null default '' check (char_length(links) <= 500),
  status        text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at    timestamptz not null default now(),
  decided_at    timestamptz,
  decided_by    uuid references public.profiles (id) on delete set null,
  decision_note text not null default '' check (char_length(decision_note) <= 500)
);
create unique index if not exists verification_one_pending on public.verification_requests (user_id) where status = 'pending';
create index if not exists verification_requests_status_idx on public.verification_requests (status, created_at);
alter table public.verification_requests enable row level security;
drop policy if exists "See your own requests" on public.verification_requests;
create policy "See your own requests" on public.verification_requests
  for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());
revoke all on public.verification_requests from anon;
revoke insert, update, delete on public.verification_requests from authenticated;
grant select on public.verification_requests to authenticated;

-- Audit log of every admin decision
create table if not exists public.verification_audit (
  id         bigint generated always as identity primary key,
  admin_id   uuid references public.profiles (id) on delete set null,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  request_id uuid references public.verification_requests (id) on delete set null,
  action     text not null check (action in ('approved', 'rejected', 'granted', 'revoked')),
  category   text,
  note       text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists verification_audit_created_idx on public.verification_audit (created_at desc);
alter table public.verification_audit enable row level security;
drop policy if exists "Admins read the audit log" on public.verification_audit;
create policy "Admins read the audit log" on public.verification_audit for select to authenticated using (public.is_admin());
revoke all on public.verification_audit from anon;
revoke insert, update, delete on public.verification_audit from authenticated;
grant select on public.verification_audit to authenticated;

-- Ask for verification (one open request at a time; 7 days to wait after a rejection).
create or replace function public.request_verification(p_category text, p_details text default '', p_links text default '')
returns public.verification_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  result public.verification_requests;
begin
  if me is null then
    raise exception 'Log in to request verification.' using errcode = '42501';
  end if;
  if p_category not in ('creator', 'business', 'public_figure', 'organization') then
    raise exception 'Choose a category.' using errcode = '22023';
  end if;
  if (select is_verified from public.profiles where id = me) then
    raise exception 'Your account is already verified.' using errcode = '22023';
  end if;
  if exists (select 1 from public.verification_requests where user_id = me and status = 'pending') then
    raise exception 'You already have a request waiting for review.' using errcode = '22023';
  end if;
  if exists (select 1 from public.verification_requests where user_id = me and status = 'rejected' and decided_at > now() - interval '7 days') then
    raise exception 'You can send a new request 7 days after the last decision.' using errcode = '53400';
  end if;
  insert into public.verification_requests (user_id, category, details, links)
  values (me, p_category, left(btrim(coalesce(p_details, '')), 1000), left(btrim(coalesce(p_links, '')), 500))
  returning * into result;
  return result;
end;
$$;

create or replace function public.set_verified_internal(p_user uuid, p_verified boolean, p_category text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('realfeed.verification_change', 'allowed', true);
  update public.profiles
     set is_verified = p_verified,
         verified_category = case when p_verified then p_category end,
         verified_at = case when p_verified then now() end
   where id = p_user;
  perform set_config('realfeed.verification_change', '', true);
end;
$$;
revoke execute on function public.set_verified_internal(uuid, boolean, text) from public, anon, authenticated;

-- Admin: approve or reject a request.
create or replace function public.admin_decide_verification(p_request uuid, p_approve boolean, p_note text default '')
returns public.verification_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  result public.verification_requests;
begin
  if not public.is_admin() then
    raise exception 'Only admins can review verification.' using errcode = '42501';
  end if;
  update public.verification_requests
     set status = case when p_approve then 'approved' else 'rejected' end,
         decided_at = now(), decided_by = me, decision_note = left(btrim(coalesce(p_note, '')), 500)
   where id = p_request and status = 'pending'
  returning * into result;
  if result.id is null then
    raise exception 'That request was already decided or doesn’t exist.' using errcode = '22023';
  end if;
  if p_approve then
    perform public.set_verified_internal(result.user_id, true, result.category);
  end if;
  insert into public.verification_audit (admin_id, user_id, request_id, action, category, note)
  values (me, result.user_id, result.id, case when p_approve then 'approved' else 'rejected' end, result.category, result.decision_note);
  return result;
end;
$$;

-- Admin: grant or revoke directly (e.g. by @username).
create or replace function public.admin_set_verified(p_user uuid, p_verified boolean, p_category text default null, p_note text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if not public.is_admin() then
    raise exception 'Only admins can change verification.' using errcode = '42501';
  end if;
  if p_verified and (p_category is null or p_category not in ('creator', 'business', 'public_figure', 'organization')) then
    raise exception 'Choose a category.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'That account doesn’t exist.' using errcode = 'P0002';
  end if;
  perform public.set_verified_internal(p_user, p_verified, p_category);
  insert into public.verification_audit (admin_id, user_id, action, category, note)
  values (me, p_user, case when p_verified then 'granted' else 'revoked' end, p_category, left(btrim(coalesce(p_note, '')), 500));
end;
$$;

-- Admin: the review queue and the decision log, with names.
create or replace function public.admin_verification_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can review verification.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'pending', (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', r.id, 'user_id', p.id, 'handle', p.handle, 'display_name', p.display_name, 'avatar_url', p.avatar_url,
                  'category', r.category, 'details', r.details, 'links', r.links, 'created_at', r.created_at,
                  'followers', (select count(*) from public.follows f where f.following_id = p.id and f.status = 'accepted'),
                  'posts', (select count(*) from public.posts x where x.author_id = p.id)) order by r.created_at), '[]'::jsonb)
                  from public.verification_requests r join public.profiles p on p.id = r.user_id where r.status = 'pending'),
    'verified', (select coalesce(jsonb_agg(jsonb_build_object(
                  'user_id', p.id, 'handle', p.handle, 'display_name', p.display_name, 'avatar_url', p.avatar_url,
                  'category', p.verified_category, 'verified_at', p.verified_at) order by p.verified_at desc), '[]'::jsonb)
                  from public.profiles p where p.is_verified),
    'log', (select coalesce(jsonb_agg(t order by t.created_at desc), '[]'::jsonb) from (
              select a.created_at, a.action, a.category, a.note, u.handle as user_handle, ad.handle as admin_handle
                from public.verification_audit a
                join public.profiles u on u.id = a.user_id
                left join public.profiles ad on ad.id = a.admin_id
               order by a.created_at desc limit 30) t)
  );
end;
$$;

revoke execute on function public.request_verification(text, text, text) from public, anon;
revoke execute on function public.admin_decide_verification(uuid, boolean, text) from public, anon;
revoke execute on function public.admin_set_verified(uuid, boolean, text, text) from public, anon;
revoke execute on function public.admin_verification_overview() from public, anon;
grant execute on function public.request_verification(text, text, text), public.admin_decide_verification(uuid, boolean, text),
  public.admin_set_verified(uuid, boolean, text, text), public.admin_verification_overview() to authenticated;

-- Chats show the tick too: the inbox now returns other_verified.
drop function if exists public.list_conversations();
create function public.list_conversations()
returns table (
  conversation_id uuid, other_id uuid, other_handle text, other_name text, other_avatar text,
  last_body text, last_sender uuid, last_has_image boolean, last_deleted boolean, last_at timestamptz,
  unread integer, muted boolean, blocked_by_me boolean, other_last_read timestamptz, other_verified boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, o.id, o.handle, o.display_name, o.avatar_url,
         lm.body, lm.sender_id, lm.image_path is not null, lm.deleted_at is not null,
         coalesce(lm.created_at, c.created_at),
         (select count(*)::int from public.messages x
           where x.conversation_id = c.id and x.sender_id <> me.user_id and x.deleted_at is null
             and x.created_at > me.last_read_at
             and (me.cleared_at is null or x.created_at > me.cleared_at)
             and not exists (select 1 from public.message_hidden h where h.message_id = x.id and h.user_id = me.user_id)),
         me.muted,
         exists (select 1 from public.blocks b where b.blocker_id = me.user_id and b.blocked_id = o.id),
         (select r.seen_up_to from public.read_receipts r where r.conversation_id = c.id and r.user_id = o.id),
         o.is_verified
    from public.conversation_members me
    join public.conversations c on c.id = me.conversation_id
    join public.conversation_members om on om.conversation_id = c.id and om.user_id <> me.user_id
    join public.profiles o on o.id = om.user_id
    left join lateral (
      select m.* from public.messages m
       where m.conversation_id = c.id and (me.cleared_at is null or m.created_at > me.cleared_at)
         and not exists (select 1 from public.message_hidden h where h.message_id = m.id and h.user_id = me.user_id)
       order by m.created_at desc limit 1
    ) lm on true
   where me.user_id = (select auth.uid())
     and (lm.id is not null or (c.created_by = me.user_id and me.cleared_at is null))
   order by coalesce(lm.created_at, c.created_at) desc;
$$;
revoke execute on function public.list_conversations() from public, anon;
grant execute on function public.list_conversations() to authenticated;



-- -----------------------------------------------------------------------------
-- 12. Stories (same as upgrade-stories.sql)
-- -----------------------------------------------------------------------------
do $$
begin
  if to_regclass('public.blocks') is null then
    raise exception 'Run supabase/upgrade-messages.sql first, then this file.';
  end if;
end $$;

-- One row per story. Text, emoji, stickers and interactive stickers live in "elements"
-- (centre x/y as 0–1 fractions of the 9:16 canvas, scale, rotation), so they line up on every screen.
create table if not exists public.stories (
  id          uuid primary key default gen_random_uuid(),
  author_id   uuid not null references public.profiles (id) on delete cascade,
  kind        text not null check (kind in ('photo', 'video', 'text')),
  media_path  text,
  background  text not null default '#111111' check (background ~ '^#[0-9a-fA-F]{6}$'),
  layout      jsonb not null default '{}'::jsonb,
  elements    jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default (now() + interval '24 hours'),
  constraint stories_media_matches_kind check ((kind = 'text') = (media_path is null)),
  constraint stories_elements_shape check (jsonb_typeof(elements) = 'array' and jsonb_array_length(elements) <= 40),
  constraint stories_layout_shape check (jsonb_typeof(layout) = 'object'),
  constraint stories_size_limit check (pg_column_size(elements) + pg_column_size(layout) < 60000)
);
create index if not exists stories_author_active_idx on public.stories (author_id, expires_at desc);
create index if not exists stories_expires_idx on public.stories (expires_at);

-- Times are set by the database (a story always lasts exactly 24 hours); max 30 stories a day.
create or replace function public.stories_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.created_at := now();
  new.expires_at := now() + interval '24 hours';
  if (select count(*) from public.stories where author_id = new.author_id and created_at > now() - interval '1 day') >= 30 then
    raise exception 'You’ve posted a lot of stories today. Try again tomorrow.' using errcode = '53400';
  end if;
  if new.media_path is not null and split_part(new.media_path, '/', 1) <> new.author_id::text then
    raise exception 'That file doesn’t belong to you.' using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists stories_before_insert on public.stories;
create trigger stories_before_insert before insert on public.stories for each row execute function public.stories_before_insert();

-- Who can see a story: its author, or anyone who may see the author's posts, while it hasn't expired.
create or replace function public.can_see_story(p_story uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.stories s
     where s.id = p_story and s.expires_at > now()
       and (s.author_id = (select auth.uid())
            or (public.can_view_author(s.author_id) and not public.is_blocked_between((select auth.uid()), s.author_id)))
  );
$$;

alter table public.stories enable row level security;
drop policy if exists "See active stories you're allowed to" on public.stories;
create policy "See active stories you're allowed to" on public.stories for select to anon, authenticated
  using (expires_at > now() and (author_id = (select auth.uid())
         or (public.can_view_author(author_id) and not public.is_blocked_between((select auth.uid()), author_id))));
drop policy if exists "Post your own stories" on public.stories;
create policy "Post your own stories" on public.stories for insert to authenticated with check (author_id = (select auth.uid()));
drop policy if exists "Delete your own stories" on public.stories;
create policy "Delete your own stories" on public.stories for delete to authenticated using (author_id = (select auth.uid()));
revoke update on public.stories from anon, authenticated;

-- Views (one per person per story), reactions, poll votes, question answers
create table if not exists public.story_views (
  story_id  uuid not null references public.stories (id) on delete cascade,
  viewer_id uuid not null references public.profiles (id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (story_id, viewer_id)
);
create table if not exists public.story_reactions (
  story_id   uuid not null references public.stories (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  emoji      text not null check (emoji in ('❤️', '😂', '😮', '😢', '🔥', '👏')),
  created_at timestamptz not null default now(),
  primary key (story_id, user_id)
);
create table if not exists public.story_poll_votes (
  story_id   uuid not null references public.stories (id) on delete cascade,
  sticker_id text not null check (char_length(sticker_id) <= 40),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  choice     smallint not null check (choice in (0, 1)),
  created_at timestamptz not null default now(),
  primary key (story_id, sticker_id, user_id)
);
create table if not exists public.story_question_responses (
  id         uuid primary key default gen_random_uuid(),
  story_id   uuid not null references public.stories (id) on delete cascade,
  sticker_id text not null check (char_length(sticker_id) <= 40),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  body       text not null check (char_length(btrim(body)) between 1 and 300),
  created_at timestamptz not null default now()
);
create index if not exists story_question_responses_story_idx on public.story_question_responses (story_id, created_at);

create or replace function public.is_story_owner(p_story uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.stories where id = p_story and author_id = (select auth.uid()));
$$;

alter table public.story_views enable row level security;
alter table public.story_reactions enable row level security;
alter table public.story_poll_votes enable row level security;
alter table public.story_question_responses enable row level security;
drop policy if exists "Own views or your story's viewers" on public.story_views;
create policy "Own views or your story's viewers" on public.story_views for select to authenticated
  using (viewer_id = (select auth.uid()) or public.is_story_owner(story_id));
drop policy if exists "Own reaction or your story's reactions" on public.story_reactions;
create policy "Own reaction or your story's reactions" on public.story_reactions for select to authenticated
  using (user_id = (select auth.uid()) or public.is_story_owner(story_id));
drop policy if exists "Own votes" on public.story_poll_votes;
create policy "Own votes" on public.story_poll_votes for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "Own answers or your story's answers" on public.story_question_responses;
create policy "Own answers or your story's answers" on public.story_question_responses for select to authenticated
  using (user_id = (select auth.uid()) or public.is_story_owner(story_id));
revoke all on public.story_views, public.story_reactions, public.story_poll_votes, public.story_question_responses from anon;
revoke insert, update, delete on public.story_views, public.story_reactions, public.story_poll_votes, public.story_question_responses from authenticated;
grant select on public.story_views, public.story_reactions, public.story_poll_votes, public.story_question_responses to authenticated;
grant select on public.stories to anon, authenticated;
grant insert, delete on public.stories to authenticated;

create or replace function public.record_story_view(p_story uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not public.can_see_story(p_story) or public.is_story_owner(p_story) then
    return;
  end if;
  insert into public.story_views (story_id, viewer_id) values (p_story, (select auth.uid())) on conflict do nothing;
end;
$$;

create or replace function public.react_to_story(p_story uuid, p_emoji text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.can_see_story(p_story) or public.is_story_owner(p_story) then
    raise exception 'This story isn’t available.' using errcode = '42501';
  end if;
  insert into public.story_reactions (story_id, user_id, emoji) values (p_story, (select auth.uid()), p_emoji)
  on conflict (story_id, user_id) do update set emoji = excluded.emoji, created_at = now();
end;
$$;

create or replace function public.story_has_sticker(p_story uuid, p_sticker text, p_type text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.stories s, jsonb_array_elements(s.elements) e
     where s.id = p_story and e ->> 'id' = p_sticker and e ->> 'type' = p_type
  );
$$;

create or replace function public.vote_story_poll(p_story uuid, p_sticker text, p_choice integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.can_see_story(p_story) then
    raise exception 'This story isn’t available.' using errcode = '42501';
  end if;
  if not public.story_has_sticker(p_story, p_sticker, 'poll') then
    raise exception 'That poll doesn’t exist.' using errcode = '22023';
  end if;
  insert into public.story_poll_votes (story_id, sticker_id, user_id, choice) values (p_story, p_sticker, (select auth.uid()), p_choice)
  on conflict (story_id, sticker_id, user_id) do nothing;
  return public.story_poll_results(p_story);
end;
$$;

-- { "<sticker id>": { "counts": [a, b], "mine": 0|1|null } } for everyone who can see the story.
create or replace function public.story_poll_results(p_story uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when not public.can_see_story(p_story) then '{}'::jsonb else coalesce((
    select jsonb_object_agg(e ->> 'id', jsonb_build_object(
             'counts', jsonb_build_array(
               (select count(*) from public.story_poll_votes v where v.story_id = p_story and v.sticker_id = e ->> 'id' and v.choice = 0),
               (select count(*) from public.story_poll_votes v where v.story_id = p_story and v.sticker_id = e ->> 'id' and v.choice = 1)),
             'mine', (select v.choice from public.story_poll_votes v where v.story_id = p_story and v.sticker_id = e ->> 'id' and v.user_id = (select auth.uid()))))
      from public.stories s, jsonb_array_elements(s.elements) e
     where s.id = p_story and e ->> 'type' = 'poll'), '{}'::jsonb) end;
$$;

create or replace function public.answer_story_question(p_story uuid, p_sticker text, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.can_see_story(p_story) or public.is_story_owner(p_story) then
    raise exception 'This story isn’t available.' using errcode = '42501';
  end if;
  if not public.story_has_sticker(p_story, p_sticker, 'question') then
    raise exception 'That question doesn’t exist.' using errcode = '22023';
  end if;
  if (select count(*) from public.story_question_responses where story_id = p_story and user_id = (select auth.uid())) >= 5 then
    raise exception 'You’ve answered this story a few times already.' using errcode = '53400';
  end if;
  insert into public.story_question_responses (story_id, sticker_id, user_id, body)
  values (p_story, p_sticker, (select auth.uid()), left(btrim(p_body), 300));
end;
$$;

-- Owner only: who viewed, their reaction, and answers to question stickers.
create or replace function public.story_insights(p_story uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_story_owner(p_story) then
    raise exception 'Only the person who posted this story can see its viewers.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'viewers', (select coalesce(jsonb_agg(jsonb_build_object(
                  'handle', p.handle, 'display_name', p.display_name, 'avatar_url', p.avatar_url, 'is_verified', p.is_verified,
                  'viewed_at', v.viewed_at,
                  'reaction', (select r.emoji from public.story_reactions r where r.story_id = p_story and r.user_id = v.viewer_id))
                  order by v.viewed_at desc), '[]'::jsonb)
                  from public.story_views v join public.profiles p on p.id = v.viewer_id where v.story_id = p_story),
    'answers', (select coalesce(jsonb_agg(jsonb_build_object('handle', p.handle, 'is_verified', p.is_verified, 'body', q.body, 'created_at', q.created_at)
                  order by q.created_at desc), '[]'::jsonb)
                  from public.story_question_responses q join public.profiles p on p.id = q.user_id where q.story_id = p_story)
  );
end;
$$;

-- The row on Home: you first, then people you follow with active stories (unseen first).
create or replace function public.list_story_rings()
returns table (author_id uuid, handle text, display_name text, avatar_url text, is_verified boolean, story_count integer, latest_at timestamptz, has_unseen boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.handle, p.display_name, p.avatar_url, p.is_verified, count(s.id)::int, max(s.created_at),
         bool_or(not exists (select 1 from public.story_views v where v.story_id = s.id and v.viewer_id = (select auth.uid())))
           and p.id <> (select auth.uid())
    from public.stories s
    join public.profiles p on p.id = s.author_id
   where s.expires_at > now()
     and (s.author_id = (select auth.uid())
          or (exists (select 1 from public.follows f where f.follower_id = (select auth.uid()) and f.following_id = s.author_id and f.status = 'accepted')
              and not public.is_blocked_between((select auth.uid()), s.author_id)
              and p.deactivated_at is null))
   group by p.id
   order by (p.id = (select auth.uid())) desc,
            bool_or(not exists (select 1 from public.story_views v where v.story_id = s.id and v.viewer_id = (select auth.uid()))) desc,
            max(s.created_at) desc;
$$;

revoke execute on function public.record_story_view(uuid), public.react_to_story(uuid, text), public.vote_story_poll(uuid, text, integer),
  public.answer_story_question(uuid, text, text), public.story_insights(uuid), public.list_story_rings() from public, anon;
grant execute on function public.record_story_view(uuid), public.react_to_story(uuid, text), public.vote_story_poll(uuid, text, integer),
  public.answer_story_question(uuid, text, text), public.story_insights(uuid), public.list_story_rings(),
  public.story_poll_results(uuid), public.can_see_story(uuid), public.is_story_owner(uuid), public.story_has_sticker(uuid, text, text) to authenticated;

-- Private storage: "<your id>/<file>". A file can only be opened while its story is active and visible to you.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('stories', 'stories', false, 52428800, array['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.can_see_story_file(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select split_part(p_name, '/', 1) = (select auth.uid())::text
      or exists (select 1 from public.stories s where s.media_path = p_name and public.can_see_story(s.id));
$$;
grant execute on function public.can_see_story_file(text) to authenticated;

drop policy if exists "Upload your own story files" on storage.objects;
create policy "Upload your own story files" on storage.objects for insert to authenticated
  with check (bucket_id = 'stories' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "See story files you're allowed to" on storage.objects;
create policy "See story files you're allowed to" on storage.objects for select to authenticated
  using (bucket_id = 'stories' and public.can_see_story_file(name));
drop policy if exists "Delete your own story files" on storage.objects;
create policy "Delete your own story files" on storage.objects for delete to authenticated
  using (bucket_id = 'stories' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- -----------------------------------------------------------------------------
-- 13. Admin dashboard v2, data usage, follower lists (same as upgrade-admin-usage-follows.sql)
-- -----------------------------------------------------------------------------
do $$
declare
  missing text[] := '{}';
begin
  if to_regclass('public.blocks') is null then missing := array_append(missing, 'upgrade-messages.sql'); end if;
  if to_regclass('public.handle_changes') is null then missing := array_append(missing, 'upgrade-usernames-reels.sql'); end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'profiles' and column_name = 'is_verified') then
    missing := array_append(missing, 'upgrade-verification.sql');
  end if;
  if array_length(missing, 1) > 0 then
    raise exception 'Run these SQL files first, in this order: %', array_to_string(missing, ', ');
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 0. Pieces from the earlier moderation + dashboard updates, created here if they
--    are missing (identical to upgrade-moderation.sql / upgrade-admin-dashboard.sql,
--    safe to repeat). Without them /admin can't tell who is an admin.
-- -----------------------------------------------------------------------------
create table if not exists public.admins (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.reports (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.posts (id) on delete cascade,
  reporter_id uuid not null,
  reason      text not null check (reason in ('spam', 'harassment', 'hate', 'nudity', 'violence', 'copyright', 'privacy', 'other')),
  details     text not null default '' check (char_length(details) <= 500),
  status      text not null default 'open' check (status in ('open', 'dismissed')),
  created_at  timestamptz not null default now(),
  resolved_at timestamptz,
  constraint reports_reporter_id_fkey foreign key (reporter_id) references public.profiles (id) on delete cascade,
  unique (post_id, reporter_id)
);
create index if not exists reports_open_idx on public.reports (status, created_at desc);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;

create or replace function public.can_view_author(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select target = (select auth.uid())
      or public.is_admin()
      or exists (
           select 1 from public.profiles pr
           where pr.id = target
             and pr.deactivated_at is null
             and (
                  not pr.is_private
               or exists (
                    select 1 from public.follows f
                    where f.following_id = target
                      and f.follower_id = (select auth.uid())
                      and f.status = 'accepted')));
$$;

alter table public.admins  enable row level security;
alter table public.reports enable row level security;

drop policy if exists "People delete their own posts" on public.posts;
drop policy if exists "People delete their own posts; admins delete any" on public.posts;
create policy "People delete their own posts; admins delete any"
  on public.posts for delete to authenticated using (author_id = (select auth.uid()) or public.is_admin());

drop policy if exists "Authors and post owners delete replies" on public.comments;
create policy "Authors and post owners delete replies"
  on public.comments for delete to authenticated
  using (author_id = (select auth.uid())
         or public.is_admin()
         or exists (select 1 from public.posts p where p.id = post_id and p.author_id = (select auth.uid())));

drop policy if exists "People report posts they can see" on public.reports;
create policy "People report posts they can see"
  on public.reports for insert to authenticated
  with check (reporter_id = (select auth.uid())
              and status = 'open'
              and exists (select 1 from public.posts p where p.id = post_id and p.author_id <> (select auth.uid())));
drop policy if exists "Reporters see their reports; admins see all" on public.reports;
create policy "Reporters see their reports; admins see all"
  on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()) or public.is_admin());
drop policy if exists "Admins resolve reports" on public.reports;
create policy "Admins resolve reports"
  on public.reports for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "People delete their own post files" on storage.objects;
drop policy if exists "People delete their own post files; admins delete any" on storage.objects;
create policy "People delete their own post files; admins delete any"
  on storage.objects for delete to authenticated
  using (bucket_id = 'post-media'
         and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_admin()));

grant select, insert, update, delete on public.reports to authenticated;
revoke all on public.admins from anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;

create table if not exists public.page_views (
  visitor_id uuid not null,
  page       text not null check (page in ('home', 'login', 'signup', 'verify', 'reset', 'profile', 'my_profile',
                                           'post', 'settings', 'notifications', 'guidelines', 'other')),
  day        date not null default ((now() at time zone 'utc')::date),
  user_id    uuid references public.profiles (id) on delete set null,
  source     text not null default 'direct' check (source ~ '^[a-z0-9.-]{1,80}$'),
  device     text not null default 'desktop' check (device in ('mobile', 'tablet', 'desktop')),
  created_at timestamptz not null default now(),
  primary key (visitor_id, page, day)
);
create index if not exists page_views_created_idx on public.page_views (created_at);
alter table public.page_views enable row level security; -- no policies: only the functions below use it
revoke all on public.page_views from anon, authenticated;

-- Visitor numbers for the dashboard.
create or replace function public.admin_traffic(p_tz text default 'UTC')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  tz         text := p_tz;
  day_start  timestamptz;
  week_start timestamptz := now() - interval '7 days';
begin
  if not public.is_admin() then
    raise exception 'Only admins can open the dashboard.' using errcode = '42501';
  end if;
  if tz is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = tz) then
    tz := 'UTC';
  end if;
  day_start := date_trunc('day', now() at time zone tz) at time zone tz;

  return jsonb_build_object(
    'visitors_today', (select count(distinct visitor_id) from public.page_views where created_at >= day_start),
    'visitors_7d',    (select count(distinct visitor_id) from public.page_views where created_at >= week_start),
    'visits_today',   (select count(*) from public.page_views where created_at >= day_start),
    'visits_7d',      (select count(*) from public.page_views where created_at >= week_start),
    'signed_in_7d',   (select count(distinct user_id) from public.page_views where created_at >= week_start and user_id is not null),
    'tracking_since', (select min(created_at) from public.page_views),
    'visitors_by_day', (select jsonb_agg(jsonb_build_object('day', d.day, 'count', (
                                 select count(distinct v.visitor_id) from public.page_views v
                                  where (v.created_at at time zone tz)::date = d.day))
                               order by d.day)
                          from (select generate_series((now() at time zone tz)::date - 13, (now() at time zone tz)::date, interval '1 day')::date as day) d),
    'top_pages',  (select coalesce(jsonb_agg(jsonb_build_object('name', page, 'count', n) order by n desc), '[]'::jsonb)
                     from (select page, count(*) as n from public.page_views where created_at >= week_start
                            group by page order by n desc limit 8) t),
    'sources',    (select coalesce(jsonb_agg(jsonb_build_object('name', source, 'count', n) order by n desc), '[]'::jsonb)
                     from (select source, count(distinct visitor_id) as n from public.page_views where created_at >= week_start
                            group by source order by n desc limit 6) t),
    'devices',    (select coalesce(jsonb_object_agg(device, n), '{}'::jsonb)
                     from (select device, count(distinct visitor_id) as n from public.page_views where created_at >= week_start
                            group by device) t)
  );
end;
$$;
revoke execute on function public.admin_traffic(text) from public, anon;
grant execute on function public.admin_traffic(text) to authenticated;

-- If nobody is an admin yet, the first account (the site owner) becomes the admin.
insert into public.admins (user_id)
select p.id from public.profiles p
 where not exists (select 1 from public.admins)
 order by p.created_at
 limit 1
on conflict do nothing;


-- -----------------------------------------------------------------------------
-- Visitor counts: also count Explore, Reels, Messages and Stories pages.
-- -----------------------------------------------------------------------------
alter table public.page_views drop constraint if exists page_views_page_check;
alter table public.page_views add constraint page_views_page_check
  check (page in ('home', 'login', 'signup', 'verify', 'reset', 'profile', 'my_profile', 'post', 'settings',
                  'notifications', 'guidelines', 'explore', 'reels', 'messages', 'story', 'other'));

create or replace function public.track_view(
  p_visitor uuid, p_page text, p_source text default 'direct', p_device text default 'desktop'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_visitor is null or p_page is null then
    return;
  end if;
  if p_page not in ('home', 'login', 'signup', 'verify', 'reset', 'profile', 'my_profile', 'post', 'settings',
                    'notifications', 'guidelines', 'explore', 'reels', 'messages', 'story', 'other') then
    p_page := 'other';
  end if;
  if p_device is null or p_device not in ('mobile', 'tablet', 'desktop') then
    p_device := 'desktop';
  end if;
  p_source := lower(coalesce(nullif(btrim(p_source), ''), 'direct'));
  if p_source !~ '^[a-z0-9.-]{1,80}$' then
    p_source := 'other';
  end if;
  if (select count(*) from public.page_views where created_at >= now() - interval '1 day') >= 20000 then
    return;
  end if;
  insert into public.page_views (visitor_id, page, user_id, source, device)
  values (p_visitor, p_page, (select auth.uid()), p_source, p_device)
  on conflict do nothing;
  if random() < 0.01 then
    delete from public.page_views where created_at < now() - interval '400 days';
  end if;
end;
$$;
revoke execute on function public.track_view(uuid, text, text, text) from public;
grant execute on function public.track_view(uuid, text, text, text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Dashboard key numbers (now counts files in every bucket: posts, avatars, chat, stories).
-- -----------------------------------------------------------------------------
-- Key numbers + 14-day charts. p_tz is the viewer's time zone, so "today" means your today.
create or replace function public.admin_stats(p_tz text default 'UTC')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  tz            text := p_tz;
  day_start     timestamptz;
  storage_bytes bigint;
begin
  if not public.is_admin() then
    raise exception 'Only admins can open the dashboard.' using errcode = '42501';
  end if;
  if tz is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = tz) then
    tz := 'UTC';
  end if;
  day_start := date_trunc('day', now() at time zone tz) at time zone tz;

  -- File storage used (all buckets: posts, avatars, chat photos, stories). Never let this break the dashboard.
  begin
    select coalesce(sum((o.metadata ->> 'size')::bigint), 0) into storage_bytes
      from storage.objects o;
  exception when others then
    storage_bytes := null;
  end;

  return jsonb_build_object(
    'storage_bytes',  storage_bytes,
    'saves_total',    (select count(*) from public.bookmarks),
    'votes_total',    (select count(*) from public.poll_votes),
    'follows_total',  (select count(*) from public.follows where status = 'accepted'),
    'requests_pending', (select count(*) from public.follows where status = 'pending'),
    'top_posts',      (select coalesce(jsonb_agg(t), '[]'::jsonb) from (
                         select p.id, p.type, left(p.body, 90) as body, a.handle, a.display_name,
                                p.like_count as likes, p.comment_count as replies
                           from public.posts p join public.profiles a on a.id = p.author_id
                          where p.created_at >= now() - interval '30 days'
                          order by p.like_count + 2 * p.comment_count desc, p.created_at desc
                          limit 5) t),
    'active_members', (select coalesce(jsonb_agg(t), '[]'::jsonb) from (
                         select a.handle, a.display_name, a.avatar_url, count(*) as posts
                           from public.posts p join public.profiles a on a.id = p.author_id
                          where p.created_at >= now() - interval '30 days'
                          group by a.id
                          order by posts desc, a.handle
                          limit 5) t),
    'timezone',       tz,
    'users_total',    (select count(*) from auth.users),
    'users_today',    (select count(*) from auth.users where created_at >= day_start),
    'users_7d',       (select count(*) from auth.users where created_at >= now() - interval '7 days'),
    'active_7d',      (select count(*) from auth.users where last_sign_in_at >= now() - interval '7 days'),
    'logins_today',   (select count(*) from auth.users where last_sign_in_at >= day_start),
    'google_users',   (select count(*) from auth.users where coalesce(raw_app_meta_data -> 'providers', '[]'::jsonb) ? 'google'),
    'email_users',    (select count(*) from auth.users where coalesce(raw_app_meta_data -> 'providers', '[]'::jsonb) ? 'email'),
    'unconfirmed',    (select count(*) from auth.users where email_confirmed_at is null),
    'paused',         (select count(*) from public.profiles where deactivated_at is not null),
    'posts_total',    (select count(*) from public.posts),
    'posts_today',    (select count(*) from public.posts where created_at >= day_start),
    'posts_by_type',  (select coalesce(jsonb_object_agg(type, n), '{}'::jsonb)
                         from (select type, count(*) as n from public.posts group by type) t),
    'comments_total', (select count(*) from public.comments),
    'likes_total',    (select count(*) from public.post_likes),
    'reports_open',   (select count(*) from public.reports where status = 'open'),
    'signups_by_day', (select jsonb_agg(jsonb_build_object('day', d.day, 'count', (
                                select count(*) from auth.users u where (u.created_at at time zone tz)::date = d.day))
                              order by d.day)
                         from (select generate_series((now() at time zone tz)::date - 13, (now() at time zone tz)::date, interval '1 day')::date as day) d),
    'posts_by_day',   (select jsonb_agg(jsonb_build_object('day', d.day, 'count', (
                                select count(*) from public.posts p where (p.created_at at time zone tz)::date = d.day))
                              order by d.day)
                         from (select generate_series((now() at time zone tz)::date - 13, (now() at time zone tz)::date, interval '1 day')::date as day) d)
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Activity = something a signed-in person actually did: opened a page, posted,
-- replied, liked, sent a message, shared or watched a story. (Internal helper.)
-- -----------------------------------------------------------------------------
create or replace function public.admin_activity_events(p_from timestamptz, p_to timestamptz)
returns table (user_id uuid, at timestamptz)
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
  return query select v.user_id, v.created_at from public.page_views v
                where v.user_id is not null and v.created_at >= p_from and v.created_at < p_to;
  return query select p.author_id, p.created_at from public.posts p where p.created_at >= p_from and p.created_at < p_to;
  return query select c.author_id, c.created_at from public.comments c where c.created_at >= p_from and c.created_at < p_to;
  return query select l.user_id, l.created_at from public.post_likes l where l.created_at >= p_from and l.created_at < p_to;
  if to_regclass('public.messages') is not null then
    return query select m.sender_id, m.created_at from public.messages m where m.created_at >= p_from and m.created_at < p_to;
  end if;
  if to_regclass('public.stories') is not null then
    return query select s.author_id, s.created_at from public.stories s where s.created_at >= p_from and s.created_at < p_to;
    return query select sv.viewer_id, sv.viewed_at from public.story_views sv where sv.viewed_at >= p_from and sv.viewed_at < p_to;
  end if;
end;
$$;
revoke execute on function public.admin_activity_events(timestamptz, timestamptz) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Dashboard numbers for a date range (p_from..p_to, both days included, in p_tz).
-- -----------------------------------------------------------------------------
create or replace function public.admin_analytics(p_from date default null, p_to date default null, p_tz text default 'UTC')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  tz          text := p_tz;
  today       date;
  d_from      date;
  d_to        date;
  swap        date;
  t_from      timestamptz;
  t_to        timestamptz;
  day_start   timestamptz;
  has_msgs    boolean := to_regclass('public.messages') is not null;
  has_stories boolean := to_regclass('public.stories') is not null;
  has_verify  boolean := to_regclass('public.verification_requests') is not null;
  base        jsonb;
  series      jsonb;
  msg_series  jsonb := null;
  story_series jsonb := null;
  storage_series jsonb := null;
  extra       jsonb := '{}'::jsonb;
  recent      jsonb;
  more_recent jsonb := '[]'::jsonb;
begin
  if not public.is_admin() then
    raise exception 'Only admins can open the dashboard.' using errcode = '42501';
  end if;
  if tz is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = tz) then
    tz := 'UTC';
  end if;
  today := (now() at time zone tz)::date;
  d_to := least(coalesce(p_to, today), today);
  d_from := coalesce(p_from, d_to - 6);
  if d_from > d_to then
    swap := d_from; d_from := d_to; d_to := swap;
  end if;
  if d_to - d_from > 365 then
    d_from := d_to - 365;
  end if;
  t_from := d_from::timestamp at time zone tz;
  t_to := (d_to + 1)::timestamp at time zone tz;
  day_start := today::timestamp at time zone tz;

  -- One list of (person, day) activity covering the range plus 29 days before it (for 30-day active users).
  with ev as materialized (
    select e.user_id, (e.at at time zone tz)::date as d
      from public.admin_activity_events(t_from - interval '29 days', t_to) e
     group by 1, 2
  ),
  days as (
    select generate_series(d_from, d_to, interval '1 day')::date as day
  )
  select jsonb_build_object(
    'series', (select jsonb_agg(jsonb_build_object(
                  'day', g.day,
                  'new_users', (select count(*) from auth.users u where (u.created_at at time zone tz)::date = g.day),
                  'active', (select count(distinct ev.user_id) from ev where ev.d = g.day),
                  'wau', (select count(distinct ev.user_id) from ev where ev.d between g.day - 6 and g.day),
                  'mau', (select count(distinct ev.user_id) from ev where ev.d between g.day - 29 and g.day),
                  'posts', (select count(*) from public.posts p where p.type <> 'reel' and (p.created_at at time zone tz)::date = g.day),
                  'reels', (select count(*) from public.posts p where p.type = 'reel' and (p.created_at at time zone tz)::date = g.day),
                  'comments', (select count(*) from public.comments c where (c.created_at at time zone tz)::date = g.day),
                  'likes', (select count(*) from public.post_likes l where (l.created_at at time zone tz)::date = g.day)
                ) order by g.day) from days g),
    'range_active', (select count(distinct ev.user_id) from ev where ev.d between d_from and d_to)
  ) into series;

  base := jsonb_build_object(
    'timezone', tz,
    'from', d_from,
    'to', d_to,
    'tracking_since', (select min(v.created_at) from public.page_views v),
    'totals', jsonb_build_object(
      'users', (select count(*) from auth.users),
      'signups_today', (select count(*) from auth.users where created_at >= day_start),
      'posts', (select count(*) from public.posts where type <> 'reel'),
      'reels', (select count(*) from public.posts where type = 'reel'),
      'comments', (select count(*) from public.comments),
      'likes', (select count(*) from public.post_likes),
      'saves', (select count(*) from public.bookmarks),
      'follows', (select count(*) from public.follows where status = 'accepted'),
      'follow_requests', (select count(*) from public.follows where status = 'pending'),
      'reports', (select count(*) from public.reports),
      'reports_open', (select count(distinct post_id) from public.reports where status = 'open'),
      'paused', (select count(*) from public.profiles where deactivated_at is not null)
    ),
    'active', jsonb_build_object(
      'today', (select count(distinct e.user_id) from public.admin_activity_events(day_start, now() + interval '1 minute') e),
      'd7', (select count(distinct e.user_id) from public.admin_activity_events(now() - interval '7 days', now() + interval '1 minute') e),
      'd30', (select count(distinct e.user_id) from public.admin_activity_events(now() - interval '30 days', now() + interval '1 minute') e)
    ),
    'range', jsonb_build_object(
      'new_users', (select count(*) from auth.users where created_at >= t_from and created_at < t_to),
      'posts', (select count(*) from public.posts where type <> 'reel' and created_at >= t_from and created_at < t_to),
      'reels', (select count(*) from public.posts where type = 'reel' and created_at >= t_from and created_at < t_to),
      'comments', (select count(*) from public.comments where created_at >= t_from and created_at < t_to),
      'likes', (select count(*) from public.post_likes where created_at >= t_from and created_at < t_to),
      'active', series -> 'range_active'
    ),
    'top_posts', (select coalesce(jsonb_agg(t), '[]'::jsonb) from (
                    select p.id, p.type, left(p.body, 90) as body, a.handle, a.display_name, a.is_verified,
                           p.like_count as likes, p.comment_count as replies, p.created_at
                      from public.posts p join public.profiles a on a.id = p.author_id
                     where p.created_at >= t_from and p.created_at < t_to
                     order by p.like_count + 2 * p.comment_count desc, p.created_at desc
                     limit 5) t)
  );

  if has_msgs then
    execute $q$
      select jsonb_build_object(
        'messages', (select count(*) from public.messages),
        'messages_with_photos', (select count(*) from public.messages where image_path is not null),
        'conversations', (select count(*) from public.conversations),
        'messages_range', (select count(*) from public.messages where created_at >= $1 and created_at < $2),
        'chatters_range', (select count(distinct sender_id) from public.messages where created_at >= $1 and created_at < $2))
    $q$ into extra using t_from, t_to;
    execute $q$
      select jsonb_agg(jsonb_build_object('day', g.day, 'count',
               (select count(*) from public.messages m where (m.created_at at time zone $3)::date = g.day)) order by g.day)
        from (select generate_series($1::date, $2::date, interval '1 day')::date as day) g
    $q$ into msg_series using d_from, d_to, tz;
  end if;

  if has_stories then
    execute $q$
      select $3 || jsonb_build_object(
        'stories', (select count(*) from public.stories),
        'stories_active', (select count(*) from public.stories where expires_at > now()),
        'stories_range', (select count(*) from public.stories where created_at >= $1 and created_at < $2))
    $q$ into extra using t_from, t_to, extra;
    execute $q$
      select jsonb_agg(jsonb_build_object('day', g.day, 'count',
               (select count(*) from public.stories s where (s.created_at at time zone $3)::date = g.day)) order by g.day)
        from (select generate_series($1::date, $2::date, interval '1 day')::date as day) g
    $q$ into story_series using d_from, d_to, tz;
  end if;

  if has_verify then
    execute $q$ select $1 || jsonb_build_object('verification_pending',
                  (select count(*) from public.verification_requests where status = 'pending')) $q$
      into extra using extra;
    execute $q$
      select coalesce(jsonb_agg(jsonb_build_object('kind', 'verification', 'at', r.created_at, 'handle', p.handle,
                                                   'is_verified', p.is_verified, 'detail', r.category)), '[]'::jsonb)
        from (select * from public.verification_requests order by created_at desc limit 5) r
        join public.profiles p on p.id = r.user_id
    $q$ into more_recent;
  end if;

  -- Files uploaded per day (files that are still stored).
  begin
    select jsonb_agg(jsonb_build_object('day', g.day, 'bytes', coalesce((
             select sum((o.metadata ->> 'size')::bigint) from storage.objects o
              where (o.created_at at time zone tz)::date = g.day), 0)) order by g.day)
      into storage_series
      from (select generate_series(d_from, d_to, interval '1 day')::date as day) g;
  exception when others then
    storage_series := null;
  end;

  select coalesce(jsonb_agg(x order by (x ->> 'at') desc), '[]'::jsonb) into recent from (
    select x from (
      select jsonb_build_object('kind', 'signup', 'at', p.created_at, 'handle', p.handle, 'is_verified', p.is_verified, 'detail', null) as x
        from public.profiles p order by p.created_at desc limit 6
    ) a
    union all
    select x from (
      select jsonb_build_object('kind', 'post', 'at', p.created_at, 'handle', a.handle, 'is_verified', a.is_verified,
                                'detail', p.type, 'post_id', p.id) as x
        from public.posts p join public.profiles a on a.id = p.author_id order by p.created_at desc limit 6
    ) b
    union all
    select x from (
      select jsonb_build_object('kind', 'report', 'at', r.created_at, 'handle', a.handle, 'is_verified', a.is_verified,
                                'detail', r.reason, 'post_id', r.post_id) as x
        from public.reports r join public.posts p on p.id = r.post_id join public.profiles a on a.id = p.author_id
       where r.status = 'open' order by r.created_at desc limit 6
    ) c
    union all
    select value from jsonb_array_elements(more_recent)
  ) s;

  return base
    || jsonb_build_object('totals', (base -> 'totals') || extra)
    || jsonb_build_object(
         'series', coalesce(series -> 'series', '[]'::jsonb),
         'messages_by_day', msg_series,
         'stories_by_day', story_series,
         'storage_by_day', storage_series,
         'recent', (select coalesce(jsonb_agg(r), '[]'::jsonb) from (select r from jsonb_array_elements(recent) r limit 12) t));
end;
$$;
revoke execute on function public.admin_analytics(date, date, text) from public, anon;
grant execute on function public.admin_analytics(date, date, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Data usage: database size, tables, files per bucket and type, growth history.
-- Bandwidth, realtime and billing quotas are NOT visible from the database;
-- the dashboard links to Supabase's own Usage page for those.
-- -----------------------------------------------------------------------------
create table if not exists public.usage_snapshots (
  day           date primary key,
  db_bytes      bigint not null,
  storage_bytes bigint,
  files         bigint,
  records       bigint,
  recorded_at   timestamptz not null default now()
);
alter table public.usage_snapshots enable row level security; -- no policies: only the functions below use it
revoke all on public.usage_snapshots from anon, authenticated;

-- Saves today's sizes (one row per day, updated in place). Internal: called by admin_usage and the daily job.
create or replace function public.record_usage_snapshot()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  files_n bigint;
  files_bytes bigint;
begin
  begin
    select count(*), coalesce(sum((o.metadata ->> 'size')::bigint), 0) into files_n, files_bytes from storage.objects o;
  exception when others then
    files_n := null; files_bytes := null;
  end;
  insert into public.usage_snapshots (day, db_bytes, storage_bytes, files, records, recorded_at)
  values ((now() at time zone 'utc')::date,
          pg_catalog.pg_database_size(pg_catalog.current_database()),
          files_bytes, files_n,
          (select coalesce(sum(s.n_live_tup), 0) from pg_catalog.pg_stat_user_tables s where s.schemaname = 'public'),
          now())
  on conflict (day) do update
    set db_bytes = excluded.db_bytes, storage_bytes = excluded.storage_bytes, files = excluded.files,
        records = excluded.records, recorded_at = excluded.recorded_at;
end;
$$;
revoke execute on function public.record_usage_snapshot() from public, anon, authenticated;

create or replace function public.admin_usage(p_tz text default 'UTC')
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  tz           text := p_tz;
  storage_info jsonb := null;
  story_info   jsonb := null;
begin
  if not public.is_admin() then
    raise exception 'Only admins can open the dashboard.' using errcode = '42501';
  end if;
  if tz is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = tz) then
    tz := 'UTC';
  end if;

  perform public.record_usage_snapshot();

  -- Files. Never let a storage change break the whole page.
  begin
    select jsonb_build_object(
      'total_bytes', (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects o),
      'total_files', (select count(*) from storage.objects o),
      'buckets', (select coalesce(jsonb_agg(b order by b.bytes desc), '[]'::jsonb) from (
                    select o.bucket_id as bucket, count(*) as files,
                           coalesce(sum((o.metadata ->> 'size')::bigint), 0) as bytes,
                           coalesce(sum((o.metadata ->> 'size')::bigint) filter (where o.created_at >= now() - interval '7 days'), 0) as bytes_7d
                      from storage.objects o group by o.bucket_id) b),
      'kinds', (select coalesce(jsonb_agg(k order by k.bytes desc), '[]'::jsonb) from (
                  select case split_part(coalesce(o.metadata ->> 'mimetype', ''), '/', 1)
                           when 'image' then 'photos' when 'video' then 'videos' when 'audio' then 'audio' else 'other' end as kind,
                         count(*) as files, coalesce(sum((o.metadata ->> 'size')::bigint), 0) as bytes
                    from storage.objects o group by 1) k),
      'uploads_by_day', (select jsonb_agg(jsonb_build_object('day', g.day, 'bytes', coalesce((
                            select sum((o.metadata ->> 'size')::bigint) from storage.objects o
                             where (o.created_at at time zone tz)::date = g.day), 0)) order by g.day)
                           from (select generate_series((now() at time zone tz)::date - 29, (now() at time zone tz)::date, interval '1 day')::date as day) g),
      'top_users', (select coalesce(jsonb_agg(t order by t.bytes desc), '[]'::jsonb) from (
                      select p.handle, p.display_name, p.avatar_url, p.is_verified, count(*) as files, sum(x.size) as bytes
                        from (select case when o.bucket_id = 'chat-media' then (storage.foldername(o.name))[2]
                                          else (storage.foldername(o.name))[1] end as owner_text,
                                     coalesce((o.metadata ->> 'size')::bigint, 0) as size
                                from storage.objects o) x
                        join public.profiles p on p.id::text = x.owner_text
                       group by p.id
                       order by bytes desc
                       limit 5) t)
    ) into storage_info;
  exception when others then
    storage_info := null;
  end;

  if to_regclass('public.stories') is not null then
    begin
      execute $q$
        select jsonb_build_object(
          'expired_rows', (select count(*) from public.stories where expires_at <= now()),
          'expired_files', (select count(*) from storage.objects o join public.stories s on s.media_path = o.name
                             where o.bucket_id = 'stories' and s.expires_at <= now()),
          'expired_bytes', (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects o
                              join public.stories s on s.media_path = o.name
                             where o.bucket_id = 'stories' and s.expires_at <= now()),
          'orphan_files', (select count(*) from storage.objects o
                            where o.bucket_id = 'stories' and o.created_at < now() - interval '1 day'
                              and not exists (select 1 from public.stories s where s.media_path = o.name)),
          'orphan_bytes', (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects o
                            where o.bucket_id = 'stories' and o.created_at < now() - interval '1 day'
                              and not exists (select 1 from public.stories s where s.media_path = o.name)))
      $q$ into story_info;
    exception when others then
      story_info := null;
    end;
  end if;

  return jsonb_build_object(
    'timezone', tz,
    'measured_at', now(),
    'database', jsonb_build_object(
      'bytes', pg_catalog.pg_database_size(pg_catalog.current_database()),
      'records', (select coalesce(sum(s.n_live_tup), 0) from pg_catalog.pg_stat_user_tables s where s.schemaname = 'public'),
      'tables', (select coalesce(jsonb_agg(t order by t.bytes desc), '[]'::jsonb) from (
                   select c.relname as name, pg_catalog.pg_total_relation_size(c.oid) as bytes, coalesce(s.n_live_tup, 0) as rows
                     from pg_catalog.pg_class c
                     join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                     left join pg_catalog.pg_stat_user_tables s on s.relid = c.oid
                    where n.nspname = 'public' and c.relkind = 'r'
                    order by 2 desc
                    limit 12) t)
    ),
    'storage', storage_info,
    'stories_cleanup', story_info,
    'users', jsonb_build_object(
      'total', (select count(*) from auth.users),
      'signed_in_30d', (select count(*) from auth.users where last_sign_in_at >= now() - interval '30 days')
    ),
    'history', (select coalesce(jsonb_agg(h order by h.day), '[]'::jsonb) from (
                  select day, db_bytes, storage_bytes, files, records from public.usage_snapshots
                   order by day desc limit 120) h)
  );
end;
$$;
revoke execute on function public.admin_usage(text) from public, anon;
grant execute on function public.admin_usage(text) to authenticated;

-- Daily size snapshot at 00:15 UTC when pg_cron is turned on (Database → Extensions).
-- Without it, a snapshot is saved whenever an admin opens the Usage page.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('realfeed-usage-snapshot', '15 0 * * *', 'select public.record_usage_snapshot()');
  end if;
exception when others then
  raise notice 'Daily usage snapshot not scheduled: %', sqlerrm;
end $$;

-- -----------------------------------------------------------------------------
-- Expired stories: their rows and files stay until cleaned up. Admins can free
-- that space from the Usage page (files are removed through the Storage API).
-- -----------------------------------------------------------------------------
create or replace function public.admin_story_cleanup_list(p_limit integer default 100)
returns table (path text, bytes bigint, reason text)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'Only admins can do this.' using errcode = '42501';
  end if;
  if to_regclass('public.stories') is null then
    return;
  end if;
  return query
    select o.name, coalesce((o.metadata ->> 'size')::bigint, 0),
           case when s.id is null then 'orphan' else 'expired' end
      from storage.objects o
      left join public.stories s on s.media_path = o.name
     where o.bucket_id = 'stories'
       and ((s.id is not null and s.expires_at <= now())
            or (s.id is null and o.created_at < now() - interval '1 day'))
     order by o.created_at
     limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

-- Deletes expired story rows whose file is already gone (or that never had one).
create or replace function public.admin_delete_expired_stories()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Only admins can do this.' using errcode = '42501';
  end if;
  if to_regclass('public.stories') is null then
    return 0;
  end if;
  delete from public.stories s
   where s.expires_at <= now()
     and (s.media_path is null
          or not exists (select 1 from storage.objects o where o.bucket_id = 'stories' and o.name = s.media_path));
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Story list for moderation (active and expired-but-not-cleaned).
create or replace function public.admin_story_list(p_limit integer default 30, p_offset integer default 0)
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
  if to_regclass('public.stories') is null then
    raise exception 'Stories are not set up yet. Run upgrade-stories.sql.' using errcode = '42P01';
  end if;
  execute $q$
    select coalesce(jsonb_agg(t), '[]'::jsonb) from (
      select s.id, s.kind, s.media_path, s.created_at, s.expires_at, s.expires_at > now() as active,
             jsonb_array_length(coalesce(s.elements, '[]'::jsonb)) as stickers,
             a.handle, a.display_name, a.avatar_url, a.is_verified,
             (select count(*) from public.story_views v where v.story_id = s.id) as views,
             (select count(*) from public.story_reactions r where r.story_id = s.id) as reactions
        from public.stories s join public.profiles a on a.id = s.author_id
       order by s.created_at desc
       limit least(greatest(coalesce($1, 30), 1), 100) offset greatest(coalesce($2, 0), 0)) t
  $q$ into result using p_limit, p_offset;
  return result;
end;
$$;

revoke execute on function public.admin_story_cleanup_list(integer) from public, anon;
revoke execute on function public.admin_delete_expired_stories() from public, anon;
revoke execute on function public.admin_story_list(integer, integer) from public, anon;
grant execute on function public.admin_story_cleanup_list(integer) to authenticated;
grant execute on function public.admin_delete_expired_stories() to authenticated;
grant execute on function public.admin_story_list(integer, integer) to authenticated;

-- Admins may read and remove story files (needed for clean-up), and remove any story.
drop policy if exists "Admins read story files" on storage.objects;
create policy "Admins read story files" on storage.objects for select to authenticated
  using (bucket_id = 'stories' and public.is_admin());
drop policy if exists "Admins delete story files" on storage.objects;
create policy "Admins delete story files" on storage.objects for delete to authenticated
  using (bucket_id = 'stories' and public.is_admin());
do $$
begin
  if to_regclass('public.stories') is not null then
    execute 'drop policy if exists "Admins delete any story" on public.stories';
    execute 'create policy "Admins delete any story" on public.stories for delete to authenticated using (public.is_admin())';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Members list v2: filters, blue tick, followers / following, total for paging.
-- -----------------------------------------------------------------------------
drop function if exists public.admin_users(text, text, integer, integer);
drop function if exists public.admin_users(text, text, integer, integer, text);
create function public.admin_users(
  p_search text default null,
  p_order  text default 'last_login',
  p_limit  integer default 50,
  p_offset integer default 0,
  p_filter text default 'all'
)
returns table (
  id uuid, handle text, display_name text, avatar_url text, email text, providers text[],
  created_at timestamptz, last_sign_in_at timestamptz, email_confirmed boolean,
  is_private boolean, deactivated boolean, is_admin boolean, post_count bigint,
  is_verified boolean, followers bigint, following bigint, total_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  term text := nullif(btrim(p_search), '');
  pattern text;
begin
  if not public.is_admin() then
    raise exception 'Only admins can open the dashboard.' using errcode = '42501';
  end if;
  pattern := '%' || replace(replace(replace(coalesce(term, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query
  with base as (
    select p.id, p.handle, p.display_name, p.avatar_url, u.email::text as email,
           coalesce(array(select jsonb_array_elements_text(coalesce(u.raw_app_meta_data -> 'providers', '[]'::jsonb))), array[]::text[]) as providers,
           u.created_at, u.last_sign_in_at, u.email_confirmed_at is not null as email_confirmed,
           p.is_private, p.deactivated_at is not null as deactivated,
           exists (select 1 from public.admins a where a.user_id = p.id) as is_admin,
           (select count(*) from public.posts x where x.author_id = p.id) as post_count,
           coalesce(p.is_verified, false) as is_verified,
           (select count(*) from public.follows f where f.following_id = p.id and f.status = 'accepted') as followers,
           (select count(*) from public.follows f where f.follower_id = p.id and f.status = 'accepted') as following
      from public.profiles p
      join auth.users u on u.id = p.id
     where (term is null or p.handle ilike pattern or p.display_name ilike pattern or u.email ilike pattern)
  )
  select b.*, count(*) over () as total_count
    from base b
   where case coalesce(p_filter, 'all')
           when 'verified' then b.is_verified
           when 'unverified' then not b.is_verified
           when 'paused' then b.deactivated
           when 'active' then not b.deactivated
           when 'admins' then b.is_admin
           when 'unconfirmed' then not b.email_confirmed
           when 'private' then b.is_private
           when 'google' then 'google' = any (b.providers)
           when 'email' then 'email' = any (b.providers)
           else true
         end
   order by
     case when p_order = 'newest' then b.created_at end desc nulls last,
     case when p_order = 'oldest' then b.created_at end asc nulls last,
     case when p_order = 'posts' then b.post_count end desc nulls last,
     case when p_order = 'followers' then b.followers end desc nulls last,
     case when p_order = 'handle' then b.handle end asc,
     b.last_sign_in_at desc nulls last,
     b.created_at desc
   limit least(greatest(coalesce(p_limit, 50), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;
revoke execute on function public.admin_users(text, text, integer, integer, text) from public, anon;
grant execute on function public.admin_users(text, text, integer, integer, text) to authenticated;

-- Who the admins are (for the dashboard's Settings page).
create or replace function public.admin_list_admins()
returns table (handle text, display_name text, avatar_url text, is_verified boolean, email text, added_at timestamptz)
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
    select p.handle, p.display_name, p.avatar_url, coalesce(p.is_verified, false), u.email::text, a.created_at
      from public.admins a
      join public.profiles p on p.id = a.user_id
      join auth.users u on u.id = a.user_id
     order by a.created_at;
end;
$$;
revoke execute on function public.admin_list_admins() from public, anon;
grant execute on function public.admin_list_admins() to authenticated;

-- -----------------------------------------------------------------------------
-- Followers / following lists. Same privacy as posts: a private account's lists
-- are only for its approved followers. Blocked and paused accounts are hidden.
-- -----------------------------------------------------------------------------
create or replace function public.list_follows(
  p_user   uuid,
  p_kind   text,
  p_search text default null,
  p_limit  integer default 30,
  p_offset integer default 0
)
returns table (
  id uuid, handle text, display_name text, avatar_url text, bio text,
  is_verified boolean, is_private boolean, my_status text, follows_me boolean, followed_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  me uuid := (select auth.uid());
  term text := nullif(lower(btrim(coalesce(p_search, ''))), '');
  pattern text;
begin
  if p_kind is null or p_kind not in ('followers', 'following') then
    raise exception 'Choose followers or following.' using errcode = '22023';
  end if;
  if p_user is null or not public.can_view_author(p_user) then
    raise exception 'This account is private.' using errcode = '42501';
  end if;
  pattern := '%' || replace(replace(replace(coalesce(term, ''), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return query
    select p.id, p.handle, p.display_name, p.avatar_url, left(p.bio, 80), coalesce(p.is_verified, false), p.is_private,
           coalesce((select m.status from public.follows m where m.follower_id = me and m.following_id = p.id), 'none'),
           exists (select 1 from public.follows m where m.follower_id = p.id and m.following_id = me and m.status = 'accepted'),
           f.created_at
      from public.follows f
      join public.profiles p
        on p.id = case when p_kind = 'followers' then f.follower_id else f.following_id end
     where f.status = 'accepted'
       and (case when p_kind = 'followers' then f.following_id else f.follower_id end) = p_user
       and p.deactivated_at is null
       and (me is null or not exists (
             select 1 from public.blocks b
              where (b.blocker_id = me and b.blocked_id = p.id) or (b.blocker_id = p.id and b.blocked_id = me)))
       and (term is null or p.handle ilike pattern or lower(p.display_name) ilike pattern)
     order by (p.id = me) desc, f.created_at desc, p.handle
     limit least(greatest(coalesce(p_limit, 30), 1), 100)
    offset greatest(coalesce(p_offset, 0), 0);
end;
$$;
revoke execute on function public.list_follows(uuid, text, text, integer, integer) from public, anon;
grant execute on function public.list_follows(uuid, text, text, integer, integer) to authenticated;

notify pgrst, 'reload schema';

select 'Dashboard, usage and follower lists are ready' as status,
       (select string_agg(p.handle, ', ') from public.admins a join public.profiles p on p.id = a.user_id) as admins;

-- -----------------------------------------------------------------------------
-- 14. Cloudflare R2 media (same as upgrade-r2-media.sql)
-- -----------------------------------------------------------------------------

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

-- -----------------------------------------------------------------------------
-- 15. Voice & video calls (same as upgrade-calls.sql)
-- -----------------------------------------------------------------------------

do $$
declare
  missing text[] := '{}';
begin
  if to_regclass('public.conversations') is null then missing := array_append(missing, 'conversations (upgrade-messages.sql)'); end if;
  if to_regclass('public.conversation_members') is null then missing := array_append(missing, 'conversation_members (upgrade-messages.sql)'); end if;
  if to_regclass('public.messages') is null then missing := array_append(missing, 'messages (upgrade-messages.sql)'); end if;
  if to_regprocedure('public.is_blocked_between(uuid,uuid)') is null then missing := array_append(missing, 'is_blocked_between'); end if;
  if array_length(missing, 1) > 0 then
    raise exception 'Run the earlier upgrade files first. Missing: %', array_to_string(missing, ', ');
  end if;
end $$;

create table if not exists public.calls (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  caller_id       uuid not null references public.profiles (id) on delete cascade,
  callee_id       uuid not null references public.profiles (id) on delete cascade,
  kind            text not null check (kind in ('voice', 'video')),
  status          text not null default 'ringing' check (status in ('ringing', 'accepted', 'ended', 'missed', 'declined', 'failed')),
  created_at      timestamptz not null default now(),
  answered_at     timestamptz,
  ended_at        timestamptz,
  ended_by        uuid references public.profiles (id) on delete set null,
  constraint calls_two_people check (caller_id <> callee_id)
);
-- Last "still here" ping from either phone during a call. A call nobody pings for 60 s is closed,
-- so a phone that crashed or lost power can't leave you stuck "already in a call".
alter table public.calls add column if not exists alive_at timestamptz;
create index if not exists calls_caller_status_idx on public.calls (caller_id, status);
create index if not exists calls_callee_status_idx on public.calls (callee_id, status);
create index if not exists calls_conversation_idx on public.calls (conversation_id, created_at desc);

-- Connection-setup notes (WebRTC offer / answer / network candidates). Deleted when the call ends.
create table if not exists public.call_signals (
  id           bigint generated by default as identity primary key,
  call_id      uuid not null references public.calls (id) on delete cascade,
  sender_id    uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  kind         text not null check (kind in ('offer', 'answer', 'candidates', 'state')),
  payload      jsonb not null,
  created_at   timestamptz not null default now()
);
create index if not exists call_signals_call_idx on public.call_signals (call_id);
create index if not exists call_signals_created_idx on public.call_signals (created_at);

-- The call line shown in the chat: {"id", "kind", "status", "seconds"}.
alter table public.messages add column if not exists call jsonb;

alter table public.calls enable row level security;
alter table public.call_signals enable row level security;

drop policy if exists "calls: the two people" on public.calls;
create policy "calls: the two people" on public.calls
  for select to authenticated
  using ((select auth.uid()) in (caller_id, callee_id));

drop policy if exists "call signals: the recipient" on public.call_signals;
create policy "call signals: the recipient" on public.call_signals
  for select to authenticated
  using (recipient_id = (select auth.uid()));

-- Read your own calls (policies above); changes only through the functions below.
grant select on public.calls, public.call_signals to authenticated;
revoke insert, update, delete on public.calls from anon, authenticated;
revoke insert, update, delete on public.call_signals from anon, authenticated;
revoke all on public.calls, public.call_signals from anon;

-- -----------------------------------------------------------------------------
-- Writes the call line into the chat (once per call).
-- -----------------------------------------------------------------------------
create or replace function public.log_call_message(p_call public.calls)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  seconds integer := 0;
  label text := case p_call.kind when 'video' then 'video' else 'voice' end;
  body text;
  at timestamptz := coalesce(p_call.ended_at, now());
begin
  if p_call.answered_at is not null then
    seconds := greatest(0, floor(extract(epoch from (at - p_call.answered_at)))::integer);
  end if;
  body := case
    when p_call.status = 'ended' then initcap(label) || ' call · ' || (seconds / 60) || ':' || lpad((seconds % 60)::text, 2, '0')
    when p_call.status = 'missed' then 'Missed ' || label || ' call'
    when p_call.status = 'declined' then initcap(label) || ' call declined'
    else initcap(label) || ' call · couldn’t connect'
  end;
  insert into public.messages (conversation_id, sender_id, client_id, body, call, created_at)
  values (p_call.conversation_id, p_call.caller_id, p_call.id, body,
          jsonb_build_object('id', p_call.id, 'kind', p_call.kind, 'status', p_call.status, 'seconds', seconds), at)
  on conflict (sender_id, client_id) do nothing;
  update public.conversations set last_message_at = greatest(last_message_at, at) where id = p_call.conversation_id;
  update public.conversation_members set last_read_at = greatest(last_read_at, at)
   where conversation_id = p_call.conversation_id and user_id = p_call.caller_id;
end;
$$;
revoke all on function public.log_call_message(public.calls) from public, anon, authenticated;

-- Calls nobody answered within 45 s become "missed"; answered calls with no ping for 60 s are closed.
create or replace function public.expire_stale_calls()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  stale public.calls;
begin
  for stale in
    update public.calls set status = 'missed', ended_at = created_at + interval '45 seconds'
     where status = 'ringing' and created_at < now() - interval '45 seconds'
    returning *
  loop
    perform public.log_call_message(stale);
  end loop;
  for stale in
    update public.calls set status = 'ended', ended_at = coalesce(alive_at, answered_at)
     where status = 'accepted' and coalesce(alive_at, answered_at, created_at) < now() - interval '60 seconds'
    returning *
  loop
    perform public.log_call_message(stale);
  end loop;
  delete from public.call_signals where created_at < now() - interval '1 day';
end;
$$;
revoke all on function public.expire_stale_calls() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Start a call in a chat you're part of.
-- -----------------------------------------------------------------------------
create or replace function public.start_call(p_conversation uuid, p_kind text)
returns public.calls
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  other uuid;
  result public.calls;
begin
  if me is null then
    raise exception 'Log in to make calls.' using errcode = '42501';
  end if;
  if p_kind not in ('voice', 'video') then
    raise exception 'Unknown call type.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.conversation_members where conversation_id = p_conversation and user_id = me) then
    raise exception 'This conversation isn’t available.' using errcode = '42501';
  end if;
  select user_id into other from public.conversation_members where conversation_id = p_conversation and user_id <> me limit 1;
  if other is null then
    raise exception 'This account isn’t available.' using errcode = 'P0002';
  end if;
  if public.is_blocked_between(me, other) then
    raise exception 'You can’t call this account.' using errcode = '42501';
  end if;

  perform public.expire_stale_calls();

  if (select count(*) from public.calls where caller_id = me and created_at > now() - interval '1 minute') >= 6 then
    raise exception 'Too many calls. Wait a minute and try again.' using errcode = '53400';
  end if;
  if exists (select 1 from public.calls where me in (caller_id, callee_id) and status in ('ringing', 'accepted')) then
    raise exception 'You’re already in a call.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.calls where other in (caller_id, callee_id) and status in ('ringing', 'accepted')) then
    raise exception 'They’re on another call. Try again in a bit.' using errcode = 'P0001';
  end if;

  insert into public.calls (conversation_id, caller_id, callee_id, kind)
  values (p_conversation, me, other, p_kind)
  returning * into result;
  return result;
end;
$$;

create or replace function public.answer_call(p_call uuid)
returns public.calls
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  result public.calls;
begin
  perform public.expire_stale_calls();
  update public.calls set status = 'accepted', answered_at = now(), alive_at = now()
   where id = p_call and callee_id = me and status = 'ringing'
  returning * into result;
  if result.id is null then
    -- Too late (already missed / cancelled): return it as it is, so the app can say "Call ended".
    select * into result from public.calls where id = p_call and callee_id = me;
    if result.id is null then
      raise exception 'This call isn’t available.' using errcode = 'P0002';
    end if;
  end if;
  return result;
end;
$$;

create or replace function public.decline_call(p_call uuid)
returns public.calls
language plpgsql
security definer
set search_path = ''
as $$
begin
  return public.end_call(p_call, 'declined');
end;
$$;

-- Hang up / cancel / decline / report a failed connection. Safe to call twice.
create or replace function public.end_call(p_call uuid, p_reason text default 'hangup')
returns public.calls
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  current public.calls;
  next_status text;
begin
  select * into current from public.calls where id = p_call and me in (caller_id, callee_id) for update;
  if current.id is null then
    raise exception 'This call isn’t available.' using errcode = 'P0002';
  end if;
  if current.status not in ('ringing', 'accepted') then
    return current; -- already over
  end if;

  next_status := case
    when current.status = 'ringing' and me = current.callee_id then 'declined'
    when current.status = 'ringing' then 'missed'
    when p_reason = 'failed' then 'failed'
    else 'ended'
  end;
  update public.calls set status = next_status, ended_at = now(), ended_by = me
   where id = p_call
  returning * into current;
  perform public.log_call_message(current);
  delete from public.call_signals where call_id = p_call;
  return current;
end;
$$;

-- Pass a connection-setup note to the other person in the call.
create or replace function public.send_call_signal(p_call uuid, p_kind text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  current public.calls;
begin
  select * into current from public.calls where id = p_call and me in (caller_id, callee_id);
  if current.id is null or current.status not in ('ringing', 'accepted') then
    raise exception 'This call has ended.' using errcode = 'P0002';
  end if;
  if p_kind not in ('offer', 'answer', 'candidates', 'state') then
    raise exception 'Unknown signal.' using errcode = '22023';
  end if;
  if p_payload is null or octet_length(p_payload::text) > 65536 then
    raise exception 'Signal too large.' using errcode = '22001';
  end if;
  if (select count(*) from public.call_signals where call_id = p_call and sender_id = me) >= 300 then
    raise exception 'Too many signals for one call.' using errcode = '53400';
  end if;
  insert into public.call_signals (call_id, sender_id, recipient_id, kind, payload)
  values (p_call, me, case when me = current.caller_id then current.callee_id else current.caller_id end, p_kind, p_payload);
end;
$$;

-- "Still here": both phones call this every 20 s while a call is answered.
create or replace function public.ping_call(p_call uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  update public.calls set alive_at = now()
   where id = p_call and me in (caller_id, callee_id) and status = 'accepted';
  return found;
end;
$$;

revoke all on function public.start_call(uuid, text), public.answer_call(uuid), public.decline_call(uuid),
  public.end_call(uuid, text), public.send_call_signal(uuid, text, jsonb), public.ping_call(uuid) from public, anon;
grant execute on function public.start_call(uuid, text), public.answer_call(uuid), public.decline_call(uuid),
  public.end_call(uuid, text), public.send_call_signal(uuid, text, jsonb), public.ping_call(uuid) to authenticated;

-- Live updates for ringing / answering / hanging up and the setup notes.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'calls') then
      alter publication supabase_realtime add table public.calls;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'call_signals') then
      alter publication supabase_realtime add table public.call_signals;
    end if;
  end if;
end $$;

notify pgrst, 'reload schema';

select 'Calls setup done' as status,
       to_regclass('public.calls') is not null as calls,
       to_regprocedure('public.start_call(uuid,text)') is not null as start_call,
       to_regprocedure('public.ping_call(uuid)') is not null as ping_call;

-- -----------------------------------------------------------------------------
-- 16. Phone notifications (same as upgrade-push.sql)
-- -----------------------------------------------------------------------------

do $$
begin
  if to_regprocedure('public.start_call(uuid,text)') is null then
    raise exception 'Run supabase/upgrade-calls.sql first.';
  end if;
end $$;

-- One row per phone / browser that turned notifications on.
--   web:     endpoint = the browser's https push address, with its p256dh + auth keys
--   android: endpoint = 'fcm:' + the Realfeed Android app's Firebase token (no keys)
create table if not exists public.push_subscriptions (
  id          bigint generated by default as identity primary key,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text,
  auth        text,
  user_agent  text check (char_length(user_agent) <= 300),
  created_at  timestamptz not null default now()
);
alter table public.push_subscriptions add column if not exists platform text not null default 'web';
alter table public.push_subscriptions alter column p256dh drop not null;
alter table public.push_subscriptions alter column auth drop not null;
alter table public.push_subscriptions drop constraint if exists push_subscriptions_endpoint_check;
alter table public.push_subscriptions drop constraint if exists push_subscriptions_p256dh_check;
alter table public.push_subscriptions drop constraint if exists push_subscriptions_auth_check;
alter table public.push_subscriptions drop constraint if exists push_subscriptions_device_check;
alter table public.push_subscriptions add constraint push_subscriptions_device_check check (
  (platform = 'web' and endpoint like 'https://%' and char_length(endpoint) <= 1000
     and char_length(p256dh) between 20 and 200 and char_length(auth) between 8 and 100)
  or (platform = 'android' and endpoint ~ '^fcm:[A-Za-z0-9_:.-]+$' and char_length(endpoint) between 24 and 4100 and p256dh is null and auth is null));
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- Which notifications were already sent (so each one goes out once).
create table if not exists public.push_sent (
  ref     text primary key,
  sent_at timestamptz not null default now()
);
create index if not exists push_sent_at_idx on public.push_sent (sent_at);

alter table public.push_subscriptions enable row level security;
alter table public.push_sent enable row level security;
revoke all on public.push_subscriptions, public.push_sent from anon, authenticated;

-- -----------------------------------------------------------------------------
-- The app: turn notifications on / off for this device.
-- -----------------------------------------------------------------------------
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_user_agent text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Log in first.' using errcode = '42501';
  end if;
  if p_endpoint is null or p_endpoint not like 'https://%' or char_length(p_endpoint) > 1000 then
    raise exception 'Not a valid push address.' using errcode = '22023';
  end if;
  -- The same phone used by someone else before: it now belongs to whoever is logged in.
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, platform)
  values (me, p_endpoint, p_p256dh, p_auth, left(p_user_agent, 300), 'web')
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        user_agent = excluded.user_agent, platform = 'web', created_at = now();
  -- At most 10 devices per person (the oldest go).
  delete from public.push_subscriptions
   where user_id = me
     and id not in (select id from public.push_subscriptions where user_id = me order by created_at desc limit 10);
end;
$$;

-- The Realfeed Android app registers its Firebase token (endpoint 'fcm:<token>').
create or replace function public.save_app_push_token(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Log in first.' using errcode = '42501';
  end if;
  if p_token is null or p_token !~ '^[A-Za-z0-9_:.-]+$' or char_length(p_token) not between 20 and 4096 then
    raise exception 'Not a valid app token.' using errcode = '22023';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, platform, user_agent)
  values (me, 'fcm:' || p_token, 'android', 'Realfeed Android app')
  on conflict (endpoint) do update set user_id = excluded.user_id, created_at = now();
  delete from public.push_subscriptions
   where user_id = me
     and id not in (select id from public.push_subscriptions where user_id = me order by created_at desc limit 10);
end;
$$;

create or replace function public.remove_push_subscription(p_endpoint text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = (select auth.uid());
end;
$$;

revoke all on function public.save_push_subscription(text, text, text, text), public.save_app_push_token(text), public.remove_push_subscription(text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text), public.save_app_push_token(text), public.remove_push_subscription(text) to authenticated;

-- -----------------------------------------------------------------------------
-- The push Edge Function only (service role): what to send, and to which devices.
-- Returns null when there is nothing (left) to send. Each notification is sent once.
--   p_kind 'call'    → ringing call (or "Missed call" once it was missed) to the person called
--   p_kind 'message' → a new message to the other people in the chat (not muted, not blocked)
-- -----------------------------------------------------------------------------
create or replace function public.push_claim(p_kind text, p_ref uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.calls;
  m public.messages;
  sender public.profiles;
  recipients uuid[];
  claim text;
  payload jsonb;
  ttl integer;
  preview text;
  targets jsonb;
begin
  delete from public.push_sent where sent_at < now() - interval '3 days';

  if p_kind = 'call' then
    perform public.expire_stale_calls();
    select * into c from public.calls where id = p_ref;
    if c.id is null then
      return null;
    end if;
    select * into sender from public.profiles where id = c.caller_id;
    if c.status = 'ringing' and c.created_at > now() - interval '45 seconds' then
      claim := 'ring:' || c.id;
      ttl := greatest(5, 45 - floor(extract(epoch from now() - c.created_at))::integer);
      payload := jsonb_build_object('type', 'call');
    elsif c.status = 'missed' and c.created_at > now() - interval '1 day' then
      claim := 'missed:' || c.id;
      ttl := 86400;
      payload := jsonb_build_object('type', 'missed_call');
    else
      return null;
    end if;
    recipients := array[c.callee_id];
    payload := payload || jsonb_build_object(
      'call_id', c.id, 'conversation_id', c.conversation_id, 'kind', c.kind, 'callee_id', c.callee_id,
      'created_at', c.created_at);

  elsif p_kind = 'message' then
    select * into m from public.messages
     where id = p_ref and deleted_at is null and call is null and created_at > now() - interval '10 minutes';
    if m.id is null then
      return null;
    end if;
    select * into sender from public.profiles where id = m.sender_id;
    select coalesce(array_agg(cm.user_id), '{}') into recipients
      from public.conversation_members cm
     where cm.conversation_id = m.conversation_id
       and cm.user_id <> m.sender_id
       and not cm.muted
       and not public.is_blocked_between(cm.user_id, m.sender_id);
    if cardinality(recipients) = 0 then
      return null;
    end if;
    claim := 'msg:' || m.id;
    ttl := 86400;
    preview := btrim(m.body);
    if m.image_path is not null then
      preview := case when preview = '' then '📷 Photo' else '📷 ' || preview end;
    end if;
    if char_length(preview) > 140 then
      preview := left(preview, 139) || '…';
    end if;
    payload := jsonb_build_object('type', 'message', 'message_id', m.id, 'conversation_id', m.conversation_id,
      'text', preview, 'created_at', m.created_at);
  else
    return null;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('platform', s.platform, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]')
    into targets
    from public.push_subscriptions s
   where s.user_id = any (recipients);
  if jsonb_array_length(targets) = 0 then
    return null;
  end if;

  insert into public.push_sent (ref) values (claim) on conflict do nothing;
  if not found then
    return null; -- already sent
  end if;

  payload := payload || jsonb_build_object(
    'from', jsonb_build_object('id', sender.id, 'name', coalesce(nullif(sender.display_name, ''), sender.handle),
                               'handle', sender.handle, 'avatar', sender.avatar_url));
  return jsonb_build_object('payload', payload, 'targets', targets, 'ttl', ttl,
    'urgency', 'high', 'topic', replace(left(claim, 32), ':', '-'));
end;
$$;

-- A phone's push address stopped working (app uninstalled, notifications turned off): forget it.
create or replace function public.push_forget(p_endpoint text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_subscriptions where endpoint = p_endpoint;
$$;

-- "Decline" pressed on the ringing notification (checked by the Edge Function first).
create or replace function public.push_decline_call(p_call uuid, p_callee uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.calls;
begin
  update public.calls set status = 'declined', ended_at = now(), ended_by = callee_id
   where id = p_call and callee_id = p_callee and status = 'ringing'
  returning * into c;
  if c.id is null then
    return false;
  end if;
  perform public.log_call_message(c);
  delete from public.call_signals where call_id = p_call;
  return true;
end;
$$;

revoke all on function public.push_claim(text, uuid), public.push_forget(text), public.push_decline_call(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.push_claim(text, uuid), public.push_forget(text), public.push_decline_call(uuid, uuid)
  to service_role;

notify pgrst, 'reload schema';

select 'Notifications setup done' as status,
       to_regclass('public.push_subscriptions') is not null as subscriptions,
       to_regprocedure('public.push_claim(text,uuid)') is not null as push_claim,
       to_regprocedure('public.save_app_push_token(text)') is not null as android_app;
