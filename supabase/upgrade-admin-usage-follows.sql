-- =============================================================================
-- Admin dashboard v2 + data usage + followers / following lists.
-- Run once in Supabase → SQL Editor (safe to run again).
-- Needs the earlier upgrades, in order: messages → usernames-reels → verification.
-- Also creates the admin + moderation + visitor-count pieces if they are missing.
-- Every admin_* function checks public.is_admin() on the server, so ordinary
-- accounts get an error even if they call the API directly.
-- =============================================================================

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
