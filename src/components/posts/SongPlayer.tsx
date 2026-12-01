import { useRef, useState, type CSSProperties } from 'react';
import { formatDuration } from '../../lib/format';
import { mediaProgress, useExclusivePlayback } from '../../hooks/useExclusivePlayback';
import { Icon } from '../ui/Icon';

interface SongPlayerProps {
  src: string | null;
  title: string;
  artist: string | null;
  coverUrl: string | null;
}

/** The grey player row from the Stitch song cards (cover, title, progress, play button). */
export function SongPlayer({ src, title, artist, coverUrl }: SongPlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);
  useExclusivePlayback(audioRef);

  function togglePlay() {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) void audio.play().catch(() => setFailed(true));
    else audio.pause();
  }

  const unavailable = !src || failed;

  return (
    <div className="flex items-center gap-md rounded-md border border-outline-variant bg-surface-secondary p-sm">
      {coverUrl && <img src={coverUrl} alt={`${title} cover`} loading="lazy" className="h-16 w-16 shrink-0 rounded-sm object-cover" />}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="truncate font-title text-title-md text-on-surface">{title}</p>
        <p className="truncate font-body text-body-sm text-on-surface-variant">
          {unavailable ? 'This track can’t play right now.' : artist || 'Unknown artist'}
        </p>
        {!unavailable && (
          <div className="flex items-center gap-xs pt-1">
            <input
              type="range"
              min={0}
              max={duration || 0}
              step={0.1}
              value={time}
              aria-label={`Seek ${title}`}
              aria-valuetext={`${formatDuration(time)} of ${formatDuration(duration)}`}
              onChange={(event) => {
                const audio = audioRef.current;
                if (audio) audio.currentTime = Number(event.target.value);
              }}
              style={{ '--progress': mediaProgress(time, duration) } as CSSProperties}
              className="media-range media-range-dark min-w-0 flex-1"
            />
            <span className="font-label text-label-sm tabular-nums text-on-surface-variant">
              {formatDuration(time)} / {formatDuration(duration)}
            </span>
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={togglePlay}
        disabled={unavailable}
        aria-label={playing ? `Pause ${title}` : `Play ${title}`}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary transition-opacity duration-state-change hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-40"
      >
        <Icon name={playing ? 'pause' : 'play_arrow'} className="text-[20px]" />
      </button>
      {src && (
        <audio
          ref={audioRef}
          src={src}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
          onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}
