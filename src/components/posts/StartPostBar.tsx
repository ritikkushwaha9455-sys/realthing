import { useAuth } from '../../context/AuthContext';
import { useComposer } from '../../context/ComposerContext';
import { Avatar } from '../ui/Avatar';

/** Threads-style "What’s new?" prompt at the top of the feed for logged-in people. */
export function StartPostBar() {
  const { profile } = useAuth();
  const { openComposer } = useComposer();
  if (!profile) return null;
  const firstName = profile.displayName.split(' ')[0];

  return (
    <button
      type="button"
      onClick={openComposer}
      aria-label="Start a post"
      className="card flex w-full items-center gap-md p-md text-left transition-colors duration-state-change hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <Avatar name={profile.displayName} url={profile.avatarUrl} className="h-10 w-10" />
      <span className="min-w-0 flex-1 truncate font-body text-body-lg text-on-surface-variant">What’s new, {firstName}?</span>
      <span aria-hidden="true" className="rounded-full bg-primary px-md py-2 font-label text-label-lg text-on-primary">
        Post
      </span>
    </button>
  );
}
