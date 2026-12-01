-- =============================================================================
-- Upgrade for projects that already ran an EARLIER schema.sql (before reports).
-- Adds: reports, admins (moderators), admin overrides. Safe to run more than once.
-- New projects don't need this: schema.sql already includes it.
-- =============================================================================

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

-- The posts_shape fix (a CHECK passes on NULL, so pair every regex with "is not null").
alter table public.posts drop constraint if exists posts_shape;
alter table public.posts add constraint posts_shape check (
     (type in ('thought', 'poll') and media_path is null and audio_path is null and song_title is null)
  or (type = 'photo' and media_path is not null and media_path ~ '\.(jpg|png|webp|gif)$'
                     and audio_path is null and song_title is null)
  or (type = 'reel'  and media_path is not null and media_path ~ '\.(mp4|webm)$'
                     and audio_path is null and song_title is null)
  or (type = 'song'  and audio_path is not null and audio_path ~ '\.mp3$' and song_title is not null
                     and (media_path is null or media_path ~ '\.(jpg|png|webp|gif)$'))
) not valid;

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
