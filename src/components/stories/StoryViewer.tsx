import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { timeAgo } from '../../lib/format';
import { uuid } from '../../lib/uuid';
import { sendMessage, startConversation } from '../../services/messages';
import {
  REACTIONS,
  STORY_PHOTO_MS,
  answerQuestion,
  deleteStory,
  fetchInsights,
  fetchPollResults,
  fetchStories,
  reactToStory,
  recordView,
  votePoll,
  type PollResults,
  type Story,
  type StoryInsights,
  type StoryRing,
} from '../../services/stories';
import { Avatar } from '../ui/Avatar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Icon } from '../ui/Icon';
import { UserName } from '../ui/UserName';
import { StoryCanvas } from './StoryCanvas';

interface StoryViewerProps {
  rings: StoryRing[];
  startIndex: number;
  startStoryId?: string;
  onClose: () => void;
  /** Called when every story of a person has been seen. */
  onSeen?: (authorId: string) => void;
  /** Called when the owner deletes their last story. */
  onEmpty?: (authorId: string) => void;
}

export function StoryViewer({ rings, startIndex, startStoryId, onClose, onSeen, onEmpty }: StoryViewerProps) {
  const { user } = useAuth();
  const { toast } = useToast();

  const [authorIndex, setAuthorIndex] = useState(startIndex);
  const [storyIndex, setStoryIndex] = useState(0);
  const [cache, setCache] = useState<Record<string, Story[]>>({});
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const [typing, setTyping] = useState(false);
  const [hidden, setHidden] = useState(typeof document !== 'undefined' && document.hidden);
  const [userPaused, setUserPaused] = useState(false);
  const [ready, setReady] = useState(false);
  const [muted, setMuted] = useState(false);
  const [results, setResults] = useState<PollResults>({});
  const [reply, setReply] = useState('');
  const [insights, setInsights] = useState<StoryInsights | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const goLast = useRef(false);
  const firstOpen = useRef(true);
  const press = useRef<{ x: number; y: number; time: number; timer: number; held: boolean } | null>(null);

  const ring = rings[authorIndex];
  const stories = ring ? cache[ring.authorId] : undefined;
  const story = stories?.[storyIndex];
  const isOwner = Boolean(user && story && story.authorId === user.id);
  const paused = holding || typing || hidden || userPaused || Boolean(insights) || confirmDelete;

  // ---- loading ----
  const load = useCallback(
    async (authorId: string) => {
      const found = await fetchStories(authorId, user?.id ?? null);
      setCache((current) => ({ ...current, [authorId]: found }));
      return found;
    },
    [user?.id],
  );

  useEffect(() => {
    if (!ring) return;
    let cancelled = false;
    setLoadError(null);
    const pick = (list: Story[]) => {
      if (cancelled) return;
      if (!list.length) {
        // Nothing left from this person (expired or deleted): skip ahead.
        if (authorIndex < rings.length - 1) setAuthorIndex(authorIndex + 1);
        else onClose();
        return;
      }
      let index = 0;
      if (firstOpen.current && startStoryId) {
        index = Math.max(0, list.findIndex((item) => item.id === startStoryId));
      } else if (goLast.current) {
        index = list.length - 1;
      } else {
        const unseen = list.findIndex((item) => !item.seen);
        index = unseen >= 0 ? unseen : 0;
      }
      firstOpen.current = false;
      goLast.current = false;
      setStoryIndex(index);
      setProgress(0);
    };
    const cached = cache[ring.authorId];
    if (cached) pick(cached);
    else
      load(ring.authorId)
        .then(pick)
        .catch((problem) => !cancelled && setLoadError(errorMessage(problem, 'Stories could not be loaded.')));
    const next = rings[authorIndex + 1];
    if (next && !cache[next.authorId]) void load(next.authorId).catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authorIndex, ring?.authorId]);

  // ---- each new story ----
  useEffect(() => {
    if (!story || !ring) return;
    setProgress(0);
    setReady(story.kind !== 'video');
    setResults({});
    setReply('');
    if (!isOwner && user) {
      void recordView(story.id).catch(() => undefined);
      if (!story.seen) {
        setCache((current) => ({
          ...current,
          [ring.authorId]: (current[ring.authorId] ?? []).map((item) => (item.id === story.id ? { ...item, seen: true } : item)),
        }));
      }
    }
    if (stories && storyIndex === stories.length - 1) onSeen?.(ring.authorId);
    if (story.elements.some((element) => element.type === 'poll')) {
      fetchPollResults(story.id)
        .then(setResults)
        .catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story?.id]);

  // ---- navigation ----
  const next = useCallback(() => {
    if (stories && storyIndex < stories.length - 1) {
      setStoryIndex(storyIndex + 1);
    } else if (authorIndex < rings.length - 1) {
      setAuthorIndex(authorIndex + 1);
    } else {
      onClose();
    }
  }, [stories, storyIndex, authorIndex, rings.length, onClose]);

  const prev = useCallback(() => {
    if (storyIndex > 0) {
      setStoryIndex(storyIndex - 1);
    } else if (authorIndex > 0) {
      goLast.current = true;
      setAuthorIndex(authorIndex - 1);
    } else {
      setProgress(0);
      const video = videoRef.current;
      if (video && story) video.currentTime = story.layout.trimStart ?? 0;
    }
  }, [storyIndex, authorIndex, story]);

  // ---- timing: photo / text ----
  useEffect(() => {
    if (!story || story.kind === 'video' || paused) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const delta = now - last;
      last = now;
      setProgress((value) => {
        const updated = value + delta / STORY_PHOTO_MS;
        return updated >= 1 ? 1 : updated;
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story?.id, paused]);

  useEffect(() => {
    if (progress >= 1) next();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress >= 1]);

  // ---- timing: video ----
  useEffect(() => {
    const video = videoRef.current;
    if (!story || story.kind !== 'video' || !video) return;
    const start = story.layout.trimStart ?? 0;
    const end = () => story.layout.trimEnd ?? video.duration;
    const onLoaded = () => {
      video.currentTime = start;
      setReady(true);
    };
    const onTime = () => {
      const stop = end();
      const span = Math.max(0.1, stop - start);
      if (video.currentTime >= stop) {
        video.pause();
        setProgress(1);
        return;
      }
      setProgress(Math.min(1, Math.max(0, (video.currentTime - start) / span)));
    };
    const onEnded = () => setProgress(1);
    video.addEventListener('loadedmetadata', onLoaded);
    video.addEventListener('timeupdate', onTime);
    video.addEventListener('ended', onEnded);
    if (video.readyState >= 1) onLoaded();
    return () => {
      video.removeEventListener('loadedmetadata', onLoaded);
      video.removeEventListener('timeupdate', onTime);
      video.removeEventListener('ended', onEnded);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story?.id]);

  useEffect(() => {
    const video = videoRef.current;
    if (!story || story.kind !== 'video' || !video || !ready) return;
    if (paused) {
      video.pause();
      return;
    }
    video.play().catch(() => {
      // Autoplay with sound was blocked: try again muted.
      setMuted(true);
      video.muted = true;
      void video.play().catch(() => undefined);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story?.id, paused, ready]);

  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // ---- keyboard + scroll lock ----
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea')) {
        if (event.key === 'Escape') (event.target as HTMLElement).blur();
        return;
      }
      if (confirmDelete) return;
      if (event.key === 'ArrowRight') next();
      else if (event.key === 'ArrowLeft') prev();
      else if (event.key === 'Escape') {
        if (insights) setInsights(null);
        else onClose();
      } else if (event.key === ' ') {
        event.preventDefault();
        setUserPaused((value) => !value);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, onClose, insights, confirmDelete]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  // ---- tap / hold / swipe ----
  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if ((event.target as HTMLElement).closest('a, button, input, textarea, form')) return;
    const timer = window.setTimeout(() => {
      if (press.current) {
        press.current.held = true;
        setHolding(true);
      }
    }, 200);
    press.current = { x: event.clientX, y: event.clientY, time: Date.now(), timer, held: false };
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const current = press.current;
    press.current = null;
    if (!current) return;
    window.clearTimeout(current.timer);
    setHolding(false);
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    if (dy > 90 && Math.abs(dx) < 80) {
      onClose();
      return;
    }
    if (current.held) return;
    const box = event.currentTarget.getBoundingClientRect();
    if (event.clientX - box.left < box.width / 3) prev();
    else next();
  }

  function onPointerCancel() {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
    setHolding(false);
  }

  // ---- actions ----
  async function sendReply(event: React.FormEvent) {
    event.preventDefault();
    const text = reply.trim();
    if (!text || !story || !ring) return;
    try {
      const conversationId = await startConversation(story.authorId);
      await sendMessage(conversationId, uuid(), `Replied to your story: ${text}\n${window.location.origin}/stories/${story.id}`, null);
      setReply('');
      (document.activeElement as HTMLElement | null)?.blur();
      toast('Reply sent');
    } catch (problem) {
      toast(errorMessage(problem, 'Your reply could not be sent.'));
    }
  }

  async function react(emoji: string) {
    if (!story) return;
    try {
      await reactToStory(story.id, emoji);
      toast(`Sent ${emoji}`);
    } catch (problem) {
      toast(errorMessage(problem));
    }
  }

  async function share() {
    if (!story) return;
    const link = `${window.location.origin}/stories/${story.id}`;
    try {
      await navigator.clipboard.writeText(link);
      toast('Link copied');
    } catch {
      toast(link);
    }
  }

  async function vote(stickerId: string, choice: 0 | 1) {
    if (!story) return;
    if (!user) {
      toast('Log in to vote');
      return;
    }
    try {
      setResults(await votePoll(story.id, stickerId, choice));
    } catch (problem) {
      toast(errorMessage(problem));
    }
  }

  async function answer(stickerId: string, body: string) {
    if (!story) return;
    if (!user) {
      toast('Log in to answer');
      throw new Error('signed out');
    }
    try {
      await answerQuestion(story.id, stickerId, body);
    } catch (problem) {
      toast(errorMessage(problem));
      throw problem;
    }
  }

  async function openInsights() {
    if (!story) return;
    try {
      setInsights(await fetchInsights(story.id));
    } catch (problem) {
      toast(errorMessage(problem));
    }
  }

  async function removeStory() {
    if (!story || !ring || !stories) return;
    try {
      await deleteStory(story);
      const remaining = stories.filter((item) => item.id !== story.id);
      setConfirmDelete(false);
      toast('Story deleted');
      if (!remaining.length) {
        onEmpty?.(ring.authorId);
        onClose();
        return;
      }
      setCache((current) => ({ ...current, [ring.authorId]: remaining }));
      setStoryIndex(Math.min(storyIndex, remaining.length - 1));
      setProgress(0);
    } catch (problem) {
      toast(errorMessage(problem, 'The story could not be deleted.'));
    }
  }

  if (!ring) return null;

  const iconButton = 'flex h-10 w-10 items-center justify-center rounded-full text-[22px] text-white transition hover:bg-white/15';

  return (
    <div role="dialog" aria-modal="true" aria-label={`Stories by ${ring.handle}`} className="fixed inset-0 z-[70] flex items-center justify-center bg-black text-white" style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
      <button type="button" onClick={prev} aria-label="Previous story" className="absolute left-4 top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-[24px] hover:bg-white/25 md:flex">
        <Icon name="arrow_back" />
      </button>
      <button type="button" onClick={next} aria-label="Next story" className="absolute right-4 top-1/2 z-10 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-[24px] hover:bg-white/25 md:flex">
        <Icon name="arrow_forward" />
      </button>

      <div className="relative h-full max-h-[min(100dvh,900px)] w-full max-w-[calc(min(100dvh,900px)*9/16)] overflow-hidden md:rounded-2xl">
        {story ? (
          <div className="absolute inset-0 touch-none" onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel} onContextMenu={(event) => event.preventDefault()}>
            <StoryCanvas
              key={story.id}
              story={story}
              mode="view"
              videoRef={videoRef}
              videoMuted={muted || (story.layout.muted ?? false)}
              interactive={{ results, isOwner, onVote: vote, onAnswer: answer, onFocusChange: setTyping }}
              className="absolute inset-0 m-auto max-h-full w-full"
            />
          </div>
        ) : (
          <div className="flex h-full items-center justify-center p-lg text-center">
            {loadError ? (
              <div className="flex flex-col items-center gap-sm">
                <p>{loadError}</p>
                <button type="button" onClick={onClose} className="rounded-full bg-white px-4 py-2 font-bold text-black">Close</button>
              </div>
            ) : (
              <Icon name="progress_activity" className="animate-spin text-[32px]" />
            )}
          </div>
        )}

        {/* Top: progress, author and controls */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 bg-gradient-to-b from-black/55 to-transparent px-2 pb-6 pt-2">
          <div className="flex gap-1" aria-hidden="true">
            {(stories ?? [null]).map((item, index) => (
              <div key={item?.id ?? index} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/35">
                <div className="h-full bg-white" style={{ width: `${index < storyIndex ? 100 : index === storyIndex ? progress * 100 : 0}%` }} />
              </div>
            ))}
          </div>
          <div className="pointer-events-auto mt-2 flex items-center gap-2">
            <Link to={`/u/${ring.handle}`} onClick={onClose} className="flex min-w-0 items-center gap-2">
              <Avatar name={ring.displayName} url={ring.avatarUrl} className="h-8 w-8" />
              <UserName user={ring} className="text-sm font-bold" badgeClassName="h-[14px] w-[14px]" />
            </Link>
            {story && <span className="shrink-0 text-sm text-white/70">{timeAgo(story.createdAt)}</span>}
            <span className="flex-1" />
            {story?.kind === 'video' && !story.layout.muted && (
              <button type="button" onClick={() => setMuted((value) => !value)} aria-label={muted ? 'Turn sound on' : 'Mute'} className={iconButton}>
                <Icon name={muted ? 'volume_off' : 'volume_up'} />
              </button>
            )}
            <button type="button" onClick={() => setUserPaused((value) => !value)} aria-label={userPaused ? 'Play' : 'Pause'} className={iconButton}>
              <Icon name={userPaused ? 'play_arrow' : 'pause'} />
            </button>
            <button type="button" onClick={onClose} aria-label="Close stories" className={iconButton}>
              <Icon name="close" />
            </button>
          </div>
        </div>

        {/* Bottom: owner tools, or reply + reactions */}
        {story && (
          <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/60 to-transparent px-3 pb-3 pt-8">
            {isOwner ? (
              <div className="flex items-center justify-between">
                <button type="button" onClick={openInsights} className="flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-2 text-sm font-bold backdrop-blur hover:bg-white/25">
                  <Icon name="visibility" />
                  Viewers
                </button>
                <button type="button" onClick={() => setConfirmDelete(true)} aria-label="Delete story" className={iconButton}>
                  <Icon name="delete" />
                </button>
              </div>
            ) : user ? (
              <div className="flex flex-col gap-2">
                <div className="flex justify-center gap-1">
                  {REACTIONS.map((emoji) => (
                    <button key={emoji} type="button" onClick={() => react(emoji)} aria-label={`React ${emoji}`} className="rounded-full px-1.5 py-1 text-[24px] transition hover:scale-110">
                      {emoji}
                    </button>
                  ))}
                </div>
                <form onSubmit={sendReply} className="flex items-center gap-2">
                  <label htmlFor="story-reply" className="sr-only">Reply to {ring.handle}</label>
                  <input
                    id="story-reply"
                    value={reply}
                    maxLength={500}
                    onChange={(event) => setReply(event.target.value)}
                    onFocus={() => setTyping(true)}
                    onBlur={() => setTyping(false)}
                    placeholder={`Reply to ${ring.handle}…`}
                    className="min-w-0 flex-1 rounded-full border border-white/40 bg-black/25 px-4 py-2.5 text-[16px] text-white outline-none placeholder:text-white/60 focus:border-white"
                  />
                  {reply.trim() && (
                    <button type="submit" aria-label="Send reply" className={iconButton}>
                      <Icon name="ios_share" />
                    </button>
                  )}
                  <button type="button" onClick={share} aria-label="Copy story link" className={iconButton}>
                    <Icon name="link" />
                  </button>
                </form>
              </div>
            ) : (
              <p className="text-center text-sm text-white/80">
                <Link to="/login" onClick={onClose} className="font-bold underline">Log in</Link> to reply or react
              </p>
            )}
          </div>
        )}

        {insights && (
          <section role="region" aria-label="Viewers" className="absolute inset-x-0 bottom-0 z-30 max-h-[65%] overflow-y-auto rounded-t-2xl bg-[#161616] p-md">
            <div className="mb-sm flex items-center justify-between">
              <h2 className="font-bold">
                {insights.viewers.length} {insights.viewers.length === 1 ? 'viewer' : 'viewers'}
              </h2>
              <button type="button" onClick={() => setInsights(null)} aria-label="Close viewers" className={iconButton}>
                <Icon name="close" />
              </button>
            </div>
            {insights.viewers.length === 0 && <p className="text-sm text-white/60">No one has seen this story yet.</p>}
            <ul className="flex flex-col gap-2">
              {insights.viewers.map((viewer) => (
                <li key={viewer.handle} className="flex items-center gap-2">
                  <Avatar name={viewer.display_name} url={viewer.avatar_url} className="h-9 w-9" />
                  <div className="min-w-0 flex-1">
                    <UserName user={{ handle: viewer.handle, isVerified: viewer.is_verified }} className="text-sm font-bold" badgeClassName="h-[14px] w-[14px]" />
                    <p className="text-xs text-white/60">{timeAgo(viewer.viewed_at)}</p>
                  </div>
                  {viewer.reaction && <span aria-label={`Reacted ${viewer.reaction}`} className="text-[20px]">{viewer.reaction}</span>}
                </li>
              ))}
            </ul>
            {insights.answers.length > 0 && (
              <>
                <h3 className="mb-2 mt-md font-bold">Answers</h3>
                <ul className="flex flex-col gap-2">
                  {insights.answers.map((item, index) => (
                    <li key={`${item.handle}-${index}`} className="rounded-xl bg-white/10 px-3 py-2">
                      <UserName user={{ handle: item.handle, isVerified: item.is_verified }} className="text-xs font-bold text-white/70" badgeClassName="h-[12px] w-[12px]" />
                      <p className="whitespace-pre-wrap break-words text-sm">{item.body}</p>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        )}
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete this story?"
        message="It will be removed for everyone right away."
        confirmLabel="Delete"
        danger
        onConfirm={removeStory}
        onClose={() => setConfirmDelete(false)}
      />
    </div>
  );
}
