-- =============================================================================
-- Admin dashboard: numbers, charts and the users list on /admin.
-- Run once in Supabase → SQL Editor (safe to run again).
-- Only accounts in public.admins can call these; everyone else gets an error.
-- =============================================================================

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

  -- File storage used (photos, reels, songs, avatars). Never let this break the dashboard.
  begin
    select coalesce(sum((o.metadata ->> 'size')::bigint), 0) into storage_bytes
      from storage.objects o where o.bucket_id in ('post-media', 'avatars');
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

-- If nobody is an admin yet, make the first account (the site owner) an admin.
insert into public.admins (user_id)
select id from public.profiles
 where not exists (select 1 from public.admins)
 order by created_at
 limit 1;

-- Shows who the admins are, so you can check it's you.
select p.handle as admin, p.display_name from public.admins a join public.profiles p on p.id = a.user_id;
