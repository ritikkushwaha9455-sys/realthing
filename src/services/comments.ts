import { supabase } from '../lib/supabase';
import type { Comment } from '../types/models';
import { PROFILE_SUMMARY_COLUMNS, toComment, type CommentRow } from './mappers';

// "*" so reply/edit columns appear once the database has them, without breaking older databases.
const COMMENT_COLUMNS = `*, author:profiles!comments_author_id_fkey ( ${PROFILE_SUMMARY_COLUMNS} )`;

export async function fetchComments(postId: string): Promise<Comment[]> {
  const { data, error } = await supabase
    .from('comments')
    .select(COMMENT_COLUMNS)
    .eq('post_id', postId)
    .order('created_at', { ascending: true })
    .limit(200);
  if (error) throw error;
  return (data as unknown as CommentRow[]).map(toComment);
}

export async function addComment(postId: string, userId: string, body: string, parentId: string | null = null): Promise<Comment> {
  const { data, error } = await supabase
    .from('comments')
    .insert({ post_id: postId, author_id: userId, body: body.trim(), ...(parentId ? { parent_id: parentId } : {}) })
    .select(COMMENT_COLUMNS)
    .single();
  if (error) throw error;
  return toComment(data as unknown as CommentRow);
}

export async function deleteComment(commentId: string) {
  const { error } = await supabase.from('comments').delete().eq('id', commentId);
  if (error) throw error;
}

export async function editComment(commentId: string, body: string) {
  const { error } = await supabase.rpc('edit_comment', { p_comment: commentId, p_body: body });
  if (error) throw error;
}
