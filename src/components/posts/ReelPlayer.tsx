import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { mediaProgress } from '../../hooks/useExclusivePlayback';
import { registerFeedVideo, setUserPaused } from '../../lib/feedAutoplay';
import { formatDuration } from '../../lib/format';
import { onSoundPrefChange, saveDataOn, setSoundPref } from '../../lib/sound';
import { Icon } from '../ui/Icon';

type FullscreenVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

const HIDE_AFTER_MS = 2500;
const MIN_RATIO = 9 / 16; // tallest shape shown (portrait phone video)
const MAX_RATIO = 16 / 9; // widest shape shown

/**
 * Feed video.
 * - Size: the video's real shape (from the poster first, then the video). Phones: full width, never
 *   taller than the space between the header and the bottom bar (if the screen is that short, a
 *   little is cropped top/bottom instead of showing side bars). Bigger screens: up to 80% of the
 *   screen height, centred, never cropped.
 * - Loads near the screen, plays by itself when ≥ 60% visible, one at a time (lib/feedAutoplay).
 * - Controls float over the video and hide while playing; tap or hover shows them. Sound button stays.
 */
export function ReelPlayer({ src, label, poster }: { src: string; label: string; poster?: string | null }) {
  const wrapper = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hideTimer = useRef<number | null>(null);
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
  const [controls, setControls] = useState(true);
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

  // Controls: visible while paused; while playing they fade out after a moment.
  const showControls = useCallback(() => {
    setControls(true);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) setControls(false);
    }, HIDE_AFTER_MS);
  }, []);

  useEffect(() => {
    if (playing) showControls();
    else setControls(true);
  }, [playing, showControls]);

  useEffect(() => () => {
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
  }, []);

  function togglePlay() {
    const video = videoRef.current;
    const element = wrapper.current;
    if (!near) {
      setNear(true);
      return;
    }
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
    showControls();
  }

  function toggleMute() {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setAutoMuted(false);
    setSoundPref(video.muted ? 'off' : 'on');
    if (!video.muted && video.paused && !userPaused) void video.play().catch(() => undefined);
    showControls();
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

  const shape = ratio ? Math.min(MAX_RATIO, Math.max(MIN_RATIO, ratio)) : 4 / 5;
  const fade = controls ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0';
  const tapClass = 'tap-target rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white';

  return (
    <div
      ref={wrapper}
      data-feed-video
      data-shape={shape.toFixed(4)}
      className="relative max-h-[calc(100dvh-8.5rem-env(safe-area-inset-bottom,0px))] w-full overflow-hidden bg-black sm:mx-auto sm:max-h-[80vh] sm:max-w-[min(100%,calc(80vh*var(--shape)))] sm:rounded-md"
      style={{ aspectRatio: String(shape), '--shape': String(shape) } as CSSProperties}
      onMouseMove={showControls}
      onFocusCapture={showControls}
    >
      {failed ? (
        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-sm px-md text-center text-white">
          <Icon name="error" className="text-[26px] text-white/70" />
          <p className="font-body text-body-sm">This video can’t play right now.</p>
          <button type="button" onClick={retry} className="min-h-[40px] rounded-full bg-white px-4 font-label text-label-md text-black">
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
          controls={false}
          disablePictureInPicture
          aria-label={label}
          onPlay={() => setPlaying(true)}
          onPlaying={() => setBuffering(false)}
          onPause={() => setPlaying(false)}
          onWaiting={() => setBuffering(true)}
          onCanPlay={() => setBuffering(false)}
          onVolumeChange={(event) => setMuted(event.currentTarget.muted)}
          onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
          onDurationChange={(event) => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
          onLoadedMetadata={(event) => {
            const { videoWidth, videoHeight, duration: length } = event.currentTarget;
            if (videoWidth && videoHeight) setRatio(videoWidth / videoHeight);
            setDuration(Number.isFinite(length) ? length : 0);
          }}
          onError={() => setFailed(true)}
          className="absolute inset-0 block h-full w-full object-cover sm:object-contain"
        />
      ) : poster ? (
        <img
          src={poster}
          alt=""
          loading="lazy"
          onLoad={(event) => {
            const { naturalWidth, naturalHeight } = event.currentTarget;
            if (!ratio && naturalWidth && naturalHeight) setRatio(naturalWidth / naturalHeight);
          }}
          className="absolute inset-0 block h-full w-full object-cover sm:object-contain"
        />
      ) : null}

      {!failed && (
        <>
          {/* Tap anywhere on the video to show or hide the controls. */}
          <div aria-hidden="true" className="absolute inset-0" onClick={() => (controls && playing ? setControls(false) : showControls())} />

          {buffering && playing && (
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center" role="status">
              <Icon name="progress_activity" className="animate-spin text-[34px] text-white/90" />
              <span className="sr-only">Loading video…</span>
            </span>
          )}

          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? `Pause ${label}` : `Play ${label}`}
            className={`absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-[28px] text-white backdrop-blur-sm transition-opacity duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
              !playing && (userPaused || !autoplay || !near) ? 'opacity-100' : buffering && playing ? 'pointer-events-none opacity-0' : fade
            }`}
          >
            <Icon name={playing ? 'pause' : 'play_arrow'} filled />
          </button>

          {autoMuted && muted && playing && (
            <button type="button" onClick={toggleMute} className="absolute right-sm top-sm inline-flex min-h-[32px] items-center gap-1 rounded-full bg-black/60 px-3 py-1.5 font-label text-label-sm text-white backdrop-blur-sm">
              <Icon name="volume_off" className="text-[14px]" />
              Tap for sound
            </button>
          )}

          {near && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center gap-sm px-sm pb-sm pt-xl">
              <div className={`absolute inset-0 bg-gradient-to-t from-black/60 to-transparent transition-opacity duration-200 ${controls ? 'opacity-100' : 'opacity-0'}`} aria-hidden="true" />
              <span className={`relative shrink-0 font-label text-label-sm tabular-nums text-white transition-opacity duration-200 ${fade}`}>
                {formatDuration(time)} / {formatDuration(duration)}
              </span>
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
                  showControls();
                }}
                style={{ '--progress': mediaProgress(time, duration) } as CSSProperties}
                className={`media-range media-range-light relative min-w-0 flex-1 transition-opacity duration-200 ${fade}`}
              />
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? 'Turn sound on' : 'Mute'}
                aria-pressed={!muted}
                className={`${tapClass} pointer-events-auto relative flex h-8 w-8 shrink-0 items-center justify-center bg-black/45 text-[16px] text-white backdrop-blur-sm`}
              >
                <Icon name={muted ? 'volume_off' : 'volume_up'} />
              </button>
              <button
                type="button"
                onClick={fullscreen}
                aria-label="Full screen"
                className={`${tapClass} relative flex h-8 w-8 shrink-0 items-center justify-center bg-black/45 text-[16px] text-white backdrop-blur-sm transition-opacity duration-200 ${fade}`}
              >
                <Icon name="fullscreen" />
              </button>
            </div>
          )}

          {/* Thin progress line while the controls are hidden. */}
          {near && !controls && duration > 0 && (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-white/25" aria-hidden="true">
              <div className="h-full bg-white/90" style={{ width: mediaProgress(time, duration) }} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
