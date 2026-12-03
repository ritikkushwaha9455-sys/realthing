-- =====================================================================
-- realfeed. · Admin can delete ANY account, follow or notification
-- Supabase → SQL Editor → New query → paste this whole file → Run.
-- Safe to run more than once.
-- (Posts, reels, comments and stories could already be deleted from the dashboard.)
-- =====================================================================

-- 1) Put is_admin() back exactly as the app expects it (an earlier chat snippet replaced it
--    and took away the guest permission).
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;
grant execute on function public.is_admin() to anon, authenticated;

-- 2) Remove the temporary helpers from that chat snippet (the dashboard has proper ones below).
drop function if exists public.admin_list_users();
drop function if exists public.admin_delete_user(uuid);
drop function if exists public.admin_tables();
drop function if exists public.admin_list_rows(text, integer);
drop function if exists public.admin_delete_row(text, text);

-- 3) Delete a whole account: login, profile, posts, reels, stories, comments, likes,
--    follows, messages and notifications (all linked rows are removed automatically).
create or replace function public.admin_delete_account(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can delete accounts.' using errcode = '42501';
  end if;
  if p_user = (select auth.uid()) then
    raise exception 'You can’t delete your own account from the dashboard.';
  end if;
  if exists (select 1 from public.admins where user_id = p_user) then
    raise exception 'This account is an admin. Remove it from the admins table first.';
  end if;
  delete from auth.users where id = p_user;
end;
$$;
revoke execute on function public.admin_delete_account(uuid) from public, anon;
grant execute on function public.admin_delete_account(uuid) to authenticated;

-- 4) Every follow (and follow request), newest first, searchable by name or @username.
drop function if exists public.admin_follows(text, integer, integer);
create or replace function public.admin_follows(p_search text default null, p_limit integer default 50, p_offset integer default 0)
returns table (
  follower_id uuid, follower_handle text, follower_name text, follower_avatar text, follower_verified boolean,
  following_id uuid, following_handle text, following_name text, following_avatar text, following_verified boolean,
  status text, created_at timestamptz, total_count bigint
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
  select f.follower_id, a.handle, a.display_name, a.avatar_url, coalesce(a.is_verified, false),
         f.following_id, b.handle, b.display_name, b.avatar_url, coalesce(b.is_verified, false),
         f.status, f.created_at, count(*) over ()
    from public.follows f
    join public.profiles a on a.id = f.follower_id
    join public.profiles b on b.id = f.following_id
   where term is null
      or a.handle ilike pattern or a.display_name ilike pattern
      or b.handle ilike pattern or b.display_name ilike pattern
   order by f.created_at desc
   limit least(greatest(coalesce(p_limit, 50), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;
revoke execute on function public.admin_follows(text, integer, integer) from public, anon;
grant execute on function public.admin_follows(text, integer, integer) to authenticated;

create or replace function public.admin_delete_follow(p_follower uuid, p_following uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can do this.' using errcode = '42501';
  end if;
  delete from public.follows where follower_id = p_follower and following_id = p_following;
end;
$$;
revoke execute on function public.admin_delete_follow(uuid, uuid) from public, anon;
grant execute on function public.admin_delete_follow(uuid, uuid) to authenticated;

-- 5) Every notification, newest first, searchable by either person.
drop function if exists public.admin_notifications(text, integer, integer);
create or replace function public.admin_notifications(p_search text default null, p_limit integer default 50, p_offset integer default 0)
returns table (
  id uuid, kind text, excerpt text, post_id uuid, is_read boolean, created_at timestamptz,
  recipient_handle text, recipient_name text, recipient_avatar text, recipient_verified boolean,
  actor_handle text, actor_name text, actor_avatar text, actor_verified boolean,
  total_count bigint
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
  select n.id, n.kind, n.excerpt, n.post_id, n.read_at is not null, n.created_at,
         r.handle, r.display_name, r.avatar_url, coalesce(r.is_verified, false),
         a.handle, a.display_name, a.avatar_url, coalesce(a.is_verified, false),
         count(*) over ()
    from public.notifications n
    join public.profiles r on r.id = n.recipient_id
    join public.profiles a on a.id = n.actor_id
   where term is null
      or r.handle ilike pattern or r.display_name ilike pattern
      or a.handle ilike pattern or a.display_name ilike pattern
      or n.excerpt ilike pattern
   order by n.created_at desc
   limit least(greatest(coalesce(p_limit, 50), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;
revoke execute on function public.admin_notifications(text, integer, integer) from public, anon;
grant execute on function public.admin_notifications(text, integer, integer) to authenticated;

create or replace function public.admin_delete_notification(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can do this.' using errcode = '42501';
  end if;
  delete from public.notifications where id = p_id;
end;
$$;
revoke execute on function public.admin_delete_notification(uuid) from public, anon;
grant execute on function public.admin_delete_notification(uuid) to authenticated;

-- Done. You should see "Success. No rows returned".
