import { isR2Path, r2Remove, r2Sign, type MediaBucket } from './r2';
import { supabase } from './supabase';

// One place that knows where a file lives: names starting with "r2-" are in Cloudflare R2,
// everything else is in Supabase Storage (old files keep working exactly as before).

/** Signed links for the files the viewer may see, from both stores. */
export async function signPaths(bucket: MediaBucket, paths: (string | null | undefined)[], seconds: number): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter((path): path is string => Boolean(path)))];
  const r2 = unique.filter(isR2Path);
  const old = unique.filter((path) => !isR2Path(path));
  const [fromR2, fromSupabase] = await Promise.all([
    r2.length
      ? r2Sign(bucket, r2).catch((error) => {
          console.error('Could not sign R2 media links', error);
          return new Map<string, string>();
        })
      : new Map<string, string>(),
    old.length
      ? supabase.storage
          .from(bucket)
          .createSignedUrls(old, seconds)
          .then(({ data, error }) => {
            if (error) console.error('Could not sign media links', error);
            const map = new Map<string, string>();
            for (const item of data ?? []) if (item.path && item.signedUrl && !item.error) map.set(item.path, item.signedUrl);
            return map;
          })
      : new Map<string, string>(),
  ]);
  return new Map([...fromSupabase, ...fromR2]);
}

/** Removes files from whichever store holds them. Returns what was removed and the first problem, if any. */
export async function removePaths(bucket: MediaBucket, paths: (string | null | undefined)[]): Promise<{ removed: string[]; error: unknown }> {
  const unique = [...new Set(paths.filter((path): path is string => Boolean(path)))];
  const r2 = unique.filter(isR2Path);
  const old = unique.filter((path) => !isR2Path(path));
  const removed: string[] = [];
  let problem: unknown = null;
  if (r2.length) {
    try {
      removed.push(...(await r2Remove(bucket, r2)));
    } catch (error) {
      problem = error;
    }
  }
  if (old.length) {
    const { data, error } = await supabase.storage.from(bucket).remove(old);
    if (error) problem ??= error;
    removed.push(...(data ?? []).map((item) => item.name));
  }
  return { removed, error: problem };
}
