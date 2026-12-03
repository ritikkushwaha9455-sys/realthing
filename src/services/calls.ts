import { SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from '../lib/supabase';
import type { ProfileSummary } from '../types/models';

export type CallKind = 'voice' | 'video';
export type CallStatus = 'ringing' | 'accepted' | 'ended' | 'missed' | 'declined' | 'failed';

export interface CallRow {
  id: string;
  conversation_id: string;
  caller_id: string;
  callee_id: string;
  kind: CallKind;
  status: CallStatus;
  created_at: string;
  answered_at: string | null;
  ended_at: string | null;
  ended_by: string | null;
}

export interface CallSignalRow {
  id: number;
  call_id: string;
  sender_id: string;
  recipient_id: string;
  kind: 'offer' | 'answer' | 'candidates' | 'state';
  payload: Record<string, unknown>;
  created_at: string;
}

/** True when the calls SQL (supabase/upgrade-calls.sql) hasn't been run yet. */
export const callsNotSetUp = (error: unknown) => {
  const e = error as { code?: string; message?: string } | null;
  return e?.code === 'PGRST202' || e?.code === '42883' || e?.code === '42P01' || /start_call|answer_call|calls/.test(e?.message ?? '') && /find|exist/i.test(e?.message ?? '');
};

export function callErrorText(error: unknown, fallback = 'The call didn’t go through. Try again.') {
  if (callsNotSetUp(error)) return 'Calling isn’t set up yet. Run supabase/upgrade-calls.sql in Supabase.';
  const message = (error as { message?: string } | null)?.message;
  if (message && /failed to fetch|networkerror|load failed/i.test(message)) return 'No internet connection. Check it and try again.';
  return message && message.length < 140 ? message : fallback;
}

export async function startCall(conversationId: string, kind: CallKind): Promise<CallRow> {
  const { data, error } = await supabase.rpc('start_call', { p_conversation: conversationId, p_kind: kind });
  if (error) throw error;
  return data as CallRow;
}

export async function answerCall(callId: string): Promise<CallRow> {
  const { data, error } = await supabase.rpc('answer_call', { p_call: callId });
  if (error) throw error;
  return data as CallRow;
}

export async function declineCall(callId: string): Promise<CallRow> {
  const { data, error } = await supabase.rpc('decline_call', { p_call: callId });
  if (error) throw error;
  return data as CallRow;
}

export async function endCall(callId: string, reason: 'hangup' | 'failed' | 'timeout' = 'hangup'): Promise<CallRow | null> {
  const { data, error } = await supabase.rpc('end_call', { p_call: callId, p_reason: reason });
  if (error) throw error;
  return (data as CallRow) ?? null;
}

export async function sendSignal(callId: string, kind: CallSignalRow['kind'], payload: Record<string, unknown>) {
  const { error } = await supabase.rpc('send_call_signal', { p_call: callId, p_kind: kind, p_payload: payload });
  if (error) throw error;
}

/** "Still here" while a call is answered. False when the call is no longer live on the server. */
export async function pingCall(callId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('ping_call', { p_call: callId });
  if (error) throw error;
  return data !== false;
}

/** Hang up even while the page is closing (the request keeps going after the tab is gone). */
export function endCallOnUnload(callId: string, accessToken: string | null) {
  if (!accessToken || !SUPABASE_URL) return;
  try {
    void fetch(`${SUPABASE_URL}/rest/v1/rpc/end_call`, {
      method: 'POST',
      keepalive: true,
      headers: { apikey: SUPABASE_ANON_KEY, authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ p_call: callId, p_reason: 'hangup' }),
    });
  } catch {
    /* ignore */
  }
}

export async function fetchCaller(userId: string): Promise<ProfileSummary | null> {
  const { data } = await supabase.from('profiles').select('id, handle, display_name, avatar_url, is_verified').eq('id', userId).maybeSingle();
  if (!data) return null;
  const row = data as { id: string; handle: string; display_name: string; avatar_url: string | null; is_verified?: boolean };
  return { id: row.id, handle: row.handle, displayName: row.display_name, avatarUrl: row.avatar_url, isVerified: Boolean(row.is_verified) };
}

/** STUN finds a direct path between the two phones. A TURN relay (optional) helps on strict mobile networks. */
export function iceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  const turn = (import.meta.env.VITE_TURN_URLS ?? '').split(',').map((url: string) => url.trim()).filter(Boolean);
  if (turn.length) servers.push({ urls: turn, username: import.meta.env.VITE_TURN_USERNAME ?? '', credential: import.meta.env.VITE_TURN_CREDENTIAL ?? '' });
  return servers;
}
