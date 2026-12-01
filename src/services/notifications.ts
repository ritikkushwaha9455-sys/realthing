import { supabase } from '../lib/supabase';
import type { AppNotification } from '../types/models';
import { PROFILE_SUMMARY_COLUMNS, toNotification, type NotificationRow } from './mappers';

export async function fetchNotifications(): Promise<AppNotification[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select(
      `id, kind, created_at, read_at, excerpt,
       actor:profiles!notifications_actor_id_fkey ( ${PROFILE_SUMMARY_COLUMNS} ),
       post:posts ( id, type, body )`,
    )
    .neq('kind', 'follow_request') // requests are listed separately, from the follows table
    .order('created_at', { ascending: false })
    .limit(60);
  if (error) throw error;
  return (data as unknown as NotificationRow[]).map(toNotification);
}

export async function fetchUnreadCount(): Promise<number> {
  const { count, error } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .is('read_at', null);
  if (error) throw error;
  return count ?? 0;
}

export async function markAllRead(userId: string) {
  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('recipient_id', userId)
    .is('read_at', null);
  if (error) throw error;
}
