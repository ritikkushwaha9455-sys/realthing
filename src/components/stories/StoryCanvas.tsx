import { useEffect, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import type { PollResults, StoryElement, StoryKind, StoryLayout } from '../../services/stories';
import { Icon } from '../ui/Icon';
import { DECOR, FONTS } from './stickers';

export interface CanvasStory {
  kind: StoryKind;
  mediaUrl: string | null;
  background: string;
  layout: StoryLayout;
  elements: StoryElement[];
}

interface Interactive {
  results: PollResults;
  isOwner: boolean;
  onVote: (stickerId: string, choice: 0 | 1) => void;
  onAnswer: (stickerId: string, body: string) => Promise<void>;
  onFocusChange?: (typing: boolean) => void;
}

interface StoryCanvasProps {
  story: CanvasStory;
  mode: 'edit' | 'view';
  selectedId?: string | null;
  videoRef?: RefObject<HTMLVideoElement>;
  videoMuted?: boolean;
  interactive?: Interactive;
  onElementPointerDown?: (event: ReactPointerEvent, element: StoryElement) => void;
  onHandlePointerDown?: (event: ReactPointerEvent, element: StoryElement) => void;
  onBackgroundPointerDown?: (event: ReactPointerEvent) => void;
  onElementDoubleClick?: (element: StoryElement) => void;
  className?: string;
  children?: ReactNode;
}

const PILL_BASE = 'inline-flex items-center gap-[1.5cqw] whitespace-nowrap rounded-[2.5cqw] bg-white px-[3.5cqw] py-[2cqw] text-[4.4cqw] font-bold shadow-lg';
const PILL = `${PILL_BASE} text-[#111]`;
const LINK_PILL = `${PILL_BASE} text-[#0A5BA8]`;
const stop = (event: ReactPointerEvent) => event.stopPropagation();

/** The 9:16 story surface. Everything inside is sized in cqw so it looks the same at any size. */
export function StoryCanvas({
  story,
  mode,
  selectedId,
  videoRef,
  videoMuted,
  interactive,
  onElementPointerDown,
  onHandlePointerDown,
  onBackgroundPointerDown,
  onElementDoubleClick,
  className = '',
  children,
}: StoryCanvasProps) {
  const layout = story.layout ?? {};
  const mediaStyle: CSSProperties = {
    transform: `translate(${(layout.offsetX ?? 0) * 100}%, ${(layout.offsetY ?? 0) * 100}%) scale(${layout.zoom ?? 1})${layout.mirror ? ' scaleX(-1)' : ''}`,
  };
  const fitClass = layout.fit === 'fit' ? 'object-contain' : 'object-cover';

  return (
    <div
      className={`relative aspect-[9/16] select-none overflow-hidden ${className}`}
      style={{ containerType: 'inline-size', background: story.kind === 'text' ? story.background : '#000' }}
      onPointerDown={onBackgroundPointerDown}
    >
      {story.kind === 'photo' && story.mediaUrl && (
        <img src={story.mediaUrl} alt="" draggable={false} className={`pointer-events-none absolute inset-0 h-full w-full ${fitClass}`} style={mediaStyle} />
      )}
      {story.kind === 'video' && story.mediaUrl && (
        <video
          ref={videoRef}
          src={story.mediaUrl}
          playsInline
          muted={videoMuted ?? layout.muted ?? false}
          preload="auto"
          className={`pointer-events-none absolute inset-0 h-full w-full ${fitClass}`}
          style={mediaStyle}
        />
      )}

      {story.elements.map((element, index) => {
        const selected = mode === 'edit' && element.id === selectedId;
        return (
          <div
            key={element.id}
            data-element={element.id}
            className={`absolute ${mode === 'edit' ? 'cursor-move touch-none' : ''}`}
            style={{
              left: `${element.x * 100}%`,
              top: `${element.y * 100}%`,
              zIndex: index + 1,
              transform: `translate(-50%, -50%) rotate(${element.rotation}deg) scale(${element.scale})`,
            }}
            onPointerDown={mode === 'edit' ? (event) => onElementPointerDown?.(event, element) : undefined}
            onDoubleClick={mode === 'edit' ? () => onElementDoubleClick?.(element) : undefined}
          >
            <div className={`relative ${selected ? 'rounded-[1.5cqw] outline outline-[0.5cqw] outline-offset-[1cqw] outline-white/90 [box-shadow:0_0_0_1.2cqw_rgba(0,0,0,0.25)]' : ''}`}>
              <ElementBody element={element} mode={mode} interactive={interactive} />
              {selected && (
                <span
                  role="presentation"
                  title="Drag to resize and rotate"
                  className="absolute -bottom-[3.5cqw] -right-[3.5cqw] flex h-[7cqw] w-[7cqw] cursor-nwse-resize items-center justify-center rounded-full bg-white text-[4cqw] text-[#111] shadow-md"
                  style={{ transform: `scale(${1 / element.scale})` }}
                  onPointerDown={(event) => {
                    event.stopPropagation();
                    onHandlePointerDown?.(event, element);
                  }}
                >
                  <Icon name="refresh" />
                </span>
              )}
            </div>
          </div>
        );
      })}
      {children}
    </div>
  );
}

function ElementBody({ element, mode, interactive }: { element: StoryElement; mode: 'edit' | 'view'; interactive?: Interactive }) {
  switch (element.type) {
    case 'text': {
      const font = FONTS[element.font ?? 'sans'] ?? FONTS.sans;
      const color = element.color ?? '#FFFFFF';
      const boxed = Boolean(element.boxed);
      const textColor = boxed ? (color.toUpperCase() === '#FFFFFF' ? '#111111' : '#FFFFFF') : color;
      return (
        <p
          className={`max-w-[86cqw] whitespace-pre-wrap break-words leading-tight ${boxed ? 'rounded-[2cqw] px-[3cqw] py-[1.5cqw]' : ''}`}
          style={{
            fontFamily: font.family,
            fontWeight: font.weight,
            fontSize: `${element.size ?? 8}cqw`,
            color: textColor,
            background: boxed ? color : undefined,
            textAlign: element.align ?? 'center',
            textShadow: boxed ? undefined : '0 0.3cqw 1.2cqw rgba(0,0,0,0.45)',
            width: 'max-content',
          }}
        >
          {element.text}
        </p>
      );
    }
    case 'emoji':
      return <span className="block text-[16cqw] leading-none">{element.emoji}</span>;
    case 'sticker': {
      const decor = DECOR[element.sticker ?? ''];
      return decor ? <span className="block w-[26cqw] drop-shadow-lg [&>svg]:h-auto [&>svg]:w-full">{decor.svg}</span> : null;
    }
    case 'mention':
      return mode === 'view' ? (
        <Link to={`/u/${element.handle}`} className={PILL} onPointerDown={stop}>
          @{element.handle}
        </Link>
      ) : (
        <span className={PILL}>@{element.handle}</span>
      );
    case 'hashtag':
      return mode === 'view' ? (
        <Link to={`/explore?q=${encodeURIComponent(`#${element.tag}`)}`} className={PILL} onPointerDown={stop}>
          #{element.tag}
        </Link>
      ) : (
        <span className={PILL}>#{element.tag}</span>
      );
    case 'link': {
      const body = (
        <>
          <Icon name="link" />
          <span className="max-w-[56cqw] truncate">{element.label || element.url}</span>
        </>
      );
      return mode === 'view' ? (
        <a href={element.url} target="_blank" rel="noopener noreferrer nofollow" className={LINK_PILL} onPointerDown={stop}>
          {body}
        </a>
      ) : (
        <span className={LINK_PILL}>{body}</span>
      );
    }
    case 'countdown':
      return (
        <div className="w-[62cqw] rounded-[3cqw] bg-white px-[4cqw] py-[3cqw] text-center text-[#111] shadow-lg">
          <p className="truncate text-[4.2cqw] font-semibold uppercase tracking-wide text-[#555]">{element.title}</p>
          <Countdown endsAt={element.endsAt ?? ''} />
        </div>
      );
    case 'poll':
      return <PollBox element={element} interactive={mode === 'view' ? interactive : undefined} />;
    case 'question':
      return <QuestionBox element={element} interactive={mode === 'view' ? interactive : undefined} />;
    default:
      return null;
  }
}

function Countdown({ endsAt }: { endsAt: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const end = new Date(endsAt).getTime();
  const left = Math.max(0, Math.floor((end - now) / 1000));
  if (!Number.isFinite(end) || left <= 0) return <p className="text-[7cqw] font-bold">Ended</p>;
  const days = Math.floor(left / 86400);
  const hours = Math.floor((left % 86400) / 3600);
  const minutes = Math.floor((left % 3600) / 60);
  const seconds = left % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <p className="font-mono text-[7cqw] font-bold tabular-nums">
      {days > 0 ? `${days}d ${hours}h ${minutes}m` : `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`}
    </p>
  );
}

function PollBox({ element, interactive }: { element: StoryElement; interactive?: Interactive }) {
  const result = interactive?.results[element.id];
  const counts = result?.counts ?? [0, 0];
  const total = counts[0] + counts[1];
  const showResults = Boolean(interactive && (interactive.isOwner || (result && result.mine !== null)));
  const options = element.options ?? ['Yes', 'No'];

  return (
    <div className="w-[64cqw] rounded-[3cqw] bg-white p-[3cqw] text-[#111] shadow-lg">
      <p className="mb-[2cqw] text-center text-[4.6cqw] font-bold leading-snug">{element.question}</p>
      <div className="flex flex-col gap-[1.5cqw]">
        {options.map((option, index) => {
          const choice = index as 0 | 1;
          const pct = total ? Math.round((counts[choice] / total) * 100) : 0;
          return (
            <button
              key={index}
              type="button"
              disabled={!interactive || showResults}
              aria-label={showResults ? `${option}: ${pct}%` : `Vote ${option}`}
              onPointerDown={stop}
              onClick={() => interactive?.onVote(element.id, choice)}
              className="relative overflow-hidden rounded-[2cqw] border border-[#ddd] px-[3cqw] py-[2.2cqw] text-left text-[4.2cqw] font-semibold disabled:cursor-default"
            >
              {showResults && <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-[#1D9BF0]/20" style={{ width: `${pct}%` }} />}
              <span className="relative flex items-center justify-between gap-[2cqw]">
                <span className="truncate">
                  {option}
                  {result?.mine === choice && ' ✓'}
                </span>
                {showResults && <span className="tabular-nums">{pct}%</span>}
              </span>
            </button>
          );
        })}
      </div>
      {showResults && (
        <p className="mt-[1.5cqw] text-center text-[3.4cqw] text-[#666]">
          {total} {total === 1 ? 'vote' : 'votes'}
        </p>
      )}
    </div>
  );
}

function QuestionBox({ element, interactive }: { element: StoryElement; interactive?: Interactive }) {
  const [answer, setAnswer] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const live = interactive && !interactive.isOwner;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const body = answer.trim();
    if (!body || !interactive || busy) return;
    setBusy(true);
    try {
      await interactive.onAnswer(element.id, body);
      setSent(true);
      setAnswer('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-[64cqw] overflow-hidden rounded-[3cqw] bg-white text-[#111] shadow-lg">
      <p className="bg-[#111] px-[3cqw] py-[2.5cqw] text-center text-[4.4cqw] font-bold leading-snug text-white">{element.question}</p>
      {live ? (
        sent ? (
          <p className="px-[3cqw] py-[3cqw] text-center text-[4cqw] font-semibold">Sent ✓</p>
        ) : (
          <form onSubmit={submit} onPointerDown={stop} className="flex items-center gap-[1.5cqw] p-[2cqw]">
            <label htmlFor={`answer-${element.id}`} className="sr-only">
              Your answer
            </label>
            <input
              id={`answer-${element.id}`}
              value={answer}
              maxLength={200}
              onChange={(event) => setAnswer(event.target.value)}
              onFocus={() => interactive.onFocusChange?.(true)}
              onBlur={() => interactive.onFocusChange?.(false)}
              placeholder="Type something…"
              className="min-w-0 flex-1 rounded-[2cqw] bg-[#f1f1f1] px-[2.5cqw] py-[2cqw] text-[4cqw] text-[#111] outline-none placeholder:text-[#888]"
            />
            <button type="submit" disabled={!answer.trim() || busy} className="rounded-[2cqw] bg-[#111] px-[3cqw] py-[2cqw] text-[3.8cqw] font-bold text-white disabled:opacity-40">
              Send
            </button>
          </form>
        )
      ) : (
        <p className="px-[3cqw] py-[3cqw] text-center text-[3.8cqw] text-[#777]">{interactive?.isOwner ? 'Answers show in Viewers' : 'Viewers can answer here'}</p>
      )}
    </div>
  );
}
