-- =============================================================================
-- Messages (direct chat). Run once in Supabase → SQL Editor (safe to run again).
-- Everything is private: only the two people in a conversation can read it.
-- New messages, edits and "Seen" arrive live through Supabase Realtime.
-- =============================================================================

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

select 'Messages are ready' as status;
