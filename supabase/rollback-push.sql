-- Undo supabase/upgrade-push.sql (phone notifications). Calls and messages keep working in the app.
drop function if exists public.push_decline_call(uuid, uuid);
drop function if exists public.push_forget(text);
drop function if exists public.push_claim(text, uuid);
drop function if exists public.remove_push_subscription(text);
drop function if exists public.save_app_push_token(text);
drop function if exists public.save_push_subscription(text, text, text, text);
drop table if exists public.push_sent;
drop table if exists public.push_subscriptions;
notify pgrst, 'reload schema';
select 'Notifications removed' as status;
