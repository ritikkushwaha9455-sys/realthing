-- Behaviour tests for supabase/schema.sql (464 checks). Run on a LOCAL throwaway database only:
--   createdb rf_test
--   psql -d rf_test -f supabase/tests/local-supabase-stub.sql
--   psql -d rf_test -f supabase/schema.sql
--   psql -d rf_test -f supabase/tests/schema-tests.sql      (every line should start with PASS)
\set ON_ERROR_STOP 1
\pset pager off
\pset tuples_only on
\pset format unaligned
create function pg_temp.act(uid text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', uid, false); end $$;
create function pg_temp.check(label text, ok boolean) returns text language sql as $$ select case when coalesce(ok,false) then 'PASS ' else 'FAIL ' end || label $$;
create function pg_temp.expect_error(label text, stmt text) returns text language plpgsql as $$
begin execute stmt; return 'FAIL ' || label || ' (no error)';
exception when others then return 'PASS ' || label || '  [' || left(sqlerrm, 70) || ']'; end $$;
create function pg_temp.rows_affected(stmt text) returns int language plpgsql as $$
declare n int; begin execute stmt; get diagnostics n = row_count; return n; end $$;

\set A '''11111111-1111-1111-1111-111111111111'''
\set B '''22222222-2222-2222-2222-222222222222'''
\set C '''33333333-3333-3333-3333-333333333333'''

insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
 (:A,'alice@example.com','{"full_name":"Alice Doe","handle":"alice"}', now()),
 (:B,'bob.smith@example.com','{"name":"Bob","handle":"alice"}', now()),
 (:C,'carol@example.com','{"full_name":"Carol","picture":"https://x.test/c.png"}', now()),
 ('44444444-4444-4444-4444-444444444444','x@example.com',null, null);

select pg_temp.check('signup creates 4 profiles + 4 settings rows', (select count(*) from public.profiles)=4 and (select count(*) from public.user_settings)=4);
select pg_temp.check('requested handle used when free', exists(select 1 from public.profiles where id=:A and handle='alice'));
select pg_temp.check('taken handle gets a unique suffix', (select handle from public.profiles where id=:B) ~ '^alice_[0-9]{4}$');
select pg_temp.check('short email prefix padded to 3 chars', (select handle from public.profiles where id='44444444-4444-4444-4444-444444444444')='x00');
select pg_temp.check('Google picture used as avatar', (select avatar_url from public.profiles where id=:C)='https://x.test/c.png');

set role authenticated;
select pg_temp.act('33333333-3333-3333-3333-333333333333');
update public.profiles set is_private = true where id=:C;
insert into public.posts (author_id,type,body) values (:C,'thought','Carol private thought');

select pg_temp.act('11111111-1111-1111-1111-111111111111');
insert into public.posts (author_id,type,body) values (:A,'thought','Hello world');
insert into public.posts (author_id,type,body,media_path) values (:A,'photo','Sunny', '11111111-1111-1111-1111-111111111111/a.jpg');
insert into public.posts (author_id,type,body,media_path) values (:A,'reel','Drive', '11111111-1111-1111-1111-111111111111/r.mp4');
insert into public.posts (author_id,type,body,audio_path,song_title,media_path) values (:A,'song','Vibes', '11111111-1111-1111-1111-111111111111/s.mp3','Late Night','11111111-1111-1111-1111-111111111111/c.png');
select pg_temp.check('create_poll works', public.create_poll('Tea or coffee?', array['Tea','Coffee','Neither']) is not null);

select pg_temp.expect_error('photo without file rejected', $$insert into public.posts (author_id,type,body) values ('11111111-1111-1111-1111-111111111111','photo','no media')$$);
select pg_temp.expect_error('reel without file rejected', $$insert into public.posts (author_id,type,body) values ('11111111-1111-1111-1111-111111111111','reel','no video')$$);
select pg_temp.expect_error('song without mp3 rejected', $$insert into public.posts (author_id,type,body,song_title) values ('11111111-1111-1111-1111-111111111111','song','x','T')$$);
select pg_temp.expect_error('song without title rejected', $$insert into public.posts (author_id,type,body,audio_path) values ('11111111-1111-1111-1111-111111111111','song','x','11111111-1111-1111-1111-111111111111/s.mp3')$$);
select pg_temp.expect_error('photo with video file rejected', $$insert into public.posts (author_id,type,body,media_path) values ('11111111-1111-1111-1111-111111111111','photo','x','11111111-1111-1111-1111-111111111111/a.mp4')$$);
select pg_temp.expect_error('thought with a file rejected', $$insert into public.posts (author_id,type,body,media_path) values ('11111111-1111-1111-1111-111111111111','thought','x','11111111-1111-1111-1111-111111111111/a.jpg')$$);
select pg_temp.expect_error('empty thought rejected', $$insert into public.posts (author_id,type,body) values ('11111111-1111-1111-1111-111111111111','thought','   ')$$);
select pg_temp.expect_error('empty poll question rejected', $$select public.create_poll('  ', array['a','b'])$$);
select pg_temp.check('photo without a caption allowed', pg_temp.rows_affected($$insert into public.posts (author_id,type,body,media_path) values ('11111111-1111-1111-1111-111111111111','photo','', '11111111-1111-1111-1111-111111111111/nocap.jpg')$$)=1);
delete from public.posts where media_path = '11111111-1111-1111-1111-111111111111/nocap.jpg';
select pg_temp.expect_error('caption longer than 500 rejected', $$insert into public.posts (author_id,type,body,media_path) values ('11111111-1111-1111-1111-111111111111','photo',repeat('x',501), '11111111-1111-1111-1111-111111111111/long.jpg')$$);
select pg_temp.expect_error('posting as someone else blocked', $$insert into public.posts (author_id,type,body) values ('22222222-2222-2222-2222-222222222222','thought','impersonate')$$);
select pg_temp.expect_error('file in another user folder rejected', $$insert into public.posts (author_id,type,body,media_path) values ('11111111-1111-1111-1111-111111111111','photo','x','22222222-2222-2222-2222-222222222222/a.jpg')$$);
select pg_temp.expect_error('poll with 1 option rejected', $$select public.create_poll('one?', array['only'])$$);
select pg_temp.expect_error('poll with 5 options rejected', $$select public.create_poll('five?', array['a','b','c','d','e'])$$);
select pg_temp.expect_error('invalid handle rejected', $$update public.profiles set handle='Bad Handle' where id='11111111-1111-1111-1111-111111111111'$$);
select pg_temp.check('editing someone else''s profile changes nothing', pg_temp.rows_affected($$update public.profiles set display_name='hacked' where id='22222222-2222-2222-2222-222222222222'$$)=0);

-- Bob's view
select pg_temp.act('22222222-2222-2222-2222-222222222222');
select pg_temp.check('feed shows 5 alice posts, hides private carol', (select count(*) from public.get_feed('all','ranked',null,20,0))=5);
select pg_temp.check('thought filter includes polls', (select count(*) from public.get_feed('thought','latest',null,20,0))=2);
select pg_temp.check('song filter', (select count(*) from public.get_feed('song','latest',null,20,0))=1);
select pg_temp.check('search by body', (select count(*) from public.get_feed('all','latest','tea',20,0))=1);
select pg_temp.check('search by song title', (select count(*) from public.get_feed('all','latest','late night',20,0))=1);
select pg_temp.check('search by author handle', (select count(*) from public.get_feed('all','latest','alice',20,0))=5);
select pg_temp.check('search with % wildcard is literal', (select count(*) from public.get_feed('all','latest','%',20,0))=0);
select pg_temp.check('following filter empty before following', (select count(*) from public.get_feed('following','latest',null,20,0))=0);
select pg_temp.check('pagination offset', (select count(*) from public.get_feed('all','latest',null,2,4))=1);

insert into public.post_likes (post_id,user_id) select id,:B from public.posts where body='Hello world';
insert into public.comments (post_id,author_id,body) select id,:B,'Nice!' from public.posts where body='Hello world';
insert into public.bookmarks (post_id,user_id) select id,:B from public.posts where body='Sunny';
insert into public.poll_votes (post_id, option_id, user_id) select o.post_id, o.id, :B from public.poll_options o where label='Tea';
select pg_temp.expect_error('second vote on same poll rejected', $$insert into public.poll_votes (post_id, option_id, user_id) select o.post_id, o.id, '22222222-2222-2222-2222-222222222222' from public.poll_options o where label='Coffee'$$);
select pg_temp.expect_error('vote with option from a different poll rejected', $$insert into public.poll_votes (post_id, option_id, user_id) select p.id, (select id from public.poll_options limit 1), '22222222-2222-2222-2222-222222222222' from public.posts p where body='Hello world'$$);
select pg_temp.check('vote count updated', (select vote_count from public.poll_options where label='Tea')=1);
select pg_temp.expect_error('cannot follow yourself', $$insert into public.follows (follower_id, following_id) values ('22222222-2222-2222-2222-222222222222','22222222-2222-2222-2222-222222222222')$$);

insert into public.follows (follower_id, following_id, status) values (:B, :A, 'pending');
select pg_temp.check('following a public account is instant (client status ignored)', (select status from public.follows where follower_id=:B and following_id=:A)='accepted');
select pg_temp.check('following filter shows followed account', (select count(*) from public.get_feed('following','latest',null,20,0))=5);
insert into public.follows (follower_id, following_id, status) values (:B, :C, 'accepted');
select pg_temp.check('following a private account creates a request (client status ignored)', (select status from public.follows where follower_id=:B and following_id=:C)='pending');
select pg_temp.check('private posts hidden while pending', (select count(*) from public.posts where author_id=:C)=0);
select pg_temp.check('requester cannot approve own request', pg_temp.rows_affected($$update public.follows set status='accepted' where follower_id='22222222-2222-2222-2222-222222222222' and following_id='33333333-3333-3333-3333-333333333333'$$)=0);

select pg_temp.act('33333333-3333-3333-3333-333333333333');
select pg_temp.check('carol gets a follow_request notification', exists(select 1 from public.notifications where kind='follow_request' and actor_id=:B));
select pg_temp.check('carol approves', pg_temp.rows_affected($$update public.follows set status='accepted' where follower_id='22222222-2222-2222-2222-222222222222' and following_id='33333333-3333-3333-3333-333333333333'$$)=1);
select pg_temp.check('request notification cleared after approval', not exists(select 1 from public.notifications where kind='follow_request'));

select pg_temp.act('22222222-2222-2222-2222-222222222222');
select pg_temp.check('approved follower sees private posts', (select count(*) from public.posts where author_id=:C)=1);
select pg_temp.check('bob notified of acceptance', exists(select 1 from public.notifications where kind='follow_accept'));
select pg_temp.check('bob sees his own vote', (select count(*) from public.poll_votes)=1);
select pg_temp.check('bob sees his bookmark', (select count(*) from public.bookmarks)=1);

select pg_temp.act('11111111-1111-1111-1111-111111111111');
select pg_temp.check('alice notified: like, comment (with excerpt), follow', (select count(*) from public.notifications)=3 and exists(select 1 from public.notifications where kind='comment' and excerpt='Nice!'));
select pg_temp.check('like and comment counters', exists(select 1 from public.posts where body='Hello world' and like_count=1 and comment_count=1));
select pg_temp.check('others cannot see who voted', (select count(*) from public.poll_votes)=0);
select pg_temp.check('others cannot see bookmarks', (select count(*) from public.bookmarks)=0);
select pg_temp.check('alice reads only her settings', (select count(*) from public.user_settings)=1);
select pg_temp.check('mark all read', pg_temp.rows_affected($$update public.notifications set read_at=now() where read_at is null$$)=3);
select pg_temp.check('post owner can delete a reply on their post', pg_temp.rows_affected($$delete from public.comments where body='Nice!'$$)=1);
select pg_temp.check('comment counter decremented', (select comment_count from public.posts where body='Hello world')=0);
update public.user_settings set notify_likes_replies=false where user_id=:A;

select pg_temp.act('33333333-3333-3333-3333-333333333333');
insert into public.post_likes (post_id,user_id) select id,:C from public.posts where body='Hello world';
select pg_temp.expect_error('duplicate like rejected', $$insert into public.post_likes (post_id,user_id) select id,'33333333-3333-3333-3333-333333333333' from public.posts where body='Hello world'$$);
select pg_temp.act('11111111-1111-1111-1111-111111111111');
select pg_temp.check('likes notification respects the setting', (select count(*) from public.notifications where kind='like')=1);
select pg_temp.check('like counter = 2', (select like_count from public.posts where body='Hello world')=2);

-- Private -> public approves waiting requests
select pg_temp.act('11111111-1111-1111-1111-111111111111');
update public.profiles set is_private=true where id=:A;
insert into public.follows (follower_id, following_id) values (:A, :C);
select pg_temp.act('33333333-3333-3333-3333-333333333333');
update public.profiles set is_private=false where id=:C;
select pg_temp.act('11111111-1111-1111-1111-111111111111');
select pg_temp.check('going public auto-approves pending requests', (select status from public.follows where follower_id=:A and following_id=:C)='accepted');
update public.profiles set is_private=false where id=:A;

-- Deactivation
update public.profiles set deactivated_at = now() where id=:A;
select pg_temp.check('paused user still sees own profile', (select count(*) from public.profiles where id=:A)=1);
select pg_temp.check('paused user still sees own posts', (select count(*) from public.posts where author_id=:A)=5);
reset role;
set role anon;
select pg_temp.act('');
select pg_temp.check('anon: paused profile hidden', not exists(select 1 from public.profiles where id=:A));
select pg_temp.check('anon: paused posts hidden', (select count(*) from public.posts where author_id=:A)=0);
select pg_temp.check('anon: carol now public, post visible', (select count(*) from public.posts where author_id=:C)=1);
select pg_temp.check('anon: can read feed', (select count(*) from public.get_feed('all','ranked',null,20,0))=1);
select pg_temp.check('handle_available: taken', public.handle_available('alice')=false);
select pg_temp.check('handle_available: free', public.handle_available('newname')=true);
select pg_temp.check('handle_available: invalid', public.handle_available('Bad Name')=false);
select pg_temp.expect_error('anon cannot write posts', $$insert into public.posts (author_id,type,body) values ('11111111-1111-1111-1111-111111111111','thought','x')$$);
select pg_temp.expect_error('anon cannot create polls', $$select public.create_poll('x', array['a','b'])$$);
select pg_temp.expect_error('anon cannot read digest data', $$select * from public.weekly_digest_batch()$$);
select pg_temp.expect_error('anon cannot read settings', $$select * from public.user_settings$$);
reset role;
set role authenticated;
select pg_temp.act('22222222-2222-2222-2222-222222222222');
select pg_temp.expect_error('logged-in users cannot read digest data', $$select * from public.weekly_digest_batch()$$);
select pg_temp.expect_error('notification helper not callable', $$select public.create_notification('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222','follow')$$);
reset role;

-- Reactivate alice so the digest has something; service role can read digest
update public.profiles set deactivated_at = null where id=:A;
update public.user_settings set weekly_digest = true where user_id=:B;
set role service_role;
select pg_temp.check('digest returns bob with posts from people he follows', exists(select 1 from public.weekly_digest_batch() where user_id=:B and jsonb_array_length(posts) >= 1));
reset role;

-- Storage
insert into storage.objects (bucket_id, name) values
 ('post-media','33333333-3333-3333-3333-333333333333/p.jpg'),
 ('post-media','11111111-1111-1111-1111-111111111111/a.jpg'),
 ('post-media','weird/notuuid.jpg'),
 ('avatars','11111111-1111-1111-1111-111111111111/me.jpg');
update public.profiles set is_private=true where id=:C;
set role anon;
select pg_temp.act('');
select pg_temp.check('anon sees public user media only (no private, no malformed, no avatars rows)', (select string_agg(name, ',') from storage.objects)='11111111-1111-1111-1111-111111111111/a.jpg');
reset role;
set role authenticated;
select pg_temp.act('22222222-2222-2222-2222-222222222222');
select pg_temp.check('approved follower sees private media', (select count(*) from storage.objects where bucket_id='post-media')=2);
select pg_temp.expect_error('cannot upload into another user folder', $$insert into storage.objects (bucket_id, name) values ('post-media','11111111-1111-1111-1111-111111111111/evil.jpg')$$);
select pg_temp.check('can upload into own folder', pg_temp.rows_affected($$insert into storage.objects (bucket_id, name) values ('post-media','22222222-2222-2222-2222-222222222222/ok.jpg')$$)=1);
select pg_temp.check('cannot delete another user file', pg_temp.rows_affected($$delete from storage.objects where name='11111111-1111-1111-1111-111111111111/a.jpg'$$)=0);
reset role;

-- Cascades
delete from auth.users where id=:B;
select pg_temp.check('deleting a user removes profile, follows, likes', not exists(select 1 from public.profiles where id=:B) and not exists(select 1 from public.follows where follower_id=:B) and not exists(select 1 from public.post_likes where user_id=:B));

-- ---------------------------------------------------------------------------
-- Moderation
-- ---------------------------------------------------------------------------
\set D '''55555555-5555-5555-5555-555555555555'''
insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values (:D,'dana@example.com','{"full_name":"Dana","handle":"dana"}', now());
insert into public.admins (user_id) values (:A);

set role authenticated;
select pg_temp.act('55555555-5555-5555-5555-555555555555');
select pg_temp.check('non-admin: is_admin() false', public.is_admin() = false);
select pg_temp.check('user can report a post', pg_temp.rows_affected($$insert into public.reports (post_id, reporter_id, reason, details) select id, '55555555-5555-5555-5555-555555555555', 'copyright', 'my song' from public.posts where body='Vibes'$$)=1);
select pg_temp.expect_error('same user cannot report twice', $$insert into public.reports (post_id, reporter_id, reason) select id, '55555555-5555-5555-5555-555555555555', 'spam' from public.posts where body='Vibes'$$);
select pg_temp.expect_error('cannot report as someone else', $$insert into public.reports (post_id, reporter_id, reason) select id, '33333333-3333-3333-3333-333333333333', 'spam' from public.posts where body='Sunny'$$);
select pg_temp.expect_error('invalid reason rejected', $$insert into public.reports (post_id, reporter_id, reason) select id, '55555555-5555-5555-5555-555555555555', 'boring' from public.posts where body='Sunny'$$);
select pg_temp.expect_error('cannot pre-resolve own report', $$insert into public.reports (post_id, reporter_id, reason, status) select id, '55555555-5555-5555-5555-555555555555', 'spam', 'dismissed' from public.posts where body='Sunny'$$);
select pg_temp.check('reporter sees only own reports', (select count(*) from public.reports)=1);
select pg_temp.check('non-admin cannot dismiss reports', pg_temp.rows_affected($$update public.reports set status='dismissed'$$)=0);
select pg_temp.check('non-admin cannot delete others posts', pg_temp.rows_affected($$delete from public.posts where body='Sunny'$$)=0);
select pg_temp.expect_error('admins table not readable via API', $$select * from public.admins$$);
select pg_temp.expect_error('cannot make yourself admin', $$insert into public.admins (user_id) values ('55555555-5555-5555-5555-555555555555')$$);

select pg_temp.act('33333333-3333-3333-3333-333333333333');
select pg_temp.expect_error('cannot report your own post', $$insert into public.reports (post_id, reporter_id, reason) select id, '33333333-3333-3333-3333-333333333333', 'spam' from public.posts where author_id='33333333-3333-3333-3333-333333333333'$$);
insert into public.reports (post_id, reporter_id, reason) select id, :C, 'spam' from public.posts where body='Sunny';

select pg_temp.act('11111111-1111-1111-1111-111111111111');
select pg_temp.check('admin: is_admin() true', public.is_admin());
select pg_temp.check('admin sees all open reports', (select count(*) from public.reports where status='open')=2);
select pg_temp.check('admin sees private-account posts for review', (select count(*) from public.posts where author_id=:C)=1);
select pg_temp.check('admin dismisses a report', pg_temp.rows_affected($$update public.reports set status='dismissed', resolved_at=now() where reason='spam'$$)=1);
select pg_temp.check('admin removes a reported post', pg_temp.rows_affected($$delete from public.posts where body='Vibes'$$)=1);
select pg_temp.check('its reports are removed with it', (select count(*) from public.reports where reason='copyright')=0);
select pg_temp.check('admin can delete another user''s post file', pg_temp.rows_affected($$delete from storage.objects where name='33333333-3333-3333-3333-333333333333/p.jpg'$$)=1);
reset role;

-- ---------------------------------------------------------------------------
-- Admin dashboard
-- ---------------------------------------------------------------------------
update auth.users set raw_app_meta_data = '{"providers":["google"]}', last_sign_in_at = now() where id = :C;
update auth.users set last_sign_in_at = now() - interval '2 days' where id = :A;
set role authenticated;
select pg_temp.act('55555555-5555-5555-5555-555555555555');
select pg_temp.expect_error('non-admin cannot read dashboard numbers', $$select public.admin_stats('Asia/Kolkata')$$);
select pg_temp.expect_error('non-admin cannot list users and emails', $$select * from public.admin_users()$$);
select pg_temp.act('11111111-1111-1111-1111-111111111111');
select pg_temp.check('dashboard: member total', (public.admin_stats('Asia/Kolkata') ->> 'users_total')::int = 4);
select pg_temp.check('dashboard: Google vs email split', (s ->> 'google_users')::int = 1 and (s ->> 'email_users')::int = 3) from (select public.admin_stats('Asia/Kolkata') s) x;
select pg_temp.check('dashboard: logged in today', (public.admin_stats('Asia/Kolkata') ->> 'logins_today')::int = 1);
select pg_temp.check('dashboard: active this week', (public.admin_stats('Asia/Kolkata') ->> 'active_7d')::int = 2);
select pg_temp.check('dashboard: 14 days of chart data', jsonb_array_length(s -> 'signups_by_day') = 14 and jsonb_array_length(s -> 'posts_by_day') = 14) from (select public.admin_stats('Asia/Kolkata') s) x;
select pg_temp.check('dashboard: today''s signups in the chart', ((public.admin_stats('Asia/Kolkata') -> 'signups_by_day' -> 13) ->> 'count')::int = 4);
select pg_temp.check('dashboard: posts by type', (public.admin_stats('UTC') -> 'posts_by_type' ->> 'thought')::int >= 1);
select pg_temp.check('dashboard: unknown time zone falls back to UTC', public.admin_stats('Not/AZone') ->> 'timezone' = 'UTC');
select pg_temp.check('users list: email + sign-in method', exists (select 1 from public.admin_users() where handle = 'carol' and email = 'carol@example.com' and providers = array['google']));
select pg_temp.check('users list: most recent login first', (select handle from public.admin_users() limit 1) = 'carol');
select pg_temp.check('users list: search by email', (select count(*) from public.admin_users('dana@')) = 1);
select pg_temp.check('users list: % in search is literal', (select count(*) from public.admin_users('%')) = 0);
select pg_temp.check('users list: marks admins', (select is_admin from public.admin_users('alice') limit 1));
select pg_temp.check('users list: newest order + limit', (select count(*) from public.admin_users(null, 'newest', 2, 0)) = 2);
reset role;
set role anon;
select pg_temp.act('');
select pg_temp.expect_error('logged-out visitors cannot call the dashboard', $$select public.admin_stats()$$);
reset role;

-- ---------------------------------------------------------------------------
-- Visitor counts + richer dashboard numbers
-- ---------------------------------------------------------------------------
set role anon;
select pg_temp.act('');
select public.track_view('99999999-9999-4999-8999-999999999999', 'home', 'google.com', 'mobile');
select public.track_view('99999999-9999-4999-8999-999999999999', 'home', 'google.com', 'mobile');
select public.track_view('99999999-9999-4999-8999-999999999999', 'post', 'direct', 'mobile');
select public.track_view('88888888-8888-4888-8888-888888888888', 'weird<script>', 'Bad Source!!', 'toaster');
select pg_temp.expect_error('visitors cannot read the visits table', $$select * from public.page_views$$);
select pg_temp.expect_error('visitors cannot read visitor numbers', $$select public.admin_traffic()$$);
reset role;
set role authenticated;
select pg_temp.act('55555555-5555-5555-5555-555555555555');
select public.track_view('77777777-7777-4777-8777-777777777777', 'settings', 'direct', 'desktop');
select pg_temp.expect_error('non-admin cannot read visitor numbers', $$select public.admin_traffic('Asia/Kolkata')$$);
select pg_temp.act('11111111-1111-1111-1111-111111111111');
select pg_temp.check('visitors today', (public.admin_traffic('Asia/Kolkata') ->> 'visitors_today')::int = 3);
select pg_temp.check('visits today (same page twice counts once)', (public.admin_traffic('Asia/Kolkata') ->> 'visits_today')::int = 4);
select pg_temp.check('signed-in visitors this week', (public.admin_traffic('Asia/Kolkata') ->> 'signed_in_7d')::int = 1);
select pg_temp.check('top pages', jsonb_array_length(public.admin_traffic('Asia/Kolkata') -> 'top_pages') = 4);
select pg_temp.check('traffic sources', exists (select 1 from jsonb_array_elements(public.admin_traffic('Asia/Kolkata') -> 'sources') e where e ->> 'name' = 'google.com'));
select pg_temp.check('devices', (t -> 'devices' ->> 'mobile')::int = 1 and (t -> 'devices' ->> 'desktop')::int = 2) from (select public.admin_traffic('Asia/Kolkata') t) x;
select pg_temp.check('14 days of visitor chart', jsonb_array_length(public.admin_traffic('Asia/Kolkata') -> 'visitors_by_day') = 14);
select pg_temp.check('stats: saves, votes, follows, storage', (s ? 'saves_total') and (s ? 'votes_total') and (s ? 'follows_total') and (s ->> 'storage_bytes')::bigint > 0) from (select public.admin_stats('Asia/Kolkata') s) x;
select pg_temp.check('stats: top posts + most active members', jsonb_typeof(s -> 'top_posts') = 'array' and jsonb_array_length(s -> 'active_members') >= 1) from (select public.admin_stats('Asia/Kolkata') s) x;
reset role;
select pg_temp.check('bad visitor input is cleaned (page, source, device)', exists (select 1 from public.page_views where visitor_id = '88888888-8888-4888-8888-888888888888' and page = 'other' and source = 'other' and device = 'desktop'));
select pg_temp.check('signed-in visit remembers the member', exists (select 1 from public.page_views where page = 'settings' and user_id = '55555555-5555-5555-5555-555555555555'));

-- ---------------------------------------------------------------------------
-- Messages
-- ---------------------------------------------------------------------------
set role authenticated;
select pg_temp.act('11111111-1111-1111-1111-111111111111');
select public.start_conversation('55555555-5555-5555-5555-555555555555') as conv \gset
select pg_temp.check('chat: starting again reuses the same conversation', public.start_conversation('55555555-5555-5555-5555-555555555555') = :'conv');
select pg_temp.expect_error('chat: cannot message yourself', $$select public.start_conversation('11111111-1111-1111-1111-111111111111')$$);
select pg_temp.check('chat: empty new chat shows in my inbox only', (select count(*) from public.list_conversations()) = 1);
select (public.send_message(:'conv', 'aaaaaaaa-0000-4000-8000-00000000c001', '  Hi Dana  ')).id as m1 \gset
select pg_temp.check('chat: message saved (trimmed)', (select body from public.messages where client_id = 'aaaaaaaa-0000-4000-8000-00000000c001') = 'Hi Dana');
select public.send_message(:'conv', 'aaaaaaaa-0000-4000-8000-00000000c001', 'Hi Dana');
select pg_temp.check('chat: retrying the same send makes no duplicate', (select count(*) from public.messages where conversation_id = :'conv') = 1);
select pg_temp.expect_error('chat: empty message rejected', $$select public.send_message('$$ || :'conv' || $$', gen_random_uuid(), '   ')$$);
select pg_temp.expect_error('chat: 2001-character message rejected', $$select public.send_message('$$ || :'conv' || $$', gen_random_uuid(), repeat('x', 2001))$$);
select pg_temp.expect_error('chat: no direct inserts (only the safe function)', $$insert into public.messages (conversation_id, sender_id, client_id, body) values ('$$ || :'conv' || $$', '11111111-1111-1111-1111-111111111111', gen_random_uuid(), 'sneaky')$$);
select pg_temp.expect_error('chat: photo path must belong to this chat', $$select public.send_message('$$ || :'conv' || $$', gen_random_uuid(), '', 'someone-else/x.jpg')$$);

-- an outsider sees nothing and cannot write
select pg_temp.act('44444444-4444-4444-4444-444444444444');
select pg_temp.check('chat: outsider cannot read the messages', (select count(*) from public.messages) = 0);
select pg_temp.check('chat: outsider cannot see the conversation', (select count(*) from public.conversations) = 0 and (select count(*) from public.list_conversations()) = 0);
select pg_temp.expect_error('chat: outsider cannot send into it', $$select public.send_message('$$ || :'conv' || $$', gen_random_uuid(), 'hello?')$$);
select pg_temp.expect_error('chat: outsider cannot mark it read or edit', $$select public.edit_message('$$ || :'m1' || $$', 'hacked')$$);

-- the other person: inbox, unread, read receipts
select pg_temp.act('55555555-5555-5555-5555-555555555555');
select pg_temp.check('chat: recipient sees it with 1 unread', (select unread from public.list_conversations() where conversation_id = :'conv') = 1 and public.unread_message_total() = 1);
select pg_temp.check('chat: inbox shows the other person and last message', exists (select 1 from public.list_conversations() where other_handle = 'alice' and last_body = 'Hi Dana'));
select public.mark_conversation_read(:'conv');
select pg_temp.check('chat: reading clears the unread count', public.unread_message_total() = 0);
select pg_temp.check('chat: Seen is shared through receipts (not the private read position)', (select count(*) from public.read_receipts where conversation_id = :'conv') = 1 and (select count(*) from public.conversation_members where conversation_id = :'conv') = 1);
select pg_temp.expect_error('chat: cannot edit someone else''s message', $$select public.edit_message('$$ || :'m1' || $$', 'changed')$$);
select pg_temp.expect_error('chat: cannot delete someone else''s message', $$select public.delete_message('$$ || :'m1' || $$')$$);
select public.send_message(:'conv', 'bbbbbbbb-0000-4000-8000-00000000c002', 'Hey Alice!');
select public.set_conversation_muted(:'conv', true);

select pg_temp.act('11111111-1111-1111-1111-111111111111');
select pg_temp.check('chat: sender can edit (marked edited)', (select edited_at is not null and body = 'Hi Dana!' from public.edit_message(:'m1', 'Hi Dana!')));
select pg_temp.check('chat: delete for everyone blanks the message', (select deleted_at is not null and body = '' from public.delete_message(:'m1')));
select pg_temp.check('chat: deleted messages don''t count as unread', public.unread_message_total() = 1);

-- message privacy
select pg_temp.act('55555555-5555-5555-5555-555555555555');
select pg_temp.check('chat: muted chat leaves the badge', public.unread_message_total() = 0);
update public.user_settings set message_privacy = 'nobody' where user_id = '55555555-5555-5555-5555-555555555555';
select pg_temp.act('44444444-4444-4444-4444-444444444444');
select pg_temp.expect_error('privacy "Nobody": new chats refused', $$select public.start_conversation('55555555-5555-5555-5555-555555555555')$$);
select pg_temp.act('55555555-5555-5555-5555-555555555555');
update public.user_settings set message_privacy = 'following' where user_id = '55555555-5555-5555-5555-555555555555';
select pg_temp.act('44444444-4444-4444-4444-444444444444');
select pg_temp.expect_error('privacy "People I follow": strangers refused', $$select public.start_conversation('55555555-5555-5555-5555-555555555555')$$);
reset role;
insert into public.follows (follower_id, following_id, status) values ('55555555-5555-5555-5555-555555555555', '44444444-4444-4444-4444-444444444444', 'accepted') on conflict do nothing;
set role authenticated;
select pg_temp.act('44444444-4444-4444-4444-444444444444');
select pg_temp.check('privacy "People I follow": people they follow get through', public.start_conversation('55555555-5555-5555-5555-555555555555') is not null);
select pg_temp.expect_error('privacy setting only accepts the 3 choices', $$update public.user_settings set message_privacy = 'friends' where user_id = '44444444-4444-4444-4444-444444444444'$$);

-- blocking
select pg_temp.act('11111111-1111-1111-1111-111111111111');
insert into public.blocks (blocker_id, blocked_id) values ('11111111-1111-1111-1111-111111111111', '55555555-5555-5555-5555-555555555555');
select pg_temp.expect_error('block: you cannot send to someone you blocked', $$select public.send_message('$$ || :'conv' || $$', gen_random_uuid(), 'hi again')$$);
select pg_temp.check('block: inbox marks them as blocked', (select blocked_by_me from public.list_conversations() where conversation_id = :'conv'));
select pg_temp.act('55555555-5555-5555-5555-555555555555');
select pg_temp.expect_error('block: the blocked person cannot send either', $$select public.send_message('$$ || :'conv' || $$', gen_random_uuid(), 'why?')$$);
select pg_temp.check('block: blocked person cannot see the block list', (select count(*) from public.blocks) = 0);
select pg_temp.expect_error('block: cannot block on someone else''s behalf', $$insert into public.blocks (blocker_id, blocked_id) values ('11111111-1111-1111-1111-111111111111', '44444444-4444-4444-4444-444444444444')$$);
select pg_temp.act('11111111-1111-1111-1111-111111111111');
delete from public.blocks where blocked_id = '55555555-5555-5555-5555-555555555555';
select pg_temp.check('block: unblocking allows messages again', (select id is not null from public.send_message(:'conv', gen_random_uuid(), 'Back!')));

-- delete conversation = clear history for me only
select public.clear_conversation(:'conv');
select pg_temp.check('clear: history hidden for me', (select count(*) from public.messages where conversation_id = :'conv') = 0);
select pg_temp.act('55555555-5555-5555-5555-555555555555');
select pg_temp.check('clear: the other person still has it', (select count(*) from public.messages where conversation_id = :'conv') = 3);

-- rate limit
select pg_temp.act('11111111-1111-1111-1111-111111111111');
select count(public.send_message(:'conv', gen_random_uuid(), 'flood ' || g)) from generate_series(1, 18) g;
select pg_temp.expect_error('rate limit: 21st message in 30 seconds is refused', $$select public.send_message('$$ || :'conv' || $$', gen_random_uuid(), 'one too many')$$);
reset role;

-- chat photos (storage)
set role authenticated;
select pg_temp.act('11111111-1111-1111-1111-111111111111');
select pg_temp.check('photos: a member can upload into their chat folder', pg_temp.rows_affected($$insert into storage.objects (bucket_id, name, owner) values ('chat-media', '$$ || :'conv' || $$/11111111-1111-1111-1111-111111111111/a.jpg', '11111111-1111-1111-1111-111111111111')$$) = 1);
select pg_temp.expect_error('photos: cannot upload as someone else', $$insert into storage.objects (bucket_id, name) values ('chat-media', '$$ || :'conv' || $$/55555555-5555-5555-5555-555555555555/b.jpg')$$);
select pg_temp.act('44444444-4444-4444-4444-444444444444');
select pg_temp.check('photos: outsiders cannot see chat photos', (select count(*) from storage.objects where bucket_id = 'chat-media') = 0);
select pg_temp.expect_error('photos: outsiders cannot upload into the chat', $$insert into storage.objects (bucket_id, name) values ('chat-media', '$$ || :'conv' || $$/44444444-4444-4444-4444-444444444444/c.jpg')$$);
select pg_temp.act('55555555-5555-5555-5555-555555555555');
select pg_temp.check('photos: a file not sent in any message stays private to its uploader', (select count(*) from storage.objects where bucket_id = 'chat-media') = 0);
reset role;
select pg_temp.check('chat-media bucket is private', (select not public from storage.buckets where id = 'chat-media'));

-- ---------------------------------------------------------------------------
-- Messages v2: receipts, replies, edit window, unsend, delete for me, reports
-- ---------------------------------------------------------------------------
set role authenticated;
select pg_temp.act('44444444-4444-4444-4444-444444444444');
select public.start_conversation('55555555-5555-5555-5555-555555555555') as conv2 \gset
select (public.send_message(:'conv2', 'eeeeeeee-0000-4000-8000-000000000001', 'First from x00')).id as x1 \gset
select (public.send_message(:'conv2', 'eeeeeeee-0000-4000-8000-000000000002', 'Replying to myself', null, :'x1')).id as x2 \gset
select pg_temp.check('reply: stored with the original message id', (select reply_to_id from public.messages where id = :'x2') = :'x1');
select pg_temp.expect_error('reply: cannot point at a message from another chat', $$select public.send_message('$$ || :'conv2' || $$', gen_random_uuid(), 'x', null, '$$ || :'m1' || $$')$$);
select pg_temp.check('sent: a stored message has updated_at', (select updated_at is not null from public.messages where id = :'x1'));

select pg_temp.act('55555555-5555-5555-5555-555555555555');
select public.ack_delivered(:'conv2', now());
select pg_temp.act('44444444-4444-4444-4444-444444444444');
select pg_temp.check('delivered: sender sees the recipient received it (not yet seen)', (select delivered_up_to is not null and seen_up_to is null from public.read_receipts where conversation_id = :'conv2' and user_id = '55555555-5555-5555-5555-555555555555'));
select pg_temp.act('55555555-5555-5555-5555-555555555555');
select public.mark_conversation_read(:'conv2');
select pg_temp.act('44444444-4444-4444-4444-444444444444');
select pg_temp.check('seen: after the recipient opens the chat', (select seen_up_to >= (select max(created_at) from public.messages where id in (:'x1', :'x2')) from public.read_receipts where conversation_id = :'conv2' and user_id = '55555555-5555-5555-5555-555555555555'));
select pg_temp.check('privacy: the other person''s read position / mute are not readable', (select count(*) from public.conversation_members where conversation_id = :'conv2' and user_id = '55555555-5555-5555-5555-555555555555') = 0);
select pg_temp.expect_error('receipts cannot be forged (insert)', $$insert into public.read_receipts (conversation_id, user_id, seen_up_to) values ('$$ || :'conv2' || $$', ''55555555-5555-5555-5555-555555555555'', now())$$);
select pg_temp.expect_error('receipts cannot be changed directly (update)', $$update public.read_receipts set seen_up_to = now()$$);
select pg_temp.act('11111111-1111-1111-1111-111111111111');
select pg_temp.check('outsiders cannot see receipts', (select count(*) from public.read_receipts where conversation_id = :'conv2') = 0);
select pg_temp.expect_error('outsiders cannot mark the chat read', $$select public.mark_conversation_read('$$ || :'conv2' || $$')$$);
select pg_temp.expect_error('outsiders cannot confirm delivery', $$select public.ack_delivered('$$ || :'conv2' || $$', now())$$);

-- read receipts switched off
reset role;
update public.user_settings set read_receipts = false where user_id = '55555555-5555-5555-5555-555555555555';
set role authenticated;
select pg_temp.act('44444444-4444-4444-4444-444444444444');
select (public.send_message(:'conv2', 'eeeeeeee-0000-4000-8000-000000000003', 'Are you there?')).id as x4 \gset
select pg_temp.act('55555555-5555-5555-5555-555555555555');
select public.mark_conversation_read(:'conv2');
select pg_temp.check('receipts off: unread still clears for the reader', (select unread from public.list_conversations() where conversation_id = :'conv2') = 0);
select pg_temp.act('44444444-4444-4444-4444-444444444444');
select pg_temp.check('receipts off: "Seen" does not move forward', (select seen_up_to < (select created_at from public.messages where id = :'x4') from public.read_receipts where conversation_id = :'conv2' and user_id = '55555555-5555-5555-5555-555555555555'));
select pg_temp.check('receipts off: "Delivered" still works', (select delivered_up_to >= (select created_at from public.messages where id = :'x4') from public.read_receipts where conversation_id = :'conv2' and user_id = '55555555-5555-5555-5555-555555555555'));

-- edit window
select pg_temp.check('edit: allowed within 15 minutes', (select edited_at is not null from public.edit_message(:'x1', 'First (edited)')));
reset role;
update public.messages set created_at = now() - interval '16 minutes' where id = :'x2';
set role authenticated;
select pg_temp.act('44444444-4444-4444-4444-444444444444');
select pg_temp.expect_error('edit: refused after 15 minutes', $$select public.edit_message('$$ || :'x2' || $$', 'too late')$$);

-- unsend
select pg_temp.check('unsend: text wiped and marked unsent', (select deleted_at is not null and body = '' and image_path is null from public.unsend_message(:'x1')));
select pg_temp.expect_error('unsend: unsent messages cannot be edited', $$select public.edit_message('$$ || :'x1' || $$', 'back?')$$);
select pg_temp.act('55555555-5555-5555-5555-555555555555');
select pg_temp.check('unsend: the recipient gets no content through the API', (select body = '' and deleted_at is not null from public.messages where id = :'x1'));
select pg_temp.expect_error('unsend: only the sender can unsend', $$select public.unsend_message('$$ || :'x4' || $$')$$);

-- delete for me
select public.hide_message(:'x2');
select pg_temp.check('delete for me: gone from my view', (select count(*) from public.messages where id = :'x2') = 0);
select pg_temp.check('delete for me: skipped in my inbox preview', (select last_body from public.list_conversations() where conversation_id = :'conv2') = 'Are you there?');
select pg_temp.act('44444444-4444-4444-4444-444444444444');
select pg_temp.check('delete for me: the other person still has it', (select count(*) from public.messages where id = :'x2') = 1);
select pg_temp.act('11111111-1111-1111-1111-111111111111');
select pg_temp.expect_error('delete for me: outsiders cannot hide messages', $$select public.hide_message('$$ || :'x2' || $$')$$);

-- reports
select pg_temp.act('55555555-5555-5555-5555-555555555555');
select public.report_message(:'x4', 'spam');
select public.report_message(:'x4', 'spam');
select pg_temp.check('report: saved once even if sent twice', (select count(*) from public.message_reports where message_id = :'x4') = 1);
select pg_temp.expect_error('report: reason must be one of the list', $$select public.report_message('$$ || :'x4' || $$', 'nonsense')$$);
select pg_temp.act('11111111-1111-1111-1111-111111111111');
select pg_temp.expect_error('report: outsiders cannot report', $$select public.report_message('$$ || :'x4' || $$', 'spam')$$);
select pg_temp.check('report: moderators (admins) can read reports', (select count(*) from public.message_reports) = 1);
select pg_temp.act('44444444-4444-4444-4444-444444444444');
select pg_temp.check('report: the reported person cannot see who reported them', (select count(*) from public.message_reports) = 0);

-- photo access follows the message
select pg_temp.act('44444444-4444-4444-4444-444444444444');
insert into storage.objects (bucket_id, name, owner) values ('chat-media', :'conv2' || '/44444444-4444-4444-4444-444444444444/p.jpg', '44444444-4444-4444-4444-444444444444');
select (public.send_message(:'conv2', 'eeeeeeee-0000-4000-8000-000000000005', '', :'conv2' || '/44444444-4444-4444-4444-444444444444/p.jpg')).id as x5 \gset
select pg_temp.act('55555555-5555-5555-5555-555555555555');
select pg_temp.check('photo: the recipient can open a sent photo', (select count(*) from storage.objects where bucket_id = 'chat-media' and name like '%/p.jpg') = 1);
select pg_temp.act('44444444-4444-4444-4444-444444444444');
select public.unsend_message(:'x5');
select pg_temp.act('55555555-5555-5555-5555-555555555555');
select pg_temp.check('photo: access removed for the recipient after unsend', (select count(*) from storage.objects where bucket_id = 'chat-media' and name like '%/p.jpg') = 0);
select pg_temp.act('44444444-4444-4444-4444-444444444444');
select pg_temp.check('photo: the sender can still see (and delete) their own file', (select count(*) from storage.objects where bucket_id = 'chat-media' and name like '%/p.jpg') = 1);
reset role;

-- ---------------------------------------------------------------------------
-- Usernames, comment replies/edits, reel posters
-- ---------------------------------------------------------------------------
set role authenticated;
select pg_temp.act('11111111-1111-1111-1111-111111111111');
select pg_temp.check('username check: available', public.check_handle('alice.new') = 'available');
select pg_temp.check('username check: current', public.check_handle('ALICE') = 'current');
select pg_temp.check('username check: taken (case-insensitive)', public.check_handle('Dana') = 'taken');
select pg_temp.check('username check: reserved', public.check_handle('admin') = 'reserved' and public.check_handle('realfeed_support') = 'reserved');
select pg_temp.check('username check: invalid formats', public.check_handle('ab') = 'invalid' and public.check_handle('has space') = 'invalid' and public.check_handle('.dot') = 'invalid' and public.check_handle('dot.') = 'invalid' and public.check_handle('a..b') = 'invalid' and public.check_handle(repeat('a', 31)) = 'invalid' and public.check_handle('emoji😀') = 'invalid');
select pg_temp.check('username check: 30 characters with . and _ is fine', public.check_handle('a.b_' || repeat('c', 26)) = 'available');
select (select count(*) from public.posts where author_id = '11111111-1111-1111-1111-111111111111') as alice_posts \gset
select pg_temp.check('change username: returns the lowercase name', public.change_handle('Alice.New') = 'alice.new');
select pg_temp.check('change username: saved lowercase', (select handle from public.profiles where id = '11111111-1111-1111-1111-111111111111') = 'alice.new');
select pg_temp.check('change username: posts stay with the same account', (select count(*) from public.posts p join public.profiles a on a.id = p.author_id where a.handle = 'alice.new') = :alice_posts);
select pg_temp.check('change username: chats stay with the same account', (select count(*) from public.conversation_members where user_id = '11111111-1111-1111-1111-111111111111') >= 1);
select pg_temp.check('old username link redirects', public.resolve_handle('alice') = 'alice.new' and public.resolve_handle('ALICE.NEW') = 'alice.new');
select pg_temp.expect_error('change username: taken name refused', $$select public.change_handle('dana')$$);
select pg_temp.expect_error('change username: reserved name refused', $$select public.change_handle('support')$$);
select pg_temp.expect_error('change username: invalid name refused', $$select public.change_handle('no spaces please')$$);
select pg_temp.expect_error('the rules also apply to direct API updates (reserved)', $$update public.profiles set handle = 'moderator' where id = '11111111-1111-1111-1111-111111111111'$$);
select pg_temp.expect_error('the rules also apply to direct API updates (format)', $$update public.profiles set handle = 'Bad Name!' where id = '11111111-1111-1111-1111-111111111111'$$);
select pg_temp.check('nobody can change someone else''s username', pg_temp.rows_affected($$update public.profiles set handle = 'hijacked' where id = '55555555-5555-5555-5555-555555555555'$$) = 0 and (select handle from public.profiles where id = '55555555-5555-5555-5555-555555555555') = 'dana');
select pg_temp.expect_error('username history is not readable through the API', $$select * from public.handle_history$$);
select pg_temp.act('44444444-4444-4444-4444-444444444444');
select pg_temp.check('a freed old username can be claimed by someone else', public.change_handle('alice') = 'alice');
select pg_temp.check('…and then the name points to its new owner', public.resolve_handle('alice') = 'alice');
select pg_temp.act('11111111-1111-1111-1111-111111111111');
select public.change_handle('alice.two'); select public.change_handle('alice.three'); select public.change_handle('alice.four'); select public.change_handle('alice.five');
select pg_temp.expect_error('change username: a 6th change in one day is refused', $$select public.change_handle('alice.six')$$);
reset role;
update public.handle_changes set changed_at = now() - interval '2 days' where user_id = '11111111-1111-1111-1111-111111111111';
set role anon;
select pg_temp.act('');
select pg_temp.check('logged-out visitors can follow old links too', public.resolve_handle('alice.new') = 'alice.five');
select pg_temp.expect_error('logged-out visitors cannot change usernames', $$select public.change_handle('ghost')$$);
reset role;

-- comment replies + edits
set role authenticated;
select pg_temp.act('55555555-5555-5555-5555-555555555555');
select (select id from public.posts where author_id = '11111111-1111-1111-1111-111111111111' order by created_at limit 1) as apost \gset
insert into public.comments (post_id, author_id, body) values (:'apost', '55555555-5555-5555-5555-555555555555', 'Top-level from Dana') returning id as c1 \gset
insert into public.comments (post_id, author_id, body, parent_id) values (:'apost', '55555555-5555-5555-5555-555555555555', 'A reply', :'c1') returning id as c2 \gset
select pg_temp.check('comment reply stored with its parent', (select parent_id from public.comments where id = :'c2') = :'c1');
select pg_temp.expect_error('replies are one level deep', $$insert into public.comments (post_id, author_id, body, parent_id) values ('$$ || :'apost' || $$', '55555555-5555-5555-5555-555555555555', 'nested', '$$ || :'c2' || $$')$$);
select public.edit_comment(:'c1', 'Top-level (edited)');
select pg_temp.check('edit own comment (marked edited)', (select body = 'Top-level (edited)' and edited_at is not null from public.comments where id = :'c1'));
select pg_temp.act('44444444-4444-4444-4444-444444444444');
select pg_temp.expect_error('cannot edit someone else''s comment', $$select public.edit_comment('$$ || :'c1' || $$', 'hijack')$$);
reset role;
select pg_temp.expect_error('poster frames only on reels', $$update public.posts set poster_path = 'x/p.jpg' where type = 'photo'$$);
select pg_temp.check('reel can have a poster frame', pg_temp.rows_affected($$update public.posts set poster_path = media_path || '.jpg' where type = 'reel'$$) >= 0);

-- ---------------------------------------------------------------------------
-- Verified accounts (blue tick)
-- ---------------------------------------------------------------------------
set role authenticated;
select pg_temp.act('55555555-5555-5555-5555-555555555555');
select pg_temp.expect_error('users cannot verify themselves through the API', $$update public.profiles set is_verified = true where id = '55555555-5555-5555-5555-555555555555'$$);
select pg_temp.expect_error('users cannot set their own verified category', $$update public.profiles set verified_category = 'creator' where id = '55555555-5555-5555-5555-555555555555'$$);
select pg_temp.check('normal profile edits still work', pg_temp.rows_affected($$update public.profiles set bio = 'hello' where id = '55555555-5555-5555-5555-555555555555'$$) = 1);
select pg_temp.expect_error('non-admins cannot grant verification', $$select public.admin_set_verified('55555555-5555-5555-5555-555555555555', true, 'creator')$$);
select pg_temp.expect_error('non-admins cannot open the review queue', $$select public.admin_verification_overview()$$);
select (public.request_verification('creator', 'I make short films', 'https://example.com/dana')).id as vr1 \gset
select pg_temp.check('request saved as pending', (select status from public.verification_requests where id = :'vr1') = 'pending');
select pg_temp.expect_error('one open request at a time', $$select public.request_verification('business')$$);
select pg_temp.expect_error('cannot approve your own request', $$select public.admin_decide_verification('$$ || :'vr1' || $$', true)$$);
select pg_temp.check('no tick while pending', not (select is_verified from public.profiles where id = '55555555-5555-5555-5555-555555555555'));
select pg_temp.act('44444444-4444-4444-4444-444444444444');
select pg_temp.check('others cannot see someone''s request', (select count(*) from public.verification_requests) = 0);
select pg_temp.expect_error('category must be one of the four', $$select public.request_verification('celebrity')$$);
select (public.request_verification('business', 'Local bakery')).id as vr2 \gset
select pg_temp.act('11111111-1111-1111-1111-111111111111');
select pg_temp.check('admin sees the pending queue', jsonb_array_length(public.admin_verification_overview() -> 'pending') = 2);
select public.admin_decide_verification(:'vr1', true, 'Looks good');
select pg_temp.check('approved → verified with its category', (select is_verified and verified_category = 'creator' and verified_at is not null from public.profiles where id = '55555555-5555-5555-5555-555555555555'));
select public.admin_decide_verification(:'vr2', false, 'Not enough info');
select pg_temp.check('rejected → no tick', not (select is_verified from public.profiles where id = '44444444-4444-4444-4444-444444444444'));
select pg_temp.expect_error('a decided request cannot be decided again', $$select public.admin_decide_verification('$$ || :'vr1' || $$', false)$$);
select pg_temp.check('audit log records both decisions', (select count(*) from public.verification_audit) = 2);
select pg_temp.act('44444444-4444-4444-4444-444444444444');
select pg_temp.check('the requester sees the decision and note', (select status = 'rejected' and decision_note = 'Not enough info' from public.verification_requests where id = :'vr2'));
select pg_temp.expect_error('a new request only 7 days after a rejection', $$select public.request_verification('business')$$);
select pg_temp.check('the audit log is admin-only', (select count(*) from public.verification_audit) = 0);
select pg_temp.act('55555555-5555-5555-5555-555555555555');
select pg_temp.check('username change works for a verified account', public.change_handle('dana.verified') = 'dana.verified');
select pg_temp.check('…and keeps the tick', (select is_verified from public.profiles where id = '55555555-5555-5555-5555-555555555555'));
select pg_temp.expect_error('verified users cannot change their own tick either', $$update public.profiles set is_verified = false where id = '55555555-5555-5555-5555-555555555555'$$);
select pg_temp.check('chat inbox reports who is verified', exists (select 1 from public.list_conversations() where other_id = '44444444-4444-4444-4444-444444444444' and not other_verified));
select pg_temp.act('11111111-1111-1111-1111-111111111111');
select public.admin_set_verified('55555555-5555-5555-5555-555555555555', false, null, 'Revoked in test');
select pg_temp.check('admin can revoke', not (select is_verified from public.profiles where id = '55555555-5555-5555-5555-555555555555'));
select public.admin_set_verified('44444444-4444-4444-4444-444444444444', true, 'organization', 'Official organisation');
select pg_temp.check('admin can grant directly', (select is_verified and verified_category = 'organization' from public.profiles where id = '44444444-4444-4444-4444-444444444444'));
select pg_temp.expect_error('granting needs a valid category', $$select public.admin_set_verified('55555555-5555-5555-5555-555555555555', true, 'vip')$$);
select pg_temp.check('every decision is in the audit log', (select count(*) from public.verification_audit) = 4 and (select count(*) from public.verification_audit where action in ('granted', 'revoked')) = 2);
select pg_temp.act('55555555-5555-5555-5555-555555555555');
select pg_temp.check('chat inbox shows the tick once granted', exists (select 1 from public.list_conversations() where other_id = '44444444-4444-4444-4444-444444444444' and other_verified));
reset role;
insert into public.profiles (id, handle, display_name, is_verified, verified_category) select id, 'sneaky_signup', 'Sneaky', true, 'creator' from auth.users where id = '11111111-1111-1111-1111-111111111111' on conflict do nothing;
insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values ('66666666-6666-4666-8666-666666666666', 'new@example.com', '{"full_name":"New Person"}', now());
select pg_temp.check('new accounts never start verified', not (select is_verified from public.profiles where id = '66666666-6666-4666-8666-666666666666'));

-- ---------------------------------------------------------------------------
-- Stories
-- ---------------------------------------------------------------------------
reset role;
insert into public.follows (follower_id, following_id, status) values ('11111111-1111-1111-1111-111111111111', '55555555-5555-5555-5555-555555555555', 'accepted') on conflict do nothing;
set role authenticated;
select pg_temp.act('55555555-5555-5555-5555-555555555555');
insert into public.stories (author_id, kind, background, elements) values ('55555555-5555-5555-5555-555555555555', 'text', '#222222',
  '[{"id":"t1","type":"text","text":"Hi","x":0.5,"y":0.4,"scale":1,"rotation":0},{"id":"p1","type":"poll","question":"Tea?","options":["Yes","No"],"x":0.5,"y":0.6,"scale":1,"rotation":0},{"id":"q1","type":"question","question":"Ask me","x":0.5,"y":0.8,"scale":1,"rotation":0}]')
  returning id as s1 \gset
select pg_temp.check('story lasts exactly 24 hours (set by the database)', (select expires_at - created_at = interval '24 hours' from public.stories where id = :'s1'));
select pg_temp.expect_error('cannot post a story as someone else', $$insert into public.stories (author_id, kind) values ('44444444-4444-4444-4444-444444444444', 'text')$$);
select pg_temp.expect_error('stories cannot be edited after posting', $$update public.stories set background = '#000000'$$);
select pg_temp.expect_error('photo/video stories need a file', $$insert into public.stories (author_id, kind) values ('55555555-5555-5555-5555-555555555555', 'photo')$$);
select pg_temp.expect_error('the file must be in your own folder', $$insert into public.stories (author_id, kind, media_path) values ('55555555-5555-5555-5555-555555555555', 'photo', '44444444-4444-4444-4444-444444444444/x.jpg')$$);
select pg_temp.expect_error('too many elements are refused', $$insert into public.stories (author_id, kind, elements) select '55555555-5555-5555-5555-555555555555', 'text', jsonb_agg(jsonb_build_object('id', g::text, 'type', 'emoji')) from generate_series(1, 41) g$$);

select pg_temp.act('11111111-1111-1111-1111-111111111111');
select pg_temp.check('a follower sees the story', (select count(*) from public.stories where id = :'s1') = 1);
select pg_temp.check('Home row: followed account with an unseen story', (select has_unseen from public.list_story_rings() where author_id = '55555555-5555-5555-5555-555555555555'));
select public.record_story_view(:'s1'); select public.record_story_view(:'s1');
select pg_temp.check('Home row: seen after viewing', not (select has_unseen from public.list_story_rings() where author_id = '55555555-5555-5555-5555-555555555555'));
select public.react_to_story(:'s1', '🔥'); select public.react_to_story(:'s1', '❤️');
select pg_temp.expect_error('only the six reaction emojis', $$select public.react_to_story('$$ || :'s1' || $$', 'x')$$);
select pg_temp.check('poll vote counted', (public.vote_story_poll(:'s1', 'p1', 0) -> 'p1' -> 'counts' ->> 0)::int = 1);
select pg_temp.check('one vote per person (second vote ignored)', (public.vote_story_poll(:'s1', 'p1', 1) -> 'p1' ->> 'mine')::int = 0);
select pg_temp.expect_error('voting needs a real poll sticker', $$select public.vote_story_poll('$$ || :'s1' || $$', 'nope', 0)$$);
select public.answer_story_question(:'s1', 'q1', 'Do you like chai?');
select pg_temp.expect_error('answers need a real question sticker', $$select public.answer_story_question('$$ || :'s1' || $$', 'p1', 'x')$$);
select pg_temp.expect_error('only the owner sees viewers and answers', $$select public.story_insights('$$ || :'s1' || $$')$$);
select pg_temp.act('44444444-4444-4444-4444-444444444444');
select pg_temp.check('Home row only shows people you follow', not exists (select 1 from public.list_story_rings() where author_id = '55555555-5555-5555-5555-555555555555'));
select pg_temp.check('others cannot read views, reactions or answers', (select count(*) from public.story_views) + (select count(*) from public.story_reactions) + (select count(*) from public.story_question_responses) = 0);
select pg_temp.act('55555555-5555-5555-5555-555555555555');
select pg_temp.check('owner: one unique viewer with their latest reaction', (select jsonb_array_length(i -> 'viewers') = 1 and i -> 'viewers' -> 0 ->> 'reaction' = '❤️' from (select public.story_insights(:'s1') i) x));
select pg_temp.check('owner: question answers', (public.story_insights(:'s1') -> 'answers' -> 0 ->> 'body') = 'Do you like chai?');
select pg_temp.expect_error('you cannot react to your own story', $$select public.react_to_story('$$ || :'s1' || $$', '🔥')$$);
select pg_temp.check('own story never counts as a view', (select count(*) from (select public.record_story_view(:'s1')) z) = 1 and jsonb_array_length(public.story_insights(:'s1') -> 'viewers') = 1);

-- private account + blocking
select pg_temp.act('33333333-3333-3333-3333-333333333333');
insert into public.stories (author_id, kind) values ('33333333-3333-3333-3333-333333333333', 'text') returning id as s2 \gset
select pg_temp.act('11111111-1111-1111-1111-111111111111');
select pg_temp.check('private account: approved followers see it', (select count(*) from public.stories where id = :'s2') = 1);
select pg_temp.act('44444444-4444-4444-4444-444444444444');
select pg_temp.check('private account: hidden from non-followers', (select count(*) from public.stories where id = :'s2') = 0);
select pg_temp.expect_error('cannot react to a story you cannot see', $$select public.react_to_story('$$ || :'s2' || $$', '🔥')$$);
reset role;
insert into public.blocks (blocker_id, blocked_id) values ('55555555-5555-5555-5555-555555555555', '11111111-1111-1111-1111-111111111111');
set role authenticated;
select pg_temp.act('11111111-1111-1111-1111-111111111111');
select pg_temp.check('blocked: the story disappears', (select count(*) from public.stories where id = :'s1') = 0);
reset role;
delete from public.blocks where blocker_id = '55555555-5555-5555-5555-555555555555';
set role anon;
select pg_temp.act('');
select pg_temp.check('logged-out visitors can see public active stories', (select count(*) from public.stories where id = :'s1') = 1);

-- files follow the story
reset role;
set role authenticated;
select pg_temp.act('55555555-5555-5555-5555-555555555555');
insert into storage.objects (bucket_id, name, owner) values ('stories', '55555555-5555-5555-5555-555555555555/a.jpg', '55555555-5555-5555-5555-555555555555');
insert into public.stories (author_id, kind, media_path) values ('55555555-5555-5555-5555-555555555555', 'photo', '55555555-5555-5555-5555-555555555555/a.jpg') returning id as s3 \gset
select pg_temp.expect_error('cannot upload into someone else''s folder', $$insert into storage.objects (bucket_id, name) values ('stories', '44444444-4444-4444-4444-444444444444/b.jpg')$$);
select pg_temp.act('22222222-2222-2222-2222-222222222222');
select pg_temp.check('viewers can open an active story file', (select count(*) from storage.objects where bucket_id = 'stories') = 1);

-- 24-hour expiry
reset role;
update public.stories set expires_at = now() - interval '1 minute' where id in (:'s1', :'s3');
set role authenticated;
select pg_temp.act('11111111-1111-1111-1111-111111111111');
select pg_temp.check('expired stories are gone for viewers', (select count(*) from public.stories where id in (:'s1', :'s3')) = 0 and not exists (select 1 from public.list_story_rings() where author_id = '55555555-5555-5555-5555-555555555555'));
select pg_temp.act('22222222-2222-2222-2222-222222222222');
select pg_temp.check('expired story files no longer open', (select count(*) from storage.objects where bucket_id = 'stories') = 0);
select pg_temp.expect_error('no voting on an expired story', $$select public.vote_story_poll('$$ || :'s1' || $$', 'p1', 1)$$);
select pg_temp.act('55555555-5555-5555-5555-555555555555');
select pg_temp.check('expired for the owner too', (select count(*) from public.stories where id = :'s1') = 0);
insert into public.stories (author_id, kind) values ('55555555-5555-5555-5555-555555555555', 'text') returning id as s4 \gset
select pg_temp.check('delete your own story', pg_temp.rows_affected($$delete from public.stories where id = '$$ || :'s4' || $$'$$) = 1);
reset role;

-- ---------------------------------------------------------------------------
-- Dashboard v2, data usage, follower lists
-- ---------------------------------------------------------------------------
reset role;
select count(*) as n_users from auth.users \gset
select count(*) as n_reels from public.posts where type = 'reel' \gset
select count(*) as n_posts from public.posts where type <> 'reel' \gset
select count(*) as n_files from storage.objects \gset
select coalesce(sum((metadata ->> 'size')::bigint), 0) as n_bytes from storage.objects \gset
select count(*) as n_profiles from public.profiles \gset
select count(*) as alice_followers from public.follows where following_id = '11111111-1111-1111-1111-111111111111' and status = 'accepted' \gset

set role authenticated;
select pg_temp.act('22222222-2222-2222-2222-222222222222');
select pg_temp.expect_error('non-admin cannot read analytics', $$select public.admin_analytics()$$);
select pg_temp.expect_error('non-admin cannot read data usage', $$select public.admin_usage()$$);
select pg_temp.expect_error('non-admin cannot list story files to clean', $$select * from public.admin_story_cleanup_list()$$);
select pg_temp.expect_error('non-admin cannot delete expired stories', $$select public.admin_delete_expired_stories()$$);
select pg_temp.expect_error('non-admin cannot list stories for moderation', $$select public.admin_story_list()$$);
select pg_temp.expect_error('non-admin cannot list admins', $$select * from public.admin_list_admins()$$);
select pg_temp.expect_error('activity helper is internal', $$select * from public.admin_activity_events(now() - interval '1 day', now())$$);
select pg_temp.expect_error('snapshot helper is internal', $$select public.record_usage_snapshot()$$);
select pg_temp.expect_error('usage history not readable directly', $$select * from public.usage_snapshots$$);
reset role;
set role anon;
select pg_temp.act('');
select pg_temp.expect_error('logged-out visitors cannot read analytics', $$select public.admin_analytics()$$);
select pg_temp.expect_error('logged-out visitors cannot read follower lists', $$select * from public.list_follows('11111111-1111-1111-1111-111111111111', 'followers')$$);
select public.track_view('99999999-9999-9999-9999-999999999999', 'reels', 'direct', 'mobile');
reset role;
select pg_temp.check('visits to Reels are counted as reels', exists (select 1 from public.page_views where visitor_id = '99999999-9999-9999-9999-999999999999' and page = 'reels'));

set role authenticated;
select pg_temp.act('11111111-1111-1111-1111-111111111111');
select public.admin_analytics(null, null, 'Asia/Kolkata') as a \gset
select pg_temp.check('analytics: member total is real', (:'a'::jsonb -> 'totals' ->> 'users')::int = :n_users);
select pg_temp.check('analytics: reels counted apart from posts', (:'a'::jsonb -> 'totals' ->> 'reels')::int = :n_reels and (:'a'::jsonb -> 'totals' ->> 'posts')::int = :n_posts);
select pg_temp.check('analytics: default range is the last 7 days', jsonb_array_length(:'a'::jsonb -> 'series') = 7);
select pg_temp.check('analytics: people who did something today are active', (:'a'::jsonb -> 'active' ->> 'today')::int >= 2);
select pg_temp.check('analytics: 30-day active >= 7-day >= today', (:'a'::jsonb -> 'active' ->> 'd30')::int >= (:'a'::jsonb -> 'active' ->> 'd7')::int and (:'a'::jsonb -> 'active' ->> 'd7')::int >= (:'a'::jsonb -> 'active' ->> 'today')::int);
select pg_temp.check('analytics: messages, stories, verification included', (:'a'::jsonb -> 'totals') ?& array['messages', 'conversations', 'stories', 'stories_active', 'verification_pending']);
select pg_temp.check('analytics: message and story charts per day', jsonb_array_length(:'a'::jsonb -> 'messages_by_day') = 7 and jsonb_array_length(:'a'::jsonb -> 'stories_by_day') = 7 and jsonb_array_length(:'a'::jsonb -> 'storage_by_day') = 7);
select pg_temp.check('analytics: recent activity (max 12)', jsonb_array_length(:'a'::jsonb -> 'recent') between 1 and 12);
select pg_temp.check('analytics: today''s posts in the chart', ((:'a'::jsonb -> 'series' -> 6) ->> 'posts')::int + ((:'a'::jsonb -> 'series' -> 6) ->> 'reels')::int >= 1);
select pg_temp.check('analytics: custom 30-day range', jsonb_array_length(public.admin_analytics(current_date - 29, current_date, 'UTC') -> 'series') = 30);
select pg_temp.check('analytics: reversed dates are swapped', jsonb_array_length(public.admin_analytics(current_date, current_date - 2, 'UTC') -> 'series') = 3);
select pg_temp.check('analytics: range capped at 366 days', jsonb_array_length(public.admin_analytics('2000-01-01', current_date, 'UTC') -> 'series') = 366);
select pg_temp.check('analytics: future end date stops at today', (public.admin_analytics(current_date - 1, current_date + 10, 'UTC') ->> 'to')::date = (now() at time zone 'UTC')::date);
select pg_temp.check('analytics: unknown time zone falls back to UTC', public.admin_analytics(null, null, 'Not/AZone') ->> 'timezone' = 'UTC');

select public.admin_usage('Asia/Kolkata') as u \gset
select pg_temp.check('usage: database size measured', (:'u'::jsonb -> 'database' ->> 'bytes')::bigint > 0);
select pg_temp.check('usage: biggest tables listed', jsonb_array_length(:'u'::jsonb -> 'database' -> 'tables') between 1 and 12 and exists (select 1 from jsonb_array_elements(:'u'::jsonb -> 'database' -> 'tables') t where t ->> 'name' = 'posts'));
select pg_temp.check('usage: file totals match storage', (:'u'::jsonb -> 'storage' ->> 'total_files')::int = :n_files and (:'u'::jsonb -> 'storage' ->> 'total_bytes')::bigint = :n_bytes);
select pg_temp.check('usage: files per bucket', exists (select 1 from jsonb_array_elements(:'u'::jsonb -> 'storage' -> 'buckets') b where b ->> 'bucket' = 'stories'));
select pg_temp.check('usage: 30 days of uploads', jsonb_array_length(:'u'::jsonb -> 'storage' -> 'uploads_by_day') = 30);
select pg_temp.check('usage: today''s snapshot saved', jsonb_array_length(:'u'::jsonb -> 'history') = 1);
select pg_temp.check('usage: one snapshot per day', jsonb_array_length(public.admin_usage() -> 'history') = 1);
select pg_temp.check('usage: expired story files found', (:'u'::jsonb -> 'stories_cleanup' ->> 'expired_files')::int = 1 and (:'u'::jsonb -> 'stories_cleanup' ->> 'expired_rows')::int >= 2);
select pg_temp.check('dashboard: storage counts every bucket', (public.admin_stats('UTC') ->> 'storage_bytes')::bigint = :n_bytes);

-- clean-up of expired stories
select pg_temp.check('cleanup lists the expired story file', (select count(*) from public.admin_story_cleanup_list() where reason = 'expired' and path = '55555555-5555-5555-5555-555555555555/a.jpg') = 1);
select pg_temp.check('rows with a file still stored are kept', public.admin_delete_expired_stories() >= 1 and (select count(*) from public.admin_story_cleanup_list() where reason = 'expired') = 1);
select pg_temp.check('admins can remove an expired story file', pg_temp.rows_affected($$delete from storage.objects where bucket_id = 'stories' and name = '55555555-5555-5555-5555-555555555555/a.jpg'$$) = 1);
select pg_temp.check('then the expired story row goes too', public.admin_delete_expired_stories() = 1 and (public.admin_usage() -> 'stories_cleanup' ->> 'expired_rows')::int = 0);
select pg_temp.act('55555555-5555-5555-5555-555555555555');
insert into storage.objects (bucket_id, name, owner) values ('stories', '55555555-5555-5555-5555-555555555555/b.jpg', '55555555-5555-5555-5555-555555555555');
insert into public.stories (author_id, kind, media_path) values ('55555555-5555-5555-5555-555555555555', 'photo', '55555555-5555-5555-5555-555555555555/b.jpg') returning id as s5 \gset
select pg_temp.act('22222222-2222-2222-2222-222222222222');
select pg_temp.check('others cannot delete someone''s story file', pg_temp.rows_affected($$delete from storage.objects where bucket_id = 'stories' and name = '55555555-5555-5555-5555-555555555555/b.jpg'$$) = 0);
select pg_temp.check('others cannot delete someone''s story', pg_temp.rows_affected($$delete from public.stories where id = '$$ || :'s5' || $$'$$) = 0);
select pg_temp.act('11111111-1111-1111-1111-111111111111');
select pg_temp.check('cleanup ignores active stories', not exists (select 1 from public.admin_story_cleanup_list() where path = '55555555-5555-5555-5555-555555555555/b.jpg'));
select pg_temp.check('story list for moderation', exists (select 1 from jsonb_array_elements(public.admin_story_list()) s where s ->> 'id' = :'s5' and (s ->> 'active')::boolean));
select pg_temp.check('admins can remove any story', pg_temp.rows_affected($$delete from public.stories where id = '$$ || :'s5' || $$'$$) = 1);

-- members list v2
select pg_temp.check('users v2: total count for paging', (select total_count from public.admin_users(null, 'newest', 1, 0, 'all') limit 1) = :n_profiles);
select pg_temp.check('users v2: verified filter', not exists (select 1 from public.admin_users(null, 'newest', 200, 0, 'verified') where not is_verified));
select pg_temp.check('users v2: admins filter', (select array_agg(id) from public.admin_users(null, 'newest', 200, 0, 'admins')) = array['11111111-1111-1111-1111-111111111111'::uuid]);
select pg_temp.check('users v2: real follower counts', (select followers from public.admin_users(null, 'newest', 200, 0, 'all') where id = '11111111-1111-1111-1111-111111111111') = :alice_followers);
select pg_temp.check('users v2: sort by followers', (select handle from public.admin_users(null, 'followers', 1, 0, 'all')) is not null);
select pg_temp.check('admin list shows the admins', (select array_agg(email) from public.admin_list_admins()) = array['alice@example.com']);

-- follower lists
reset role;
update public.profiles set is_private = false, deactivated_at = null where id in ('11111111-1111-1111-1111-111111111111', '44444444-4444-4444-4444-444444444444', '55555555-5555-5555-5555-555555555555');
update public.profiles set is_private = true, deactivated_at = null where id = '33333333-3333-3333-3333-333333333333';
insert into public.follows (follower_id, following_id) values ('44444444-4444-4444-4444-444444444444', '11111111-1111-1111-1111-111111111111'), ('55555555-5555-5555-5555-555555555555', '11111111-1111-1111-1111-111111111111'), ('55555555-5555-5555-5555-555555555555', '33333333-3333-3333-3333-333333333333') on conflict do nothing;
update public.follows set status = 'accepted' where (follower_id = '44444444-4444-4444-4444-444444444444' and following_id = '11111111-1111-1111-1111-111111111111') or (follower_id = '55555555-5555-5555-5555-555555555555' and following_id in ('11111111-1111-1111-1111-111111111111', '33333333-3333-3333-3333-333333333333'));
delete from public.follows where follower_id = '44444444-4444-4444-4444-444444444444' and following_id = '33333333-3333-3333-3333-333333333333';
select count(*) as a_followers from public.follows f join public.profiles p on p.id = f.follower_id
 where f.following_id = '11111111-1111-1111-1111-111111111111' and f.status = 'accepted' and p.deactivated_at is null \gset
select handle as a_handle from public.profiles where id = '11111111-1111-1111-1111-111111111111' \gset
set role authenticated;
select pg_temp.act('55555555-5555-5555-5555-555555555555');
select pg_temp.check('followers list matches the real count', (select count(*) from public.list_follows('11111111-1111-1111-1111-111111111111', 'followers')) = :a_followers and :a_followers >= 2);
select pg_temp.check('you appear first in a list you are in', (select id from public.list_follows('11111111-1111-1111-1111-111111111111', 'followers') limit 1) = '55555555-5555-5555-5555-555555555555');
select pg_temp.check('following list shows who they follow', exists (select 1 from public.list_follows('55555555-5555-5555-5555-555555555555', 'following') where id = '11111111-1111-1111-1111-111111111111'));
select pg_temp.check('search inside a list', (select count(*) from public.list_follows('55555555-5555-5555-5555-555555555555', 'following', left(:'a_handle', 3))) >= 1 and (select count(*) from public.list_follows('55555555-5555-5555-5555-555555555555', 'following', 'zzzqq')) = 0);
select pg_temp.check('private account: approved follower can see its lists', (select count(*) from public.list_follows('33333333-3333-3333-3333-333333333333', 'followers')) >= 1);
select pg_temp.check('list says who follows you back', (select follows_me from public.list_follows('55555555-5555-5555-5555-555555555555', 'following') where id = '11111111-1111-1111-1111-111111111111') = exists (select 1 from public.follows where follower_id = '11111111-1111-1111-1111-111111111111' and following_id = '55555555-5555-5555-5555-555555555555' and status = 'accepted'));
select pg_temp.act('44444444-4444-4444-4444-444444444444');
select pg_temp.check('list shows your own follow status', (select my_status from public.list_follows('55555555-5555-5555-5555-555555555555', 'following') where id = '11111111-1111-1111-1111-111111111111') = 'accepted' and (select my_status from public.list_follows('11111111-1111-1111-1111-111111111111', 'followers') where id = '55555555-5555-5555-5555-555555555555') = 'none');
select pg_temp.expect_error('bad list type rejected', $$select * from public.list_follows('11111111-1111-1111-1111-111111111111', 'friends')$$);
select pg_temp.expect_error('private account: lists hidden from others', $$select * from public.list_follows('33333333-3333-3333-3333-333333333333', 'followers')$$);
reset role;
insert into public.blocks (blocker_id, blocked_id) values ('11111111-1111-1111-1111-111111111111', '55555555-5555-5555-5555-555555555555');
set role authenticated;
select pg_temp.act('11111111-1111-1111-1111-111111111111');
select pg_temp.check('blocked people are left out of lists', (select count(*) from public.list_follows('11111111-1111-1111-1111-111111111111', 'followers')) = :a_followers - 1 and not exists (select 1 from public.list_follows('11111111-1111-1111-1111-111111111111', 'followers') where id = '55555555-5555-5555-5555-555555555555'));
reset role;
delete from public.blocks where blocker_id = '11111111-1111-1111-1111-111111111111' and blocked_id = '55555555-5555-5555-5555-555555555555';

-- ---------------------------------------------------------------------------
-- Cloudflare R2 media: media_access / register / unregister / admin usage
-- ---------------------------------------------------------------------------
reset role;
insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
 ('aaaaaaaa-0000-4000-8000-00000000000f','fin@example.com','{"full_name":"Fin","handle":"fin_r2"}', now()),
 ('aaaaaaaa-0000-4000-8000-00000000000a','gia@example.com','{"full_name":"Gia","handle":"gia_r2"}', now()),
 ('aaaaaaaa-0000-4000-8000-00000000000b','hal@example.com','{"full_name":"Hal","handle":"hal_r2"}', now()),
 ('aaaaaaaa-0000-4000-8000-00000000000c','ivy@example.com','{"full_name":"Ivy","handle":"ivy_r2"}', now());
update public.profiles set is_private = true where id = 'aaaaaaaa-0000-4000-8000-00000000000a';
insert into public.follows (follower_id, following_id, status) values ('aaaaaaaa-0000-4000-8000-00000000000c', 'aaaaaaaa-0000-4000-8000-00000000000a', 'accepted') on conflict do nothing;
update public.follows set status = 'accepted' where follower_id = 'aaaaaaaa-0000-4000-8000-00000000000c' and following_id = 'aaaaaaaa-0000-4000-8000-00000000000a';
\set F 'aaaaaaaa-0000-4000-8000-00000000000f'
\set G 'aaaaaaaa-0000-4000-8000-00000000000a'
\set H 'aaaaaaaa-0000-4000-8000-00000000000b'
\set I 'aaaaaaaa-0000-4000-8000-00000000000c'

set role anon;
select pg_temp.act('');
select pg_temp.check('r2: visitors may read a public author''s post file', public.media_access('read', 'post-media', array[:'F' || '/r2-a.jpg']) = array[:'F' || '/r2-a.jpg']);
select pg_temp.check('r2: visitors may not read a private author''s file', public.media_access('read', 'post-media', array[:'G' || '/r2-b.jpg']) = '{}');
select pg_temp.check('r2: visitors may not upload', public.media_access('upload', 'post-media', array[:'F' || '/r2-x.jpg']) = '{}');
select pg_temp.check('r2: avatars are public', public.media_access('read', 'avatars', array[:'G' || '/r2-av.jpg']) = array[:'G' || '/r2-av.jpg']);
select pg_temp.check('r2: visitors may not read story files', public.media_access('read', 'stories', array[:'F' || '/r2-s.jpg']) = '{}');
select pg_temp.expect_error('r2: visitors cannot register files', $$select public.media_register('post-media', 'aaaaaaaa-0000-4000-8000-00000000000f/r2-x.jpg', 10, 'image/jpeg')$$);

set role authenticated;
select pg_temp.act(:'I');
select pg_temp.check('r2: approved follower reads a private author''s file', public.media_access('read', 'post-media', array[:'G' || '/r2-b.jpg']) = array[:'G' || '/r2-b.jpg']);
select pg_temp.act(:'H');
select pg_temp.check('r2: stranger cannot read a private author''s file', public.media_access('read', 'post-media', array[:'G' || '/r2-b.jpg']) = '{}');
select pg_temp.check('r2: cannot upload into someone else''s folder', public.media_access('upload', 'post-media', array[:'F' || '/r2-x.jpg']) = '{}');
select pg_temp.check('r2: cannot delete someone else''s file', public.media_access('delete', 'post-media', array[:'F' || '/r2-a.jpg']) = '{}');
select pg_temp.check('r2: cannot change someone else''s avatar', public.media_access('upload', 'avatars', array[:'F' || '/r2-av.jpg']) = '{}');
select pg_temp.check('r2: odd paths refused', public.media_access('upload', 'post-media', array['../' || :'H' || '/a.jpg', '/' || :'H' || '/a.jpg', :'H' || '//a.jpg', :'H' || '/a b.jpg']) = '{}');
select pg_temp.check('r2: unknown bucket refused', public.media_access('read', 'secrets', array[:'H' || '/a.jpg']) = '{}');
select pg_temp.act(:'F');
select pg_temp.check('r2: upload into your own folder', public.media_access('upload', 'post-media', array[:'F' || '/r2-a.jpg']) = array[:'F' || '/r2-a.jpg']);
select pg_temp.check('r2: several paths, only the allowed ones come back', public.media_access('upload', 'post-media', array[:'F' || '/r2-a.jpg', :'G' || '/r2-z.jpg']) = array[:'F' || '/r2-a.jpg']);
select pg_temp.check('r2: register your upload', public.media_register('post-media', :'F' || '/r2-a.jpg', 1234, 'image/jpeg'));
select pg_temp.check('r2: registering twice is harmless', public.media_register('post-media', :'F' || '/r2-a.jpg', 1234, 'image/jpeg'));
select pg_temp.expect_error('r2: cannot register into someone else''s folder', $$select public.media_register('post-media', 'aaaaaaaa-0000-4000-8000-00000000000a/r2-q.jpg', 10, 'image/jpeg')$$);
select pg_temp.expect_error('r2: the file list is not readable directly', $$select count(*) from public.media_objects$$);

-- stories
insert into public.stories (author_id, kind, media_path) values (:'F', 'photo', :'F' || '/r2-s1.jpg') returning id as r2story \gset
select pg_temp.check('r2: story file upload into own folder', public.media_access('upload', 'stories', array[:'F' || '/r2-s1.jpg']) = array[:'F' || '/r2-s1.jpg'] and public.media_register('stories', :'F' || '/r2-s1.jpg', 500, 'image/jpeg'));
select pg_temp.act(:'H');
select pg_temp.check('r2: logged-in viewer sees a public author''s story file', public.media_access('read', 'stories', array[:'F' || '/r2-s1.jpg']) = array[:'F' || '/r2-s1.jpg']);
select pg_temp.check('r2: random story path not readable', public.media_access('read', 'stories', array[:'F' || '/r2-nope.jpg']) = '{}');

-- chat
select pg_temp.act(:'F');
select public.start_conversation(:'H') as r2conv \gset
select pg_temp.check('r2: chat member uploads into their own chat folder', public.media_access('upload', 'chat-media', array[:'r2conv' || '/' || :'F' || '/r2-c1.jpg']) = array[:'r2conv' || '/' || :'F' || '/r2-c1.jpg']);
select pg_temp.check('r2: cannot upload as another sender', public.media_access('upload', 'chat-media', array[:'r2conv' || '/' || :'H' || '/r2-c2.jpg']) = '{}');
select pg_temp.check('r2: sender reads their own chat photo before sending', public.media_access('read', 'chat-media', array[:'r2conv' || '/' || :'F' || '/r2-c1.jpg']) = array[:'r2conv' || '/' || :'F' || '/r2-c1.jpg']);
select id from public.send_message(:'r2conv', gen_random_uuid(), 'photo', :'r2conv' || '/' || :'F' || '/r2-c1.jpg', null) \gset r2msg_
select pg_temp.act(:'H');
select pg_temp.check('r2: the other person sees the sent chat photo', public.media_access('read', 'chat-media', array[:'r2conv' || '/' || :'F' || '/r2-c1.jpg']) = array[:'r2conv' || '/' || :'F' || '/r2-c1.jpg']);
select pg_temp.check('r2: only the sender may delete a chat photo', public.media_access('delete', 'chat-media', array[:'r2conv' || '/' || :'F' || '/r2-c1.jpg']) = '{}');
select pg_temp.act(:'I');
select pg_temp.check('r2: outsiders cannot see chat photos', public.media_access('read', 'chat-media', array[:'r2conv' || '/' || :'F' || '/r2-c1.jpg']) = '{}');
select pg_temp.check('r2: outsiders cannot upload into the chat', public.media_access('upload', 'chat-media', array[:'r2conv' || '/' || :'I' || '/r2-c3.jpg']) = '{}');

-- unregister and admin
select pg_temp.act(:'H');
select pg_temp.check('r2: cannot unregister someone else''s file', public.media_unregister('post-media', array[:'F' || '/r2-a.jpg']) = 0);
select pg_temp.expect_error('r2: usage is admins only', $$select public.admin_r2_usage()$$);
select pg_temp.act('11111111-1111-1111-1111-111111111111');
select pg_temp.check('r2: admin usage totals', (public.admin_r2_usage() ->> 'total_bytes')::bigint = 1734 and (public.admin_r2_usage() ->> 'total_files')::int = 2 and (public.admin_r2_usage() ->> 'uploads_this_month')::int = 2);
select pg_temp.check('r2: admin usage per bucket', jsonb_array_length(public.admin_r2_usage() -> 'buckets') = 2);
select pg_temp.check('r2: active story file not offered for clean-up', not exists (select 1 from public.admin_r2_story_cleanup_list(100) where path = :'F' || '/r2-s1.jpg'));
reset role;
update public.stories set expires_at = now() - interval '1 minute' where id = :'r2story';
update public.media_objects set created_at = now() - interval '1 day' where path = :'F' || '/r2-s1.jpg';
set role authenticated;
select pg_temp.act('11111111-1111-1111-1111-111111111111');
select pg_temp.check('r2: expired story file offered for clean-up', exists (select 1 from public.admin_r2_story_cleanup_list(100) where path = :'F' || '/r2-s1.jpg'));
select pg_temp.check('r2: admin may delete story files', public.media_unregister('stories', array[:'F' || '/r2-s1.jpg']) = 1);
select pg_temp.act(:'F');
select pg_temp.check('r2: owner unregisters their file', public.media_unregister('post-media', array[:'F' || '/r2-a.jpg']) = 1);
reset role;
select pg_temp.check('r2: list empty after removal', (select count(*) from public.media_objects) = 0);

-- ---------------------------------------------------------------------------
-- Voice & video calls
-- ---------------------------------------------------------------------------
reset role;
insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
 ('cccccccc-0000-4000-8000-0000000000a1','jay@example.com','{"full_name":"Jay","handle":"jay_call"}', now()),
 ('cccccccc-0000-4000-8000-0000000000b2','kai@example.com','{"full_name":"Kai","handle":"kai_call"}', now()),
 ('cccccccc-0000-4000-8000-0000000000c3','lia@example.com','{"full_name":"Lia","handle":"lia_call"}', now());
\set J 'cccccccc-0000-4000-8000-0000000000a1'
\set K 'cccccccc-0000-4000-8000-0000000000b2'
\set L 'cccccccc-0000-4000-8000-0000000000c3'

set role authenticated;
select pg_temp.act(:'J');
select public.start_conversation(:'K') as jk \gset
select pg_temp.act(:'L');
select public.start_conversation(:'J') as lj \gset

select pg_temp.act(:'J');
select id as c1 from public.start_call(:'jk', 'voice') \gset
select pg_temp.check('calls: start a voice call (ringing)', (select status = 'ringing' and kind = 'voice' and callee_id = :'K' from public.calls where id = :'c1'));
select pg_temp.expect_error('calls: only voice or video', $$select public.start_call('$$ || :'jk' || $$', 'fax')$$);
select pg_temp.expect_error('calls: no second call while one is ringing', $$select public.start_call('$$ || :'jk' || $$', 'video')$$);
select pg_temp.expect_error('calls: cannot write the calls table directly', $$insert into public.calls (conversation_id, caller_id, callee_id, kind) values ('$$ || :'jk' || $$', '$$ || :'J' || $$', '$$ || :'K' || $$', 'voice')$$);
select public.send_call_signal(:'c1', 'offer', '{"type":"offer","sdp":"v=0"}');
select pg_temp.check('calls: caller does not get their own signal back', (select count(*) from public.call_signals where call_id = :'c1') = 0);
select pg_temp.expect_error('calls: caller cannot answer their own call', $$select public.answer_call('$$ || :'c1' || $$')$$);

select pg_temp.act(:'K');
select pg_temp.check('calls: callee sees the incoming call', exists (select 1 from public.calls where id = :'c1'));
select pg_temp.check('calls: callee gets the offer', (select count(*) from public.call_signals where call_id = :'c1' and kind = 'offer') = 1);
select pg_temp.expect_error('calls: unknown signal type refused', $$select public.send_call_signal('$$ || :'c1' || $$', 'evil', '{}')$$);
select pg_temp.expect_error('calls: huge signal refused', $$select public.send_call_signal('$$ || :'c1' || $$', 'state', jsonb_build_object('x', repeat('a', 70000)))$$);

select pg_temp.act(:'L');
select pg_temp.check('calls: others cannot see the call', not exists (select 1 from public.calls where id = :'c1'));
select pg_temp.check('calls: others cannot see the signals', (select count(*) from public.call_signals where call_id = :'c1') = 0);
select pg_temp.expect_error('calls: others cannot send signals', $$select public.send_call_signal('$$ || :'c1' || $$', 'state', '{}')$$);
select pg_temp.expect_error('calls: others cannot end it', $$select public.end_call('$$ || :'c1' || $$')$$);
select pg_temp.expect_error('calls: someone already in a call is busy', $$select public.start_call('$$ || :'lj' || $$', 'voice')$$);

select pg_temp.act(:'K');
select pg_temp.check('calls: callee answers', (select status = 'accepted' and answered_at is not null from public.answer_call(:'c1')));
select public.send_call_signal(:'c1', 'answer', '{"type":"answer","sdp":"v=0"}');
select pg_temp.act(:'J');
select pg_temp.check('calls: caller gets the answer', (select count(*) from public.call_signals where call_id = :'c1' and kind = 'answer') = 1);
select pg_temp.check('calls: hang up → ended', (select status = 'ended' and ended_by = :'J' from public.end_call(:'c1')));
select pg_temp.check('calls: hanging up twice is harmless', (select status = 'ended' from public.end_call(:'c1')));
select pg_temp.check('calls: setup notes deleted after the call', (select count(*) from public.call_signals where call_id = :'c1') = 0);
select pg_temp.check('calls: chat line written once', (select count(*) from public.messages where conversation_id = :'jk' and call ->> 'id' = :'c1') = 1);
select pg_temp.check('calls: chat line text + details', (select body ~ '^Voice call · 0:0\d$' and call ->> 'status' = 'ended' and call ->> 'kind' = 'voice' and sender_id = :'J' from public.messages where call ->> 'id' = :'c1'));
select pg_temp.expect_error('calls: no signals after the call', $$select public.send_call_signal('$$ || :'c1' || $$', 'state', '{}')$$);

-- declined
select id as c2 from public.start_call(:'jk', 'video') \gset
select pg_temp.act(:'K');
select pg_temp.check('calls: callee declines', (select status = 'declined' from public.decline_call(:'c2')));
select pg_temp.check('calls: declined line in the chat', (select body = 'Video call declined' from public.messages where call ->> 'id' = :'c2'));

-- cancelled by the caller → missed
select pg_temp.act(:'J');
select id as c3 from public.start_call(:'jk', 'voice') \gset
select pg_temp.check('calls: caller cancels → missed', (select status = 'missed' from public.end_call(:'c3')));
select pg_temp.check('calls: missed line in the chat', (select body = 'Missed voice call' from public.messages where call ->> 'id' = :'c3'));

-- nobody answers in 45 s
select id as c4 from public.start_call(:'jk', 'voice') \gset
reset role;
update public.calls set created_at = now() - interval '2 minutes' where id = :'c4';
set role authenticated;
select pg_temp.act(:'K');
select pg_temp.check('calls: too late to answer → comes back as missed', (select status = 'missed' from public.answer_call(:'c4')));
select pg_temp.check('calls: unanswered call became missed + chat line', (select status = 'missed' from public.calls where id = :'c4') and exists (select 1 from public.messages where call ->> 'id' = :'c4' and body = 'Missed voice call'));
select pg_temp.check('calls: the chat is bumped for the callee', (select last_message_at >= now() - interval '3 minutes' from public.conversations where id = :'jk'));

-- an answered call nobody pings for a minute (phone died / page closed) is closed
select pg_temp.act(:'J');
select id as c5 from public.start_call(:'jk', 'voice') \gset
select pg_temp.act(:'K');
select pg_temp.check('calls: answering marks the call alive', (select alive_at is not null from public.answer_call(:'c5')));
select pg_temp.check('calls: callee can ping', public.ping_call(:'c5'));
select pg_temp.act(:'L');
select pg_temp.check('calls: others cannot ping', not public.ping_call(:'c5'));
select pg_temp.act(:'J');
select pg_temp.check('calls: caller can ping', public.ping_call(:'c5'));
select pg_temp.expect_error('calls: a live call still blocks a new one', $$select public.start_call('$$ || :'jk' || $$', 'voice')$$);
reset role;
update public.calls set answered_at = now() - interval '5 minutes', alive_at = now() - interval '2 minutes' where id = :'c5';
set role authenticated;
select pg_temp.act(:'J');
select id as c6 from public.start_call(:'jk', 'video') \gset
select pg_temp.check('calls: silent call was closed so a new call works', (select status = 'ended' from public.calls where id = :'c5') and (select status = 'ringing' from public.calls where id = :'c6'));
select pg_temp.check('calls: closed call keeps its real length', (select body = 'Voice call · 3:00' from public.messages where call ->> 'id' = :'c5'));
select pg_temp.check('calls: pinging an ended call does nothing', not public.ping_call(:'c5'));
select pg_temp.check('calls: cancel the new call', (select status = 'missed' from public.end_call(:'c6')));

-- blocked
select pg_temp.act(:'K');
insert into public.blocks (blocker_id, blocked_id) values (:'K', :'J');
select pg_temp.act(:'J');
select pg_temp.expect_error('calls: cannot call someone who blocked you', $$select public.start_call('$$ || :'jk' || $$', 'voice')$$);
select pg_temp.act(:'L');
select pg_temp.expect_error('calls: only people in the chat can call', $$select public.start_call('$$ || :'jk' || $$', 'voice')$$);

set role anon;
select pg_temp.act('');
select pg_temp.expect_error('calls: visitors cannot call', $$select public.start_call('$$ || :'jk' || $$', 'voice')$$);
select pg_temp.expect_error('calls: visitors cannot read calls', $$select count(*) from public.calls$$);
reset role;

-- ---------------------------------------------------------------------------
-- Phone notifications (push)
-- ---------------------------------------------------------------------------
reset role;
insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
 ('dddddddd-0000-4000-8000-0000000000a1','pam@example.com','{"full_name":"Pam Push","handle":"pam_push"}', now()),
 ('dddddddd-0000-4000-8000-0000000000b2','quinn@example.com','{"full_name":"Quinn","handle":"quinn_push"}', now()),
 ('dddddddd-0000-4000-8000-0000000000c3','ray@example.com','{"full_name":"Ray","handle":"ray_push"}', now());
\set P 'dddddddd-0000-4000-8000-0000000000a1'
\set Q 'dddddddd-0000-4000-8000-0000000000b2'
\set R 'dddddddd-0000-4000-8000-0000000000c3'

set role authenticated;
select pg_temp.act(:'P');
select public.start_conversation(:'Q') as pq \gset
select public.save_push_subscription('https://push.example.com/pam-phone', 'BPamKey0000000000000000000000000000000000000', 'pamAuth00000', 'Chrome on Android');
select pg_temp.act(:'Q');
select public.save_push_subscription('https://push.example.com/quinn-phone', 'BQuinnKey00000000000000000000000000000000000', 'quinnAuth000', 'Safari on iPhone');
select public.save_push_subscription('https://push.example.com/quinn-laptop', 'BQuinnKey11111111111111111111111111111111111', 'quinnAuth111', 'Chrome on Windows');
select pg_temp.expect_error('push: people cannot read push addresses', $$select count(*) from public.push_subscriptions$$);
select pg_temp.expect_error('push: people cannot run the sender', $$select public.push_claim('message', gen_random_uuid())$$);
select pg_temp.expect_error('push: only https push addresses', $$select public.save_push_subscription('http://evil.test/x', 'BQuinnKey00000000000000000000000000000000000', 'quinnAuth000')$$);

select pg_temp.act(:'P');
select id as pc1 from public.start_call(:'pq', 'video') \gset
reset role;
set role service_role;
select public.push_claim('call', :'pc1') as ring \gset
select pg_temp.check('push: ringing call → the person called, both devices', (:'ring'::jsonb -> 'payload' ->> 'type') = 'call' and jsonb_array_length(:'ring'::jsonb -> 'targets') = 2 and (:'ring'::jsonb -> 'targets') @> '[{"endpoint":"https://push.example.com/quinn-phone"}]' and not ((:'ring'::jsonb -> 'targets') @> '[{"endpoint":"https://push.example.com/pam-phone"}]'));
select pg_temp.check('push: ring says who and what', (:'ring'::jsonb #>> '{payload,from,name}') = 'Pam Push' and (:'ring'::jsonb #>> '{payload,kind}') = 'video' and (:'ring'::jsonb #>> '{payload,callee_id}') = :'Q' and (:'ring'::jsonb ->> 'ttl')::int between 5 and 45);
select pg_temp.check('push: a ring is sent only once', public.push_claim('call', :'pc1') is null);
reset role;
set role authenticated;
select pg_temp.act(:'P');
select public.end_call(:'pc1') is not null as ended \gset
reset role;
set role service_role;
select pg_temp.check('push: cancelled call → "missed call" once', (public.push_claim('call', :'pc1') -> 'payload' ->> 'type') = 'missed_call' and public.push_claim('call', :'pc1') is null);

reset role;
set role authenticated;
select pg_temp.act(:'P');
select id as pm1 from public.send_message(:'pq', gen_random_uuid(), 'Hello Quinn!') \gset
reset role;
set role service_role;
select public.push_claim('message', :'pm1') as msg \gset
select pg_temp.check('push: new message → the other person, with the text', (:'msg'::jsonb #>> '{payload,text}') = 'Hello Quinn!' and (:'msg'::jsonb #>> '{payload,from,handle}') = 'pam_push' and jsonb_array_length(:'msg'::jsonb -> 'targets') = 2 and not ((:'msg'::jsonb -> 'targets') @> '[{"endpoint":"https://push.example.com/pam-phone"}]'));
select pg_temp.check('push: a message is sent only once', public.push_claim('message', :'pm1') is null);
select pg_temp.check('push: unknown ids send nothing', public.push_claim('message', gen_random_uuid()) is null and public.push_claim('call', gen_random_uuid()) is null and public.push_claim('other', :'pm1') is null);

reset role;
set role authenticated;
select pg_temp.act(:'P');
select id as pm2 from public.send_message(:'pq', gen_random_uuid(), repeat('long words ', 30)) \gset
reset role;
set role service_role;
select pg_temp.check('push: long messages are shortened', char_length(public.push_claim('message', :'pm2') #>> '{payload,text}') = 140);

reset role;
set role authenticated;
select pg_temp.act(:'Q');
select public.set_conversation_muted(:'pq', true);
select pg_temp.act(:'P');
select id as pm3 from public.send_message(:'pq', gen_random_uuid(), 'You muted me') \gset
reset role;
set role service_role;
select pg_temp.check('push: muted chats send no message notifications', public.push_claim('message', :'pm3') is null);
reset role;
set role authenticated;
select pg_temp.act(:'Q');
select public.set_conversation_muted(:'pq', false);

-- Decline from the notification
select pg_temp.act(:'P');
select id as pc2 from public.start_call(:'pq', 'voice') \gset
reset role;
set role service_role;
select pg_temp.check('push decline: wrong person → nothing', not public.push_decline_call(:'pc2', :'P'));
select public.push_decline_call(:'pc2', :'Q') as declined_ok \gset
select pg_temp.check('push decline: twice is harmless', not public.push_decline_call(:'pc2', :'Q'));
reset role;
select pg_temp.check('push decline: the person called → declined', :'declined_ok'::boolean and (select status = 'declined' and ended_by = :'Q' from public.calls where id = :'pc2'));
select pg_temp.check('push decline: chat line written', exists (select 1 from public.messages where call ->> 'id' = :'pc2' and body = 'Voice call declined'));

-- Devices
reset role;
set role authenticated;
select pg_temp.act(:'R');
select public.save_push_subscription('https://push.example.com/quinn-laptop', 'BRayKey000000000000000000000000000000000000000', 'rayAuth00000', 'Chrome on Windows');
reset role;
select pg_temp.check('push: a shared computer follows whoever is logged in', (select user_id = :'R' from public.push_subscriptions where endpoint = 'https://push.example.com/quinn-laptop'));
set role authenticated;
select pg_temp.act(:'Q');
select public.remove_push_subscription('https://push.example.com/pam-phone');
reset role;
select pg_temp.check('push: cannot remove someone else''s device', exists (select 1 from public.push_subscriptions where endpoint = 'https://push.example.com/pam-phone'));
set role authenticated;
select pg_temp.act(:'P');
select public.remove_push_subscription('https://push.example.com/pam-phone');
reset role;
select pg_temp.check('push: turn off on this device', not exists (select 1 from public.push_subscriptions where endpoint = 'https://push.example.com/pam-phone'));
set role authenticated;
select pg_temp.act(:'R');
select public.save_push_subscription('https://push.example.com/ray-' || g, 'BRayKey000000000000000000000000000000000000000', 'rayAuth00000') from generate_series(1, 12) g;
reset role;
select pg_temp.check('push: at most 10 devices per person', (select count(*) from public.push_subscriptions where user_id = :'R') = 10);
set role service_role;
select public.push_forget('https://push.example.com/quinn-phone');
reset role;
select pg_temp.check('push: dead push addresses are forgotten', not exists (select 1 from public.push_subscriptions where endpoint = 'https://push.example.com/quinn-phone'));
set role anon;
select pg_temp.act('');
select pg_temp.expect_error('push: visitors cannot save a device', $$select public.save_push_subscription('https://push.example.com/x', 'BQuinnKey00000000000000000000000000000000000', 'quinnAuth000')$$);
reset role;

-- Android app tokens (Firebase)
set role authenticated;
select pg_temp.act(:'Q');
select public.save_app_push_token('fGx1Abc_DEF-ghi:APA91bHjklMNOPqrstUVWXyz0123456789abcdefghij');
select pg_temp.expect_error('push app: junk token refused', $$select public.save_app_push_token('bad token with spaces')$$);
select pg_temp.expect_error('push app: no web keys pretending to be app tokens', $$select public.save_push_subscription('fcm:abcdefghijklmnopqrstuvwxyz', 'BQuinnKey00000000000000000000000000000000000', 'quinnAuth000')$$);
select pg_temp.act(:'P');
select id as pm9 from public.send_message(:'pq', gen_random_uuid(), 'To the app') \gset
reset role;
select pg_temp.check('push app: stored as an android device', exists (select 1 from public.push_subscriptions where endpoint = 'fcm:fGx1Abc_DEF-ghi:APA91bHjklMNOPqrstUVWXyz0123456789abcdefghij' and platform = 'android' and user_id = :'Q' and p256dh is null));
set role service_role;
select public.push_claim('message', :'pm9') as appmsg \gset
reset role;
select pg_temp.check('push app: message goes to the app with platform android', (:'appmsg'::jsonb -> 'targets') @> '[{"platform":"android","endpoint":"fcm:fGx1Abc_DEF-ghi:APA91bHjklMNOPqrstUVWXyz0123456789abcdefghij"}]');
set role authenticated;
select pg_temp.act(:'Q');
select public.remove_push_subscription('fcm:fGx1Abc_DEF-ghi:APA91bHjklMNOPqrstUVWXyz0123456789abcdefghij');
reset role;
select pg_temp.check('push app: log out removes the app token', not exists (select 1 from public.push_subscriptions where endpoint like 'fcm:%' and user_id = :'Q'));
