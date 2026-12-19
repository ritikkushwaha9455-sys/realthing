-- Behaviour tests for supabase/upgrade-admin-manage.sql (31 checks). LOCAL throwaway database only, after
-- local-supabase-stub.sql (plus: alter table auth.users add column phone text, add column banned_until timestamptz;),
-- schema.sql, upgrade-admin-delete.sql and upgrade-admin-manage.sql. Every line should start with PASS.
\set ON_ERROR_STOP 1
\pset pager off
\pset tuples_only on
\pset format unaligned
create function pg_temp.act(uid text) returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', uid, false); end $$;
create function pg_temp.check(label text, ok boolean) returns text language sql as $$ select case when coalesce(ok,false) then 'PASS ' else 'FAIL ' end || label $$;
create function pg_temp.expect_error(label text, stmt text) returns text language plpgsql as $$
begin execute stmt; return 'FAIL ' || label || ' (no error)';
exception when others then return 'PASS ' || label || '  [' || left(sqlerrm, 80) || ']'; end $$;

\set A '''aaaaaaaa-1111-1111-1111-111111111111'''
\set B '''bbbbbbbb-2222-2222-2222-222222222222'''
\set C '''cccccccc-3333-3333-3333-333333333333'''
insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
 (:A,'owner@example.com','{"full_name":"Owner","handle":"owner"}', now()),
 (:B,'bob@example.com','{"full_name":"Bob","handle":"bobby"}', now()),
 (:C,'cara@example.com','{"full_name":"Cara","handle":"cara"}', now());
insert into public.admins (user_id) values (:A);

set role authenticated;
select pg_temp.act('bbbbbbbb-2222-2222-2222-222222222222');
update public.profiles set is_private = true where id = :B;
insert into public.posts (author_id,type,body) values (:B,'thought','Bob private thought');
insert into public.posts (author_id,type,body,media_path) values (:B,'photo','Bob photo','bbbbbbbb-2222-2222-2222-222222222222/p.jpg');
insert into public.posts (author_id,type,body,media_path) values (:B,'reel','Bob reel','bbbbbbbb-2222-2222-2222-222222222222/r.mp4');
insert into public.stories (author_id, kind, background) values (:B, 'text', '#222222');
select pg_temp.act('cccccccc-3333-3333-3333-333333333333');
insert into public.posts (author_id,type,body) values (:C,'thought','Cara post');
select pg_temp.act('bbbbbbbb-2222-2222-2222-222222222222');
insert into public.comments (post_id, author_id, body) select id, :B, 'Nice one Cara' from public.posts where body = 'Cara post';
insert into public.post_likes (post_id, user_id) select id, :B from public.posts where body = 'Cara post';

-- Not an admin: every function refuses.
select pg_temp.expect_error('non-admin cannot read detail', $$select public.admin_user_detail('cccccccc-3333-3333-3333-333333333333')$$);
select pg_temp.expect_error('non-admin cannot list posts', $$select * from public.admin_user_posts('cccccccc-3333-3333-3333-333333333333')$$);
select pg_temp.expect_error('non-admin cannot edit a profile', $$select public.admin_update_profile('cccccccc-3333-3333-3333-333333333333','X','cara','','',false)$$);
select pg_temp.expect_error('non-admin cannot edit a post', $$select public.admin_update_post((select id from public.posts where body='Cara post'),'hacked')$$);
select pg_temp.expect_error('non-admin cannot block', $$select public.admin_set_login_blocked('cccccccc-3333-3333-3333-333333333333', true)$$);

-- Admin
select pg_temp.act('aaaaaaaa-1111-1111-1111-111111111111');
select pg_temp.check('detail: email and handle', (select d->>'email' = 'bob@example.com' and d->>'handle' = 'bobby' from (select public.admin_user_detail(:B) d) s));
select pg_temp.check('detail: counts', (select (d->'counts'->>'photos')::int = 1 and (d->'counts'->>'reels')::int = 1 and (d->'counts'->>'thoughts')::int = 1
   and (d->'counts'->>'stories')::int = 1 and (d->'counts'->>'comments')::int = 1 and (d->'counts'->>'likes_given')::int = 1 from (select public.admin_user_detail(:B) d) s));
select pg_temp.check('detail: is_admin flag', (select (public.admin_user_detail(:A)->>'is_admin')::boolean));
select pg_temp.expect_error('detail of a missing account errors', $$select public.admin_user_detail('dddddddd-0000-0000-0000-000000000000')$$);
select pg_temp.check('posts: private account visible to admin, newest first', (select count(*) = 3 and max(total_count) = 3 from public.admin_user_posts(:B)));
select pg_temp.check('posts: reels filter', (select count(*) = 1 from public.admin_user_posts(:B, 'reel')));
select pg_temp.check('posts: paging', (select count(*) = 2 from public.admin_user_posts(:B, 'all', 2, 1)));
select pg_temp.check('comments: with the post they are on', (select post_author_handle = 'cara' and post_body = 'Cara post' and body = 'Nice one Cara' from public.admin_user_comments(:B)));
select pg_temp.check('stories listed', (select count(*) = 1 from public.admin_user_stories(:B)));

select public.admin_update_profile(:B, '  Bob Builder ', 'Bob_B', 'New bio', ' Delhi ', false, true);
select pg_temp.check('profile edited (name trimmed, handle lowercased, public)', (select display_name = 'Bob Builder' and handle = 'bob_b' and bio = 'New bio' and location = 'Delhi' and not is_private and avatar_url is null from public.profiles where id = :B));
select pg_temp.expect_error('taken username refused', $$select public.admin_update_profile('bbbbbbbb-2222-2222-2222-222222222222','Bob','cara','','',false)$$);
select pg_temp.expect_error('bad username refused', $$select public.admin_update_profile('bbbbbbbb-2222-2222-2222-222222222222','Bob','a b','','',false)$$);
select pg_temp.expect_error('empty name refused', $$select public.admin_update_profile('bbbbbbbb-2222-2222-2222-222222222222','  ','bob_b','','',false)$$);
select pg_temp.expect_error('bio over 160 refused', $$select public.admin_update_profile('bbbbbbbb-2222-2222-2222-222222222222','Bob','bob_b',repeat('x',161),'',false)$$);
select pg_temp.check('verification untouched by profile edit', (select not is_verified from public.profiles where id = :B));

select public.admin_update_post((select id from public.posts where body = 'Bob photo'), 'Edited by admin');
select pg_temp.check('caption edited', exists (select 1 from public.posts where body = 'Edited by admin'));
select public.admin_update_post((select id from public.posts where body = 'Edited by admin'), '');
select pg_temp.check('photo caption can be emptied', exists (select 1 from public.posts where type = 'photo' and author_id = :B and body = ''));
select pg_temp.expect_error('thought cannot be emptied', $$select public.admin_update_post((select id from public.posts where body='Bob private thought'), '  ')$$);
select pg_temp.expect_error('caption over 500 refused', $$select public.admin_update_post((select id from public.posts where body='Bob private thought'), repeat('x',501))$$);
select public.admin_update_comment((select id from public.comments where body = 'Nice one Cara'), 'Edited comment');
select pg_temp.check('comment edited', exists (select 1 from public.comments where body = 'Edited comment'));
select pg_temp.expect_error('empty comment refused', $$select public.admin_update_comment((select id from public.comments where body='Edited comment'), ' ')$$);

select public.admin_set_login_blocked(:B, true);
reset role;
select pg_temp.check('blocked: banned_until far in the future', (select banned_until > now() + interval '50 years' from auth.users where id = :B));
set role authenticated;
select pg_temp.check('detail shows the block', (select (public.admin_user_detail(:B)->>'banned_until') is not null));
select public.admin_set_login_blocked(:B, false);
reset role;
select pg_temp.check('unblocked', (select banned_until is null from auth.users where id = :B));
set role authenticated;
select pg_temp.expect_error('cannot block yourself', $$select public.admin_set_login_blocked('aaaaaaaa-1111-1111-1111-111111111111', true)$$);
reset role;
insert into public.admins (user_id) values (:C);
set role authenticated;
select pg_temp.expect_error('cannot block another admin', $$select public.admin_set_login_blocked('cccccccc-3333-3333-3333-333333333333', true)$$);
