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
  tz        text := p_tz;
  day_start timestamptz;
begin
  if not public.is_admin() then
    raise exception 'Only admins can open the dashboard.' using errcode = '42501';
  end if;
  if tz is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = tz) then
    tz := 'UTC';
  end if;
  day_start := date_trunc('day', now() at time zone tz) at time zone tz;

  return jsonb_build_object(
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

-- If nobody is an admin yet, make the first account (the site owner) an admin.
insert into public.admins (user_id)
select id from public.profiles
 where not exists (select 1 from public.admins)
 order by created_at
 limit 1;

-- Shows who the admins are, so you can check it's you.
select p.handle as admin, p.display_name from public.admins a join public.profiles p on p.id = a.user_id;
