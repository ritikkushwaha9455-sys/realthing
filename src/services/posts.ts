import { removeFiles, signMediaPaths, uploadFile } from '../lib/media';
import { supabase } from '../lib/supabase';
import type { FeedFilter, Post, PostType } from '../types/models';
import { POST_COLUMNS, toPost, type PostRow } from './mappers';

export const PAGE_SIZE = 12;

/** Adds signed file links and the viewer's likes, saves and poll votes. */
export async function hydratePosts(rows: PostRow[], viewerId: string | null): Promise<Post[]> {
  const posts = rows.map(toPost);
  if (posts.length === 0) return posts;

  const ids = posts.map((post) => post.id);
  const filePaths = posts.flatMap((post) => [post.mediaPath, post.audioPath, post.posterPath]).filter((p): p is string => Boolean(p));

  const [signed, likes, saves, votes] = await Promise.all([
    signMediaPaths(filePaths),
    viewerId ? supabase.from('post_likes').select('post_id').eq('user_id', viewerId).in('post_id', ids) : null,
    viewerId ? supabase.from('bookmarks').select('post_id').eq('user_id', viewerId).in('post_id', ids) : null,
    viewerId ? supabase.from('poll_votes').select('post_id, option_id').eq('user_id', viewerId).in('post_id', ids) : null,
  ]);

  const liked = new Set((likes?.data ?? []).map((row: { post_id: string }) => row.post_id));
  const saved = new Set((saves?.data ?? []).map((row: { post_id: string }) => row.post_id));
  const voted = new Map((votes?.data ?? []).map((row: { post_id: string; option_id: string }) => [row.post_id, row.option_id]));

  return posts.map((post) => ({
    ...post,
    mediaUrl: post.mediaPath ? signed.get(post.mediaPath) ?? null : null,
    audioUrl: post.audioPath ? signed.get(post.audioPath) ?? null : null,
    posterUrl: post.posterPath ? signed.get(post.posterPath) ?? null : null,
    liked: liked.has(post.id),
    bookmarked: saved.has(post.id),
    myVote: voted.get(post.id) ?? null,
  }));
}

export interface FeedQuery {
  filter: FeedFilter;
  order: 'ranked' | 'latest';
  query: string;
  offset: number;
}

export async function fetchFeed({ filter, order, query, offset }: FeedQuery, viewerId: string | null) {
  const { data, error } = await supabase
    .rpc('get_feed', { p_filter: filter, p_order: order, p_query: query || null, p_limit: PAGE_SIZE, p_offset: offset })
    .select(POST_COLUMNS);
  if (error) throw error;
  const rows = (data ?? []) as unknown as PostRow[];
  return { posts: await hydratePosts(rows, viewerId), hasMore: rows.length === PAGE_SIZE };
}

export type ProfileTab = 'all' | 'photo' | 'thought' | 'saved';

export async function fetchProfilePosts(
  authorId: string,
  tab: Exclude<ProfileTab, 'saved'>,
  query: string,
  offset: number,
  viewerId: string | null,
) {
  let request = supabase
    .from('posts')
    .select(POST_COLUMNS)
    .eq('author_id', authorId)
    .order('created_at', { ascending: false })
    .range(offset, offset + PAGE_SIZE - 1);
  if (tab === 'photo') request = request.eq('type', 'photo');
  if (tab === 'thought') request = request.in('type', ['thought', 'poll']);
  if (query) request = request.ilike('body', `%${query.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);

  const { data, error } = await request;
  if (error) throw error;
  const rows = (data ?? []) as unknown as PostRow[];
  return { posts: await hydratePosts(rows, viewerId), hasMore: rows.length === PAGE_SIZE };
}

export async function fetchSavedPosts(userId: string, offset: number) {
  const { data, error } = await supabase
    .from('bookmarks')
    .select(`created_at, post:posts ( ${POST_COLUMNS} )`)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .range(offset, offset + PAGE_SIZE - 1);
  if (error) throw error;
  const rows = (data ?? []) as unknown as { post: PostRow | null }[];
  // A saved post can disappear if its author deletes it or goes private.
  const posts = rows.map((row) => row.post).filter((post): post is PostRow => Boolean(post));
  return { posts: await hydratePosts(posts, userId), hasMore: rows.length === PAGE_SIZE };
}

export async function fetchPost(id: string, viewerId: string | null): Promise<Post | null> {
  const { data, error } = await supabase.from('posts').select(POST_COLUMNS).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const [post] = await hydratePosts([data as unknown as PostRow], viewerId);
  return post;
}

export interface NewPost {
  userId: string;
  type: PostType;
  body: string;
  file?: File | null;
  cover?: File | null;
  /** Reels: a JPEG frame captured in the browser. */
  poster?: Blob | null;
  songTitle?: string;
  songArtist?: string;
  options?: string[];
}

export async function createPost(input: NewPost): Promise<Post> {
  const { userId, type, body } = input;

  if (type === 'poll') {
    const { data, error } = await supabase.rpc('create_poll', { p_question: body, p_options: input.options ?? [] });
    if (error) throw error;
    const post = await fetchPost(data as string, userId);
    if (!post) throw new Error('Your poll was posted but couldn’t be loaded. Refresh the page.');
    return post;
  }

  const uploaded: string[] = [];
  try {
    let mediaPath: string | null = null;
    let audioPath: string | null = null;

    if (type === 'photo' && input.file) mediaPath = await uploadFile('image', userId, input.file);
    if (type === 'reel' && input.file) mediaPath = await uploadFile('video', userId, input.file);
    if (type === 'song') {
      if (input.file) audioPath = await uploadFile('audio', userId, input.file);
      if (input.cover) mediaPath = await uploadFile('image', userId, input.cover);
    }
    if (mediaPath) uploaded.push(mediaPath);
    if (audioPath) uploaded.push(audioPath);

    // Reels: upload the poster frame captured in the browser (optional, best effort).
    let posterPath: string | null = null;
    if (type === 'reel' && input.poster) {
      try {
        posterPath = await uploadFile('image', userId, new File([input.poster], 'poster.jpg', { type: 'image/jpeg' }));
        uploaded.push(posterPath);
      } catch {
        posterPath = null;
      }
    }

    const row = {
      author_id: userId,
      type,
      body,
      media_path: mediaPath,
      audio_path: audioPath,
      song_title: type === 'song' ? input.songTitle?.trim() || null : null,
      song_artist: type === 'song' ? input.songArtist?.trim() || null : null,
    };
    let { data, error } = await supabase
      .from('posts')
      .insert(posterPath ? { ...row, poster_path: posterPath } : row)
      .select(POST_COLUMNS)
      .single();
    if (error && posterPath && (error.code === 'PGRST204' || /poster_path/.test(error.message ?? ''))) {
      // Database not upgraded yet: post the reel without its poster frame.
      await removeFiles([posterPath]);
      ({ data, error } = await supabase.from('posts').insert(row).select(POST_COLUMNS).single());
    }
    if (error) throw error;

    const [post] = await hydratePosts([data as unknown as PostRow], userId);
    return post;
  } catch (error) {
    await removeFiles(uploaded); // don't leave orphaned files behind
    throw error;
  }
}

export async function deletePost(post: Post) {
  const { error } = await supabase.from('posts').delete().eq('id', post.id);
  if (error) throw error;
  await removeFiles([post.mediaPath, post.audioPath, post.posterPath]);
}

export async function votePoll(postId: string, optionId: string, userId: string) {
  const { error } = await supabase.from('poll_votes').insert({ post_id: postId, option_id: optionId, user_id: userId });
  if (error) throw error;
}

async function setMembership(table: 'post_likes' | 'bookmarks', postId: string, userId: string, on: boolean) {
  const row = { post_id: postId, user_id: userId };
  const { error } = on ? await supabase.from(table).insert(row) : await supabase.from(table).delete().match(row);
  // 23505 = it already exists, which is the state we wanted anyway.
  if (error && error.code !== '23505') throw error;
}

export const setLike = (postId: string, userId: string, liked: boolean) => setMembership('post_likes', postId, userId, liked);
export const setBookmark = (postId: string, userId: string, saved: boolean) =>
  setMembership('bookmarks', postId, userId, saved);

/** How many posts in this feed are newer than the newest one on screen ("↑ New posts"). */
export async function countNewPosts(filter: FeedFilter, sinceIso: string): Promise<number> {
  const { data, error } = await supabase
    .rpc('get_feed', { p_filter: filter, p_order: 'latest', p_query: null, p_limit: 20, p_offset: 0 })
    .select('id, created_at');
  if (error) throw error;
  const since = Date.parse(sinceIso);
  return ((data ?? []) as { created_at: string }[]).filter((row) => Date.parse(row.created_at) > since).length;
}
