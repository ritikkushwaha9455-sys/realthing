import { UPLOAD_RULES, fileProblem } from '../lib/media';
import { supabase } from '../lib/supabase';
import type { ChatMessage, ConversationSummary, MessagePrivacy } from '../types/models';

const CHAT_BUCKET = 'chat-media';
export const MESSAGE_LIMIT = 2000;
export const PAGE = 40;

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
});

/** Private chat photos are shown through short-lived signed links. */
export async function signChatImages(rows: MessageRow[]): Promise<ChatMessage[]> {
  const paths = [...new Set(rows.map((row) => row.image_path).filter((path): path is string => Boolean(path)))];
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data } = await supabase.storage.from(CHAT_BUCKET).createSignedUrls(paths, 60 * 60);
    for (const item of data ?? []) if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
  }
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
}

export async function listConversations(): Promise<ConversationSummary[]> {
  const { data, error } = await supabase.rpc('list_conversations');
  if (error) throw error;
  return ((data ?? []) as ConversationRow[]).map((row) => ({
    id: row.conversation_id,
    other: { id: row.other_id, handle: row.other_handle, displayName: row.other_name, avatarUrl: row.other_avatar },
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
    .select('id, conversation_id, sender_id, client_id, body, image_path, created_at, edited_at, deleted_at')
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
  const path = `${conversationId}/${userId}/${crypto.randomUUID()}.${UPLOAD_RULES.chat.types[file.type]}`;
  const { error } = await supabase.storage.from(CHAT_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return path;
}

export async function sendMessage(conversationId: string, clientId: string, body: string, imagePath: string | null): Promise<ChatMessage> {
  const { data, error } = await supabase.rpc('send_message', {
    p_conversation: conversationId,
    p_client_id: clientId,
    p_body: body,
    p_image_path: imagePath,
  });
  if (error) throw error;
  const [message] = await signChatImages([data as MessageRow]);
  return message;
}

export async function editMessage(messageId: string, body: string): Promise<ChatMessage> {
  const { data, error } = await supabase.rpc('edit_message', { p_message: messageId, p_body: body });
  if (error) throw error;
  const [message] = await signChatImages([data as MessageRow]);
  return message;
}

export async function deleteMessage(messageId: string): Promise<ChatMessage> {
  const { data, error } = await supabase.rpc('delete_message', { p_message: messageId });
  if (error) throw error;
  return toMessage(data as MessageRow);
}

export async function markConversationRead(conversationId: string) {
  const { error } = await supabase.rpc('mark_conversation_read', { p_conversation: conversationId });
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

export async function fetchOtherLastRead(conversationId: string, userId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('conversation_members')
    .select('user_id, last_read_at')
    .eq('conversation_id', conversationId)
    .neq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return (data as { last_read_at: string } | null)?.last_read_at ?? null;
}

export async function blockUser(me: string, other: string) {
  const { error } = await supabase.from('blocks').insert({ blocker_id: me, blocked_id: other });
  if (error && error.code !== '23505') throw error;
}

export async function unblockUser(me: string, other: string) {
  const { error } = await supabase.from('blocks').delete().eq('blocker_id', me).eq('blocked_id', other);
  if (error) throw error;
}

export async function fetchMessagePrivacy(userId: string): Promise<MessagePrivacy> {
  const { data, error } = await supabase.from('user_settings').select('message_privacy').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return ((data as { message_privacy?: MessagePrivacy } | null)?.message_privacy ?? 'everyone') as MessagePrivacy;
}

export async function updateMessagePrivacy(userId: string, value: MessagePrivacy) {
  const { error } = await supabase
    .from('user_settings')
    .update({ message_privacy: value, updated_at: new Date().toISOString() })
    .eq('user_id', userId);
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

export function previewText(summary: ConversationSummary, viewerId: string | null) {
  const prefix = summary.lastSenderId && summary.lastSenderId === viewerId ? 'You: ' : '';
  if (summary.lastDeleted) return `${prefix}Message deleted`;
  if (summary.lastBody) return `${prefix}${summary.lastBody}`;
  if (summary.lastHasImage) return `${prefix}Photo`;
  return 'Say hi 👋';
}
