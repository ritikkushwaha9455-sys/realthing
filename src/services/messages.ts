import { errorMessage } from '../lib/errors';
import { notifyPush } from '../lib/push';
import { UPLOAD_RULES, fileProblem } from '../lib/media';
import { R2_UPLOADS, r2Upload } from '../lib/r2';
import { removePaths, signPaths } from '../lib/storage';
import { supabase } from '../lib/supabase';
import { uuid } from '../lib/uuid';
import type { CallInfo, ChatMessage, ChatReceipt, ConversationSummary, MessagePrivacy } from '../types/models';

const CHAT_BUCKET = 'chat-media' as const;
export const MESSAGE_LIMIT = 2000;
export const PAGE = 40;
/** Must match edit_window in supabase/upgrade-messages.sql. */
export const EDIT_WINDOW_MINUTES = 15;
// All columns (also works before newer columns, like the call line, exist in the database).
const COLUMNS = '*';

export interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  client_id: string;
  body: string;
  image_path: string | null;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
  reply_to_id?: string | null;
  call?: CallInfo | null;
}

export const toMessage = (row: MessageRow, imageUrl: string | null = null): ChatMessage => ({
  id: row.id,
  conversationId: row.conversation_id,
  senderId: row.sender_id,
  clientId: row.client_id,
  body: row.body,
  imagePath: row.image_path,
  imageUrl,
  createdAt: row.created_at,
  editedAt: row.edited_at,
  deletedAt: row.deleted_at,
  replyToId: row.reply_to_id ?? null,
  call: row.call ?? null,
});

/** Private chat photos are shown through short-lived signed links. */
export async function signChatImages(rows: MessageRow[]): Promise<ChatMessage[]> {
  const urls = await signPaths(CHAT_BUCKET, rows.map((row) => row.image_path), 60 * 60);
  return rows.map((row) => toMessage(row, row.image_path ? urls.get(row.image_path) ?? null : null));
}

interface ConversationRow {
  conversation_id: string;
  other_id: string;
  other_handle: string;
  other_name: string;
  other_avatar: string | null;
  last_body: string | null;
  last_sender: string | null;
  last_has_image: boolean;
  last_deleted: boolean;
  last_at: string;
  unread: number;
  muted: boolean;
  blocked_by_me: boolean;
  other_last_read: string | null;
  other_verified?: boolean;
}

export async function listConversations(): Promise<ConversationSummary[]> {
  const { data, error } = await supabase.rpc('list_conversations');
  if (error) throw error;
  return ((data ?? []) as ConversationRow[]).map((row) => ({
    id: row.conversation_id,
    other: { id: row.other_id, handle: row.other_handle, displayName: row.other_name, avatarUrl: row.other_avatar, isVerified: Boolean(row.other_verified) },
    lastBody: row.last_body,
    lastSenderId: row.last_sender,
    lastHasImage: row.last_has_image,
    lastDeleted: row.last_deleted,
    lastAt: row.last_at,
    unread: row.unread,
    muted: row.muted,
    blockedByMe: row.blocked_by_me,
    otherLastRead: row.other_last_read,
  }));
}

export async function unreadMessageTotal(): Promise<number> {
  const { data, error } = await supabase.rpc('unread_message_total');
  if (error) throw error;
  return Number(data ?? 0);
}

export async function startConversation(otherUserId: string): Promise<string> {
  const { data, error } = await supabase.rpc('start_conversation', { p_other: otherUserId });
  if (error) throw error;
  return data as string;
}

/** Newest page first from the server, returned oldest → newest for display. */
export async function fetchMessages(conversationId: string, before?: string): Promise<{ messages: ChatMessage[]; hasMore: boolean }> {
  let query = supabase
    .from('messages')
    .select(COLUMNS)
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .limit(PAGE);
  if (before) query = query.lt('created_at', before);
  const { data, error } = await query;
  if (error) throw error;
  const rows = (data ?? []) as MessageRow[];
  return { messages: (await signChatImages(rows)).reverse(), hasMore: rows.length === PAGE };
}

export async function uploadChatImage(conversationId: string, userId: string, file: File): Promise<string> {
  const problem = fileProblem('chat', file);
  if (problem) throw new Error(problem);
  if (R2_UPLOADS) return r2Upload('chat', file, file.type, { conversationId });
  const path = `${conversationId}/${userId}/${uuid()}.${UPLOAD_RULES.chat.types[file.type]}`;
  const { error } = await supabase.storage.from(CHAT_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return path;
}

export async function sendMessage(conversationId: string, clientId: string, body: string, imagePath: string | null, replyToId: string | null = null): Promise<ChatMessage> {
  const { data, error } = await supabase.rpc('send_message', {
    p_conversation: conversationId,
    p_client_id: clientId,
    p_body: body,
    p_image_path: imagePath,
    p_reply_to: replyToId,
  });
  if (error) throw error;
  notifyPush('message', (data as MessageRow).id); // the other person's phone, if Realfeed is closed there
  const [message] = await signChatImages([data as MessageRow]);
  return message;
}

export async function editMessage(messageId: string, body: string): Promise<ChatMessage> {
  const { data, error } = await supabase.rpc('edit_message', { p_message: messageId, p_body: body });
  if (error) throw error;
  const [message] = await signChatImages([data as MessageRow]);
  return message;
}

/** Unsend (remove for everyone). The photo file is removed from storage too, best effort. */
export async function unsendMessage(message: ChatMessage): Promise<ChatMessage> {
  const { data, error } = await supabase.rpc('unsend_message', { p_message: message.id });
  if (error) throw error;
  if (message.imagePath) void removePaths(CHAT_BUCKET, [message.imagePath]);
  return toMessage(data as MessageRow);
}

/** Delete for me: hidden from your own view only. */
export async function hideMessage(messageId: string) {
  const { error } = await supabase.rpc('hide_message', { p_message: messageId });
  if (error) throw error;
}

export async function reportMessage(messageId: string, reason: string, details = '') {
  const { error } = await supabase.rpc('report_message', { p_message: messageId, p_reason: reason, p_details: details });
  if (error) throw error;
}

/** A single message (used for reply previews that aren't loaded yet). */
export async function fetchMessage(messageId: string): Promise<ChatMessage | null> {
  const { data, error } = await supabase.from('messages').select(COLUMNS).eq('id', messageId).maybeSingle();
  if (error) throw error;
  return data ? toMessage(data as MessageRow) : null;
}

/** Call only while the chat is open and visible: marks messages up to `upTo` as read (and Seen, if receipts are on). */
export async function markConversationRead(conversationId: string, upTo?: string) {
  const { error } = await supabase.rpc('mark_conversation_read', { p_conversation: conversationId, p_up_to: upTo ?? null });
  if (error) throw error;
}

/** Tells the sender their message reached this device ("Delivered"). */
export async function ackDelivered(conversationId: string, upTo: string) {
  const { error } = await supabase.rpc('ack_delivered', { p_conversation: conversationId, p_up_to: upTo });
  if (error) throw error;
}

export async function setConversationMuted(conversationId: string, muted: boolean) {
  const { error } = await supabase.rpc('set_conversation_muted', { p_conversation: conversationId, p_muted: muted });
  if (error) throw error;
}

export async function clearConversation(conversationId: string) {
  const { error } = await supabase.rpc('clear_conversation', { p_conversation: conversationId });
  if (error) throw error;
}

export async function fetchReceipt(conversationId: string, otherUserId: string): Promise<ChatReceipt> {
  const { data, error } = await supabase
    .from('read_receipts')
    .select('delivered_up_to, seen_up_to')
    .eq('conversation_id', conversationId)
    .eq('user_id', otherUserId)
    .maybeSingle();
  if (error) throw error;
  const row = data as { delivered_up_to: string | null; seen_up_to: string | null } | null;
  return { deliveredUpTo: row?.delivered_up_to ?? null, seenUpTo: row?.seen_up_to ?? null };
}

export async function blockUser(me: string, other: string) {
  const { error } = await supabase.from('blocks').insert({ blocker_id: me, blocked_id: other });
  if (error && error.code !== '23505') throw error;
}

export async function unblockUser(me: string, other: string) {
  const { error } = await supabase.from('blocks').delete().eq('blocker_id', me).eq('blocked_id', other);
  if (error) throw error;
}

export interface MessageSettings {
  privacy: MessagePrivacy;
  readReceipts: boolean;
}

export async function fetchMessageSettings(userId: string): Promise<MessageSettings> {
  const { data, error } = await supabase.from('user_settings').select('message_privacy, read_receipts').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  const row = data as { message_privacy?: MessagePrivacy; read_receipts?: boolean } | null;
  return { privacy: row?.message_privacy ?? 'everyone', readReceipts: row?.read_receipts ?? true };
}

export async function updateMessageSettings(userId: string, changes: Partial<MessageSettings>) {
  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (changes.privacy) update.message_privacy = changes.privacy;
  if (changes.readReceipts !== undefined) update.read_receipts = changes.readReceipts;
  const { error } = await supabase.from('user_settings').update(update).eq('user_id', userId);
  if (error) throw error;
}

/** Merge a message into a list: replaces by id or client id (optimistic copy), keeps time order, never duplicates. */
export function mergeMessage(list: ChatMessage[], incoming: ChatMessage): ChatMessage[] {
  const index = list.findIndex((item) => item.id === incoming.id || (item.clientId === incoming.clientId && item.senderId === incoming.senderId));
  let next: ChatMessage[];
  if (index >= 0) {
    const current = list[index];
    next = [...list];
    next[index] = { ...incoming, imageUrl: incoming.imageUrl ?? current.imageUrl, status: undefined, localFile: undefined };
  } else {
    next = [...list, incoming];
  }
  const time = (iso: string) => Date.parse(iso) || 0;
  return next.sort((a, b) => (a.status && !b.status ? 1 : !a.status && b.status ? -1 : time(a.createdAt) - time(b.createdAt)));
}

/** Call lines written by the server ("Missed voice call", "Video call · 2:31", …). */
export const isCallLine = (body: string | null) => Boolean(body && /^(Missed (voice|video) call|(Voice|Video) call (·|declined))/.test(body));

export function previewText(summary: ConversationSummary, viewerId: string | null) {
  if (isCallLine(summary.lastBody) && !summary.lastDeleted) return `📞 ${summary.lastBody}`;
  const prefix = summary.lastSenderId && summary.lastSenderId === viewerId ? 'You: ' : '';
  if (summary.lastDeleted) return `${prefix}Message unsent`;
  if (summary.lastBody) return `${prefix}${summary.lastBody}`;
  if (summary.lastHasImage) return `${prefix}Photo`;
  return 'Say hi 👋';
}

/** True when the messages SQL hasn't been run on the Supabase project yet. */
export function isChatNotSetUp(error: unknown) {
  const code = (error as { code?: string } | null)?.code;
  const message = (error as { message?: string } | null)?.message ?? '';
  return code === 'PGRST202' || code === '42883' || code === '42P01' || code === 'PGRST205' || /schema cache/i.test(message);
}

export function chatError(error: unknown, fallback: string) {
  if (isChatNotSetUp(error)) return 'Messages aren’t switched on yet. Run supabase/upgrade-messages.sql in the Supabase SQL Editor.';
  return errorMessage(error, fallback);
}
