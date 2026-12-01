import { useRef, useState, type CSSProperties } from 'react';
import { formatDuration } from '../../lib/format';
import { mediaProgress, useExclusivePlayback } from '../../hooks/useExclusivePlayback';
import { Icon } from '../ui/Icon';

type FullscreenVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

/** Video player with the dark control bar from the Stitch reel card. */
export function ReelPlayer({ src, label }: { src: string; label: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);
  useExclusivePlayback(videoRef);

  function togglePlay() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play().catch(() => setFailed(true));
    else video.pause();
  }

  function toggleMute() {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
  }

  function fullscreen() {
    const video = videoRef.current as FullscreenVideo | null;
    if (!video) return;
    if (video.requestFullscreen) void video.requestFullscreen().catch(() => undefined);
    else video.webkitEnterFullscreen?.();
  }

  if (failed) {
    return (
      <div className="mx-md flex h-60 items-center justify-center rounded-md bg-primary px-md text-center font-body text-body-sm text-on-primary">
        This reel can’t play right now. Refresh the page to try again.
      </div>
    );
  }

  return (
    <div className="relative mx-md overflow-hidden rounded-md bg-primary">
      <video
        ref={videoRef}
        // "#t=0.1" makes browsers draw the first frame as a preview instead of a black box.
        src={`${src}#t=0.1`}
        playsInline
        preload="metadata"
        onClick={togglePlay}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
        onError={() => setFailed(true)}
        className="h-60 w-full cursor-pointer object-cover"
        aria-label={label}
      />
      <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-sm bg-primary/80 p-sm text-on-primary">
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? `Pause ${label}` : `Play ${label}`}
          className="inline-flex items-center gap-1.5 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-surface"
        >
          <Icon name={playing ? 'pause' : 'play_arrow'} className="text-[20px]" />
          <span className="font-label text-label-sm tabular-nums">{formatDuration(time)}</span>
        </button>
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.1}
          value={time}
          aria-label="Seek"
          aria-valuetext={`${formatDuration(time)} of ${formatDuration(duration)}`}
          onChange={(event) => {
            const video = videoRef.current;
            if (video) video.currentTime = Number(event.target.value);
          }}
          style={{ '--progress': mediaProgress(time, duration) } as CSSProperties}
          className="media-range media-range-light min-w-0 flex-1"
        />
        <div className="flex items-center gap-xs">
          <button type="button" onClick={toggleMute} aria-label={muted ? 'Unmute' : 'Mute'} className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-surface">
            <Icon name={muted ? 'volume_off' : 'volume_up'} className="text-[18px]" />
          </button>
          <button type="button" onClick={fullscreen} aria-label="Full screen" className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-surface">
            <Icon name="fullscreen" className="text-[18px]" />
          </button>
        </div>
      </div>
    </div>
  );
}
