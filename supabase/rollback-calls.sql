-- =============================================================================
-- Realfeed · undo upgrade-calls.sql (Supabase → SQL Editor → Run)
-- Removes calling. Chats and messages stay; the "Voice call · 2:31" lines stay as plain text.
-- =============================================================================
do $$
begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'call_signals') then
    alter publication supabase_realtime drop table public.call_signals;
  end if;
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'calls') then
    alter publication supabase_realtime drop table public.calls;
  end if;
end $$;
drop function if exists public.ping_call(uuid);
drop function if exists public.send_call_signal(uuid, text, jsonb);
drop function if exists public.decline_call(uuid);
drop function if exists public.end_call(uuid, text);
drop function if exists public.answer_call(uuid);
drop function if exists public.start_call(uuid, text);
drop function if exists public.expire_stale_calls();
drop function if exists public.log_call_message(public.calls);
drop table if exists public.call_signals;
drop table if exists public.calls;
notify pgrst, 'reload schema';
select 'Calls removed' as status;
