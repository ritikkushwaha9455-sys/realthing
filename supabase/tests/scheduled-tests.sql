-- Behaviour tests for supabase/upgrade-scheduled-posts.sql. LOCAL throwaway database only, after
-- local-supabase-stub.sql, schema.sql and upgrade-scheduled-posts.sql. Every line should start with PASS.
\set ON_ERROR_STOP 1
\pset pager off
\pset tuples_only on
\pset format unaligned
create function pg_temp.act(uid text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', uid, false); end $$;
create function pg_temp.check(label text, ok boolean) returns text language sql as $$ select case when coalesce(ok,false) then 'PASS ' else 'FAIL ' end || label $$;
create function pg_temp.expect_error(label text, stmt text) returns text language plpgsql as $$
begin execute stmt; return 'FAIL ' || label || ' (no error)';
exception when others then return 'PASS ' || label || '  [' || left(sqlerrm, 70) || ']'; end $$;

\set A '''a1111111-1111-1111-1111-111111111111'''
\set B '''b2222222-2222-2222-2222-222222222222'''
insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
 (:A,'asha@example.com','{"full_name":"Asha","handle":"asha"}', now()),
 (:B,'bilal@example.com','{"full_name":"Bilal","handle":"bilal"}', now());

set role authenticated;
select pg_temp.act('a1111111-1111-1111-1111-111111111111');

-- Scheduling: what is allowed
insert into public.scheduled_posts (author_id, kind, post_type, body, media_path, publish_at)
  values (:A, 'post', 'photo', 'Sunset 🌅', 'a1111111-1111-1111-1111-111111111111/p1.jpg', now() + interval '20 minutes');
insert into public.scheduled_posts (author_id, kind, post_type, body, media_path, poster_path, publish_at)
  values (:A, 'post', 'reel', 'Reel later', 'a1111111-1111-1111-1111-111111111111/r1.mp4', 'a1111111-1111-1111-1111-111111111111/r1.jpg', now() + interval '2 days');
insert into public.scheduled_posts (author_id, kind, post_type, body, poll_options, publish_at)
  values (:A, 'post', 'poll', 'Tea or coffee?', array['Tea','Coffee'], now() + interval '1 hour');
insert into public.scheduled_posts (author_id, kind, story_kind, story_background, story_elements, publish_at)
  values (:A, 'story', 'text', '#7c3aed', '[]'::jsonb, now() + interval '30 minutes');
insert into public.scheduled_posts (author_id, kind, post_type, body, audio_path, song_title, publish_at)
  values (:A, 'post', 'song', 'My cover', 'a1111111-1111-1111-1111-111111111111/s1.mp3', 'Kesariya', now() + interval '3 hours');
select pg_temp.check('5 things scheduled', (select count(*) = 5 from public.scheduled_posts));
select pg_temp.check('checking them did not create posts or stories', (select count(*) = 0 from public.posts) and (select count(*) = 0 from public.stories));

-- Scheduling: what is refused
select pg_temp.expect_error('less than 10 minutes ahead refused', $$insert into public.scheduled_posts (author_id, kind, post_type, body, publish_at) values ('a1111111-1111-1111-1111-111111111111','post','thought','soon', now() + interval '5 minutes')$$);
select pg_temp.expect_error('more than 75 days ahead refused', $$insert into public.scheduled_posts (author_id, kind, post_type, body, publish_at) values ('a1111111-1111-1111-1111-111111111111','post','thought','far', now() + interval '80 days')$$);
select pg_temp.expect_error('photo without a file refused', $$insert into public.scheduled_posts (author_id, kind, post_type, body, publish_at) values ('a1111111-1111-1111-1111-111111111111','post','photo','x', now() + interval '1 hour')$$);
select pg_temp.expect_error('empty thought refused', $$insert into public.scheduled_posts (author_id, kind, post_type, body, publish_at) values ('a1111111-1111-1111-1111-111111111111','post','thought','  ', now() + interval '1 hour')$$);
select pg_temp.expect_error('poll with one option refused', $$insert into public.scheduled_posts (author_id, kind, post_type, body, poll_options, publish_at) values ('a1111111-1111-1111-1111-111111111111','post','poll','Q?', array['only'], now() + interval '1 hour')$$);
select pg_temp.expect_error('file in someone else''s folder refused', $$insert into public.scheduled_posts (author_id, kind, post_type, body, media_path, publish_at) values ('a1111111-1111-1111-1111-111111111111','post','photo','x','b2222222-2222-2222-2222-222222222222/p.jpg', now() + interval '1 hour')$$);
select pg_temp.expect_error('bad story colour refused', $$insert into public.scheduled_posts (author_id, kind, story_kind, story_background, publish_at) values ('a1111111-1111-1111-1111-111111111111','story','text','red', now() + interval '1 hour')$$);
select pg_temp.expect_error('scheduling as someone else refused', $$insert into public.scheduled_posts (author_id, kind, post_type, body, publish_at) values ('b2222222-2222-2222-2222-222222222222','post','thought','hi', now() + interval '1 hour')$$);
select pg_temp.expect_error('status cannot be changed directly', $$update public.scheduled_posts set publish_at = now() where author_id = 'a1111111-1111-1111-1111-111111111111'$$);

-- Privacy
select pg_temp.act('b2222222-2222-2222-2222-222222222222');
select pg_temp.check('others cannot see your scheduled content', (select count(*) = 0 from public.scheduled_posts));
with d as (delete from public.scheduled_posts returning 1) select pg_temp.check('others cannot delete it', (select count(*) = 0 from d));
select pg_temp.expect_error('others cannot share it now', $$select public.share_scheduled_now((select id from public.scheduled_posts limit 1))$$);
reset role;
select pg_temp.act('b2222222-2222-2222-2222-222222222222');
set role authenticated;
select pg_temp.expect_error('others cannot share it now (by id)', format('select public.share_scheduled_now(%L)', (select id from public.scheduled_posts where body = 'Sunset 🌅' limit 1)));

-- Going live
select pg_temp.act('a1111111-1111-1111-1111-111111111111');
select pg_temp.check('nothing is due yet', public.publish_due_scheduled() = 0);
reset role;
update public.scheduled_posts set publish_at = now() - interval '1 minute' where body in ('Sunset 🌅', 'Tea or coffee?') or kind = 'story';
set role authenticated;
select pg_temp.check('3 shared when due', public.publish_due_scheduled() = 3);
reset role;
select pg_temp.check('photo is live with its caption and file', exists (select 1 from public.posts where type = 'photo' and body = 'Sunset 🌅' and media_path like '%/p1.jpg' and author_id = :A and created_at > now() - interval '1 minute'));
select pg_temp.check('poll is live with its options', (select count(*) = 2 from public.poll_options o join public.posts p on p.id = o.post_id where p.body = 'Tea or coffee?'));
select pg_temp.check('story is live for 24 hours from now', exists (select 1 from public.stories where author_id = :A and background = '#7c3aed' and expires_at > now() + interval '23 hours'));
select pg_temp.check('shared items leave the schedule', (select count(*) = 2 from public.scheduled_posts));
select pg_temp.check('author got 3 "shared" notifications', (select count(*) = 3 from public.notifications where recipient_id = :A and actor_id = :A and kind = 'scheduled'));
select pg_temp.check('story notification says story', exists (select 1 from public.notifications where kind = 'scheduled' and excerpt = 'story' and post_id is null));
select pg_temp.check('running again shares nothing twice', public.publish_due_scheduled() = 0);

-- Share now, reschedule
set role authenticated;
select pg_temp.act('a1111111-1111-1111-1111-111111111111');
select pg_temp.check('share now', public.share_scheduled_now((select id from public.scheduled_posts where body = 'Reel later')) is not null);
reset role;
select pg_temp.check('reel is live with its cover', exists (select 1 from public.posts where type = 'reel' and body = 'Reel later' and poster_path like '%/r1.jpg'));
set role authenticated;
select pg_temp.act('a1111111-1111-1111-1111-111111111111');
select public.reschedule_scheduled((select id from public.scheduled_posts where body = 'My cover'), now() + interval '5 days');
select pg_temp.check('rescheduled', (select publish_at > now() + interval '4 days' from public.scheduled_posts where body = 'My cover'));
select pg_temp.expect_error('reschedule into the past refused', $$select public.reschedule_scheduled((select id from public.scheduled_posts where body = 'My cover'), now() - interval '1 hour')$$);
with d as (delete from public.scheduled_posts where body = 'My cover' returning 1) select pg_temp.check('delete your own', (select count(*) = 1 from d));

-- When something can't go live it is marked, not lost
insert into public.scheduled_posts (author_id, kind, story_kind, story_background, publish_at) values (:A, 'story', 'text', '#111111', now() + interval '1 hour');
reset role;
insert into public.stories (author_id, kind, background) select :A, 'text', '#222222' from generate_series(1, 29);
update public.scheduled_posts set publish_at = now() - interval '1 minute' where kind = 'story';
set role authenticated;
select pg_temp.act('a1111111-1111-1111-1111-111111111111');
select pg_temp.check('due item that fails is not counted', public.publish_due_scheduled() = 0);
select pg_temp.check('it is marked failed with the reason', exists (select 1 from public.scheduled_posts where kind = 'story' and status = 'failed' and error like '%stories today%'));

-- Story files waiting to be shared are never cleaned up as orphans
reset role;
insert into public.admins (user_id) values (:B);
insert into storage.objects (bucket_id, name, created_at) values
  ('stories', 'a1111111-1111-1111-1111-111111111111/waiting.jpg', now() - interval '3 days'),
  ('stories', 'a1111111-1111-1111-1111-111111111111/orphan.jpg', now() - interval '3 days');
update public.scheduled_posts set story_kind = 'photo', media_path = 'a1111111-1111-1111-1111-111111111111/waiting.jpg' where kind = 'story';
set role authenticated;
select pg_temp.act('b2222222-2222-2222-2222-222222222222');
select pg_temp.check('clean-up skips the scheduled file but lists a real orphan',
  (select bool_or(path like '%orphan.jpg') and not bool_or(path like '%waiting.jpg') from public.admin_story_cleanup_list()));
