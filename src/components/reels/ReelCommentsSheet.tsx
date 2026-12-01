import { useEffect, useRef, useState } from 'react';
import { fetchComments } from '../../services/comments';
import type { Comment, Post } from '../../types/models';
import { Replies } from '../posts/Replies';
import { Icon } from '../ui/Icon';

/** Comments for a reel: a bottom sheet on phones, a side panel on computers. */
export function ReelCommentsSheet({ post, onClose, onCountChange }: { post: Post | null; onClose: () => void; onCountChange: (delta: number) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const postId = post?.id;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (postId && !dialog.open) dialog.showModal();
    if (!postId && dialog.open) dialog.close();
  }, [postId]);

  useEffect(() => {
    if (!postId) return;
    let active = true;
    setStatus('loading');
    setComments([]);
    fetchComments(postId)
      .then((list) => {
        if (!active) return;
        setComments(list);
        setStatus('ready');
      })
      .catch(() => active && setStatus('error'));
    return () => {
      active = false;
    };
  }, [postId]);

  return (
    <dialog
      ref={ref}
      aria-label="Comments"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => event.target === ref.current && onClose()}
      className="fixed inset-x-0 bottom-0 top-auto m-0 h-[75dvh] max-h-none w-full max-w-none overflow-hidden rounded-t-2xl bg-surface p-0 text-on-surface shadow-lg backdrop:bg-black/50 lg:inset-y-0 lg:left-auto lg:right-0 lg:h-full lg:w-[420px] lg:rounded-none"
    >
      {post && (
        <div className="flex h-full flex-col">
          <div className="relative flex justify-center pt-2 lg:hidden" aria-hidden="true">
            <span className="h-1.5 w-10 rounded-full bg-outline" />
          </div>
          <button type="button" onClick={onClose} aria-label="Close comments" className="icon-btn absolute right-2 top-2 z-10">
            <Icon name="close" className="text-[20px]" />
          </button>
          <div className="min-h-0 flex-1">
            {status === 'loading' && <p className="px-md py-xl text-center font-body text-body-md text-on-surface-variant">Loading comments…</p>}
            {status === 'error' && <p className="px-md py-xl text-center font-body text-body-md text-error">Comments didn’t load. Close and try again.</p>}
            {status === 'ready' && <Replies post={post} comments={comments} onCommentsChange={setComments} onCountChange={onCountChange} embedded />}
          </div>
        </div>
      )}
    </dialog>
  );
}
