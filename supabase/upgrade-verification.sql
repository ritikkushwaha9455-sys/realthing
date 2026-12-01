-- =============================================================================
-- Blue tick / verified accounts. Run once in Supabase → SQL Editor (safe to run again).
-- Only admins (public.admins) can verify or un-verify anyone; every decision is logged.
-- =============================================================================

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

notify pgrst, 'reload schema';

select 'Verification is ready' as status;
