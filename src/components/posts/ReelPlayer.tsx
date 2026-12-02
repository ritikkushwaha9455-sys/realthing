import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { mediaProgress } from '../../hooks/useExclusivePlayback';
import { registerFeedVideo, setUserPaused } from '../../lib/feedAutoplay';
import { formatDuration } from '../../lib/format';
import { onSoundPrefChange, saveDataOn, setSoundPref } from '../../lib/sound';
import { Icon } from '../ui/Icon';

type FullscreenVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

/**
 * Feed video: loads when it gets close to the screen, plays by itself when ≥ 60% visible
 * (one video at a time, see lib/feedAutoplay), keeps its real shape (no stretching).
 */
export function ReelPlayer({ src, label, poster }: { src: string; label: string; poster?: string | null }) {
  const wrapper = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false);
  const [ratio, setRatio] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [autoMuted, setAutoMuted] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [userPaused, setPausedByUser] = useState(false);
  const autoplay = !saveDataOn();

  // Only create the <video> when it is within ~1 screen of being visible (saves data and battery).
  useEffect(() => {
    const element = wrapper.current;
    if (!element || near) return;
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver((records) => records.some((record) => record.isIntersecting) && setNear(true), { rootMargin: '600px 0px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, [near]);

  // Join the autoplay coordinator once the video exists.
  useEffect(() => {
    const element = wrapper.current;
    const video = videoRef.current;
    if (!near || failed || !element || !video || !autoplay) return;
    return registerFeedVideo(element, video, setAutoMuted);
  }, [near, failed, attempt, autoplay]);

  // Starting this video pauses any song that is playing (and songs pause it in return).
  useEffect(() => {
    const video = videoRef.current;
    if (!near || !video) return;
    const announce = () => window.dispatchEvent(new CustomEvent('realfeed:media-play', { detail: video }));
    const onOther = (event: Event) => {
      const source = (event as CustomEvent<HTMLMediaElement>).detail;
      if (source !== video && source.tagName === 'AUDIO' && !video.paused) video.pause();
    };
    video.addEventListener('play', announce);
    window.addEventListener('realfeed:media-play', onOther);
    return () => {
      video.removeEventListener('play', announce);
      window.removeEventListener('realfeed:media-play', onOther);
    };
  }, [near, attempt, failed]);

  // Another player changed the sound choice: follow it (only while not playing, to avoid surprises).
  useEffect(
    () =>
      onSoundPrefChange((pref) => {
        const video = videoRef.current;
        if (video && video.paused) video.muted = pref === 'off';
      }),
    [],
  );

  function togglePlay() {
    const video = videoRef.current;
    const element = wrapper.current;
    if (!video || !element) return;
    if (video.paused) {
      setPausedByUser(false);
      // play() inside the tap, so browsers allow sound.
      void video.play().catch(() => {
        video.muted = true;
        void video.play().catch(() => setFailed(true));
      });
      setUserPaused(element, false);
    } else {
      video.pause();
      setPausedByUser(true);
      setUserPaused(element, true);
    }
  }

  function toggleMute() {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setAutoMuted(false);
    setSoundPref(video.muted ? 'off' : 'on');
    if (!video.muted && video.paused) void video.play().catch(() => undefined);
  }

  function fullscreen() {
    const video = videoRef.current as FullscreenVideo | null;
    if (!video) return;
    if (video.requestFullscreen) void video.requestFullscreen().catch(() => undefined);
    else video.webkitEnterFullscreen?.();
  }

  function retry() {
    setFailed(false);
    setBuffering(false);
    setAttempt((value) => value + 1);
  }

  // Real shape, kept between a tall 9:16 and a wide 16:9; 4:5 until the size is known.
  const shape = ratio ? Math.min(16 / 9, Math.max(9 / 16, ratio)) : 4 / 5;

  return (
    <div ref={wrapper} className="relative overflow-hidden bg-black sm:mx-md sm:rounded-md" style={{ aspectRatio: String(shape), maxHeight: '75vh' }} data-feed-video>
      {failed ? (
        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-sm px-md text-center text-white">
          <Icon name="error" className="text-[26px] text-white/70" />
          <p className="font-body text-body-sm">This video can’t play right now.</p>
          <button type="button" onClick={retry} className="rounded-full bg-white px-4 py-1.5 font-label text-label-md text-black">
            Try again
          </button>
        </div>
      ) : near ? (
        <video
          key={attempt}
          ref={videoRef}
          // "#t=0.1" draws the first frame instead of a black box when there is no poster.
          src={poster ? src : `${src}#t=0.1`}
          poster={poster ?? undefined}
          playsInline
          loop
          muted={muted}
          preload="metadata"
          aria-label={label}
          onClick={togglePlay}
          onPlay={() => setPlaying(true)}
          onPlaying={() => setBuffering(false)}
          onPause={() => setPlaying(false)}
          onWaiting={() => setBuffering(true)}
          onCanPlay={() => setBuffering(false)}
          onVolumeChange={(event) => setMuted(event.currentTarget.muted)}
          onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
          onLoadedMetadata={(event) => {
            const { videoWidth, videoHeight, duration: length } = event.currentTarget;
            if (videoWidth && videoHeight) setRatio(videoWidth / videoHeight);
            setDuration(Number.isFinite(length) ? length : 0);
          }}
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full cursor-pointer object-contain"
        />
      ) : poster ? (
        <img src={poster} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-contain" />
      ) : null}

      {!failed && buffering && playing && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center" role="status">
          <Icon name="progress_activity" className="animate-spin text-[32px] text-white/85" />
          <span className="sr-only">Loading video…</span>
        </span>
      )}

      {!failed && !playing && (userPaused || !autoplay || !near) && (
        <button type="button" onClick={near ? togglePlay : () => setNear(true)} aria-label={`Play ${label}`} className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/55 text-[30px] text-white backdrop-blur-sm">
            <Icon name="play_arrow" />
          </span>
        </button>
      )}

      {!failed && autoMuted && muted && playing && (
        <button type="button" onClick={toggleMute} className="absolute right-sm top-sm inline-flex min-h-[32px] items-center gap-1 rounded-full bg-black/60 px-3 py-1.5 font-label text-label-sm text-white backdrop-blur-sm">
          <Icon name="volume_off" className="text-[14px]" />
          Tap for sound
        </button>
      )}

      {!failed && near && (
        <div className="absolute inset-x-0 bottom-0 flex items-center gap-md bg-gradient-to-t from-black/75 to-transparent px-sm pb-sm pt-lg text-white">
          <button type="button" onClick={togglePlay} aria-label={playing ? `Pause ${label}` : `Play ${label}`} className="tap-target rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
            <Icon name={playing ? 'pause' : 'play_arrow'} className="text-[20px]" />
          </button>
          <span className="font-label text-label-sm tabular-nums">{formatDuration(time)}</span>
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.1}
            value={Math.min(time, duration || 0)}
            aria-label="Seek"
            aria-valuetext={`${formatDuration(time)} of ${formatDuration(duration)}`}
            onChange={(event) => {
              const video = videoRef.current;
              if (video) video.currentTime = Number(event.target.value);
            }}
            style={{ '--progress': mediaProgress(time, duration) } as CSSProperties}
            className="media-range media-range-light min-w-0 flex-1"
          />
          <button type="button" onClick={toggleMute} aria-label={muted ? 'Turn sound on' : 'Mute'} aria-pressed={!muted} className="tap-target rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
            <Icon name={muted ? 'volume_off' : 'volume_up'} className="text-[18px]" />
          </button>
          <button type="button" onClick={fullscreen} aria-label="Full screen" className="tap-target rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
            <Icon name="fullscreen" className="text-[18px]" />
          </button>
        </div>
      )}
    </div>
  );
}
