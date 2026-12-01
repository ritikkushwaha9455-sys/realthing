import { formatCount, pluralize } from '../../lib/format';
import type { Post } from '../../types/models';

interface PollOptionsProps {
  post: Post;
  isOwner: boolean;
  onVote: (optionId: string) => void;
}

/** Poll answers from the Stitch lime poll card. Results show after you vote (authors always see them). */
export function PollOptions({ post, isOwner, onVote }: PollOptionsProps) {
  const total = post.pollOptions.reduce((sum, option) => sum + option.voteCount, 0);
  const showResults = Boolean(post.myVote) || isOwner;

  return (
    <div role="group" aria-label={`Poll: ${post.body}`} className="flex flex-col gap-xs">
      {post.pollOptions.map((option) => {
        const chosen = post.myVote === option.id;
        const percent = total ? Math.round((option.voteCount / total) * 100) : 0;
        return (
          <button
            key={option.id}
            type="button"
            onClick={() => onVote(option.id)}
            disabled={showResults}
            aria-pressed={chosen}
            className={`flex w-full items-center justify-between gap-sm rounded-md border px-md py-sm text-left transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-default ${
              chosen
                ? 'border-primary bg-primary text-on-primary'
                : 'border-outline-variant bg-surface text-on-surface enabled:hover:bg-surface-secondary'
            }`}
          >
            <span className="font-body text-body-md">{option.label}</span>
            {showResults && (
              <span className={`font-label text-label-sm tabular-nums ${chosen ? 'text-on-primary' : 'text-on-surface-variant'}`}>
                {percent}%
              </span>
            )}
          </button>
        );
      })}
      {showResults && (
        <p className="pt-xs font-body text-body-sm text-on-surface-variant">
          {formatCount(total)} {pluralize(total, 'vote', 'votes')}
        </p>
      )}
    </div>
  );
}
