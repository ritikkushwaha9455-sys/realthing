import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { StoryViewer } from '../components/stories/StoryViewer';
import { LoadingCard, StatusCard } from '../components/ui/StatusCard';
import { useAuth } from '../context/AuthContext';
import { usePageMeta } from '../hooks/usePageMeta';
import { fetchProfileById } from '../services/profiles';
import { fetchStory, type StoryRing } from '../services/stories';

/** Opens one story from a shared link (/stories/:storyId). */
export function StoryLinkPage() {
  usePageMeta('Story · realfeed.');
  const { storyId } = useParams();
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [ring, setRing] = useState<StoryRing | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing'>('loading');

  useEffect(() => {
    if (loading || !storyId) return;
    let cancelled = false;
    (async () => {
      try {
        const story = await fetchStory(storyId, user?.id ?? null);
        if (!story || new Date(story.expiresAt).getTime() <= Date.now()) throw new Error('missing');
        const author = await fetchProfileById(story.authorId);
        if (!author) throw new Error('missing');
        if (cancelled) return;
        setRing({
          authorId: author.id,
          handle: author.handle,
          displayName: author.displayName,
          avatarUrl: author.avatarUrl,
          isVerified: Boolean(author.isVerified),
          storyCount: 1,
          latestAt: story.createdAt,
          hasUnseen: !story.seen,
        });
        setStatus('ready');
      } catch {
        if (!cancelled) setStatus('missing');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [storyId, user?.id, loading]);

  if (status === 'loading') return <LoadingCard />;
  if (status === 'missing' || !ring) {
    return (
      <div className="mx-auto w-full max-w-2xl">
        <StatusCard
          icon="schedule"
          title="This story isn’t available."
          text="Stories disappear after 24 hours, and some are only for followers."
          action={
            <button type="button" onClick={() => navigate('/')} className="btn-primary px-lg py-2.5">
              Go home
            </button>
          }
        />
      </div>
    );
  }
  return <StoryViewer rings={[ring]} startIndex={0} startStoryId={storyId} onClose={() => navigate('/')} />;
}
