-- =============================================================================
-- Usernames you can change + Reels (poster frames) + comment replies/edits.
-- Run once in Supabase → SQL Editor (safe to run again; keeps all existing data).
-- =============================================================================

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

notify pgrst, 'reload schema';

select 'Usernames and Reels are ready' as status;
