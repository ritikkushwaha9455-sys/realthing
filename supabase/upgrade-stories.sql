-- =============================================================================
-- Stories: photo / video / text stories that disappear after 24 hours.
-- Run once in Supabase → SQL Editor (safe to run again). Needs upgrade-messages.sql first.
-- =============================================================================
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

notify pgrst, 'reload schema';

select 'Stories are ready' as status;
