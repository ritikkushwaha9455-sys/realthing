-- =====================================================================
-- realfeed. · Scheduled posts, reels and stories (like Instagram / Meta)
-- Pick a date and time when you share; it goes live by itself at that time.
--   • Posts (photo, thought, song, poll), reels and stories can be scheduled
--     from 10 minutes to 75 days ahead (Instagram's limit), up to 50 at a time.
--   • Everything is checked when you schedule it, so it can't fail later
--     because of a wrong caption, file or poll.
--   • A job runs every minute and shares what's due. The app also asks for
--     it when someone opens Realfeed, so posts still go out if the job is off.
--   • When it's shared you get a notification in Activity.
--   • Scheduled content: Share now, Reschedule, Delete.
--
-- Supabase → SQL Editor → New query → paste this whole file → Run.
-- Safe to run more than once.
-- =====================================================================

-- 1) What is waiting to be shared -------------------------------------------------
create table if not exists public.scheduled_posts (
  id               uuid primary key default gen_random_uuid(),
  author_id        uuid not null references public.profiles (id) on delete cascade,
  kind             text not null check (kind in ('post', 'story')),
  post_type        text check (post_type in ('thought', 'photo', 'reel', 'song', 'poll')),
  body             text not null default '' check (char_length(body) <= 500),
  media_path       text,
  audio_path       text,
  poster_path      text,
  song_title       text,
  song_artist      text,
  poll_options     text[],
  story_kind       text check (story_kind in ('photo', 'video', 'text')),
  story_background text,
  story_layout     jsonb,
  story_elements   jsonb,
  publish_at       timestamptz not null,
  status           text not null default 'scheduled' check (status in ('scheduled', 'failed')),
  error            text,
  created_at       timestamptz not null default now(),
  constraint scheduled_posts_shape check (
    (kind = 'post' and post_type is not null and story_kind is null)
    or (kind = 'story' and story_kind is not null and post_type is null)
  )
);
create index if not exists scheduled_posts_due_idx on public.scheduled_posts (publish_at) where status = 'scheduled';
create index if not exists scheduled_posts_author_idx on public.scheduled_posts (author_id, publish_at);

alter table public.scheduled_posts enable row level security;
drop policy if exists "See your own scheduled content" on public.scheduled_posts;
create policy "See your own scheduled content" on public.scheduled_posts
  for select to authenticated using (author_id = (select auth.uid()));
drop policy if exists "Schedule as yourself" on public.scheduled_posts;
create policy "Schedule as yourself" on public.scheduled_posts
  for insert to authenticated with check (author_id = (select auth.uid()));
drop policy if exists "Delete your own scheduled content" on public.scheduled_posts;
create policy "Delete your own scheduled content" on public.scheduled_posts
  for delete to authenticated using (author_id = (select auth.uid()));
-- Changes only go through the functions below (reschedule, share now).
revoke all on public.scheduled_posts from anon, authenticated;
grant select, insert, delete on public.scheduled_posts to authenticated;

-- 2) The exact insert that happens when it goes live -------------------------------
create or replace function public.scheduled_insert(r public.scheduled_posts)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
  total integer;
begin
  if r.kind = 'story' then
    insert into public.stories (author_id, kind, media_path, background, layout, elements)
    values (r.author_id, r.story_kind, r.media_path, coalesce(r.story_background, '#111111'),
            coalesce(r.story_layout, '{}'::jsonb), coalesce(r.story_elements, '[]'::jsonb))
    returning id into new_id;
    return new_id;
  end if;

  if r.post_type = 'poll' then
    total := coalesce(array_length(r.poll_options, 1), 0);
    if total < 2 or total > 4 then
      raise exception 'A poll needs between 2 and 4 options.' using errcode = '22023';
    end if;
    insert into public.posts (author_id, type, body) values (r.author_id, 'poll', r.body) returning id into new_id;
    for i in 1..total loop
      insert into public.poll_options (post_id, position, label) values (new_id, i, btrim(r.poll_options[i]));
    end loop;
    return new_id;
  end if;

  insert into public.posts (author_id, type, body, media_path, audio_path, poster_path, song_title, song_artist)
  values (r.author_id, r.post_type, r.body, r.media_path, r.audio_path,
          case when r.post_type = 'reel' then r.poster_path end,
          case when r.post_type = 'song' then nullif(btrim(r.song_title), '') end,
          case when r.post_type = 'song' then nullif(btrim(r.song_artist), '') end)
  returning id into new_id;
  return new_id;
end;
$$;
revoke execute on function public.scheduled_insert(public.scheduled_posts) from public, anon, authenticated;

-- Try that insert now and undo it: if it would fail later, it fails now with a clear message.
create or replace function public.scheduled_dry_run(r public.scheduled_posts)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    perform public.scheduled_insert(r);
    raise exception 'dry run ok' using errcode = 'RFOK1';
  exception when sqlstate 'RFOK1' then
    null; -- everything checked out; the test insert is undone
  end;
end;
$$;
revoke execute on function public.scheduled_dry_run(public.scheduled_posts) from public, anon, authenticated;

create or replace function public.scheduled_check_time(p_at timestamptz)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  -- The app asks for 10 minutes; one minute of slack covers a slow upload.
  if p_at < now() + interval '9 minutes' then
    raise exception 'Pick a time at least 10 minutes from now.' using errcode = '22023';
  end if;
  if p_at > now() + interval '75 days' then
    raise exception 'You can schedule up to 75 days ahead.' using errcode = '22023';
  end if;
end;
$$;

create or replace function public.scheduled_posts_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.status := 'scheduled';
  new.error := null;
  new.created_at := now();
  perform public.scheduled_check_time(new.publish_at);
  if (select count(*) from public.scheduled_posts where author_id = new.author_id and status = 'scheduled') >= 50 then
    raise exception 'You already have 50 things scheduled. Share or delete some first.' using errcode = '53400';
  end if;
  perform public.scheduled_dry_run(new);
  return new;
end;
$$;
drop trigger if exists scheduled_posts_before_insert on public.scheduled_posts;
create trigger scheduled_posts_before_insert before insert on public.scheduled_posts
  for each row execute function public.scheduled_posts_before_insert();

-- 3) "Your scheduled reel was shared" in Activity -----------------------------------
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('like', 'comment', 'follow', 'follow_request', 'follow_accept', 'scheduled'));
drop index if exists public.notifications_dedupe_idx;
create unique index notifications_dedupe_idx
  on public.notifications (recipient_id, actor_id, kind, post_id) nulls not distinct
  where kind not in ('comment', 'scheduled');

-- 4) Going live ------------------------------------------------------------------------
create or replace function public.scheduled_publish_row(p_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.scheduled_posts%rowtype;
  new_id uuid;
begin
  select * into r from public.scheduled_posts where id = p_id for update skip locked;
  if r.id is null then
    return null; -- already shared, deleted, or being shared right now
  end if;
  new_id := public.scheduled_insert(r);
  begin
    insert into public.notifications (recipient_id, actor_id, kind, post_id, excerpt)
    values (r.author_id, r.author_id, 'scheduled',
            case when r.kind = 'post' then new_id end,
            case when r.kind = 'story' then 'story' else left(nullif(btrim(r.body), ''), 120) end);
  exception when others then
    null; -- a missing notification must never stop the post
  end;
  delete from public.scheduled_posts where id = r.id;
  return new_id;
end;
$$;
revoke execute on function public.scheduled_publish_row(uuid) from public, anon, authenticated;

-- Shares everything that is due. Run every minute by pg_cron, and by the app as a fallback.
create or replace function public.publish_due_scheduled()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  item record;
  n integer := 0;
begin
  for item in
    select id from public.scheduled_posts
     where status = 'scheduled' and publish_at <= now()
     order by publish_at
     limit 100
  loop
    begin
      if public.scheduled_publish_row(item.id) is not null then
        n := n + 1;
      end if;
    exception when others then
      update public.scheduled_posts set status = 'failed', error = left(sqlerrm, 300) where id = item.id;
    end;
  end loop;
  return n;
end;
$$;
revoke execute on function public.publish_due_scheduled() from public, anon;
grant execute on function public.publish_due_scheduled() to authenticated;

-- 5) Scheduled content: Share now and Reschedule ------------------------------------
create or replace function public.share_scheduled_now(p_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  if not exists (select 1 from public.scheduled_posts where id = p_id and author_id = (select auth.uid())) then
    raise exception 'This scheduled post doesn’t exist any more.' using errcode = 'P0002';
  end if;
  new_id := public.scheduled_publish_row(p_id);
  if new_id is null then
    raise exception 'It’s being shared right now. Refresh in a moment.' using errcode = '55P03';
  end if;
  return new_id;
end;
$$;
revoke execute on function public.share_scheduled_now(uuid) from public, anon;
grant execute on function public.share_scheduled_now(uuid) to authenticated;

create or replace function public.reschedule_scheduled(p_id uuid, p_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.scheduled_posts%rowtype;
begin
  select * into r from public.scheduled_posts where id = p_id and author_id = (select auth.uid()) for update;
  if r.id is null then
    raise exception 'This scheduled post doesn’t exist any more.' using errcode = 'P0002';
  end if;
  perform public.scheduled_check_time(p_at);
  perform public.scheduled_dry_run(r);
  update public.scheduled_posts set publish_at = p_at, status = 'scheduled', error = null where id = p_id;
end;
$$;
revoke execute on function public.reschedule_scheduled(uuid, timestamptz) from public, anon;
grant execute on function public.reschedule_scheduled(uuid, timestamptz) to authenticated;

-- 6) Keep scheduled story files safe from the admin "free up space" clean-up ------------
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
       and not exists (select 1 from public.scheduled_posts sp where sp.media_path = o.name)
     order by o.created_at
     limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

do $$
begin
  if to_regclass('public.media_objects') is not null then
    execute $f$
      create or replace function public.admin_r2_story_cleanup_list(p_limit integer default 100)
      returns table (path text, bytes bigint)
      language plpgsql
      stable
      security definer
      set search_path = ''
      as $body$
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
             and not exists (select 1 from public.scheduled_posts sp where sp.media_path = m.path)
           order by m.created_at
           limit least(greatest(coalesce(p_limit, 100), 1), 500);
      end;
      $body$;
    $f$;
    revoke all on function public.admin_r2_story_cleanup_list(integer) from public, anon;
    grant execute on function public.admin_r2_story_cleanup_list(integer) to authenticated;
  end if;
end $$;

-- 7) Every minute: share what is due ------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      create extension if not exists pg_cron with schema pg_catalog;
    exception when others then
      begin
        create extension if not exists pg_cron;
      exception when others then
        raise notice 'pg_cron is not available (%). Scheduled posts will be shared when someone opens Realfeed.', sqlerrm;
      end;
    end;
  end if;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('realfeed-publish-scheduled', '* * * * *', 'select public.publish_due_scheduled()');
  end if;
end $$;

notify pgrst, 'reload schema';

-- Done. You should see "Success. No rows returned".
