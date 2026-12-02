import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { formatDuration } from '../../lib/format';

/**
 * Reel progress: the full width of the reel with equal side margins, just above its bottom edge.
 * The bar is painted straight from video.currentTime every frame while playing (no React re-renders),
 * stops when the video pauses, resets when the reel changes, and can be tapped or dragged to seek.
 */
export function ReelProgress({ videoRef, active, mediaKey }: { videoRef: RefObject<HTMLVideoElement>; active: boolean; mediaKey: string }) {
  const fill = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const [duration, setDuration] = useState(0);
  const [now, setNow] = useState(0);
  const [seeking, setSeeking] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) {
      setDuration(0);
      return;
    }
    let frame = 0;
    const paint = () => {
      const length = video.duration;
      const value = Number.isFinite(length) && length > 0 ? Math.min(1, video.currentTime / length) : 0;
      if (fill.current) fill.current.style.transform = `scaleX(${value})`;
    };
    const loop = () => {
      paint();
      frame = requestAnimationFrame(loop);
    };
    const onPlay = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(loop);
    };
    const onStop = () => {
      cancelAnimationFrame(frame);
      paint();
    };
    const onMeta = () => setDuration(Number.isFinite(video.duration) ? video.duration : 0);
    const onTime = () => setNow(video.currentTime);
    video.addEventListener('playing', onPlay);
    video.addEventListener('pause', onStop);
    video.addEventListener('ended', onStop);
    video.addEventListener('seeked', onStop);
    video.addEventListener('emptied', onStop);
    video.addEventListener('loadedmetadata', onMeta);
    video.addEventListener('durationchange', onMeta);
    video.addEventListener('timeupdate', onTime);
    onMeta();
    paint();
    if (!video.paused) onPlay();
    return () => {
      cancelAnimationFrame(frame);
      video.removeEventListener('playing', onPlay);
      video.removeEventListener('pause', onStop);
      video.removeEventListener('ended', onStop);
      video.removeEventListener('seeked', onStop);
      video.removeEventListener('emptied', onStop);
      video.removeEventListener('loadedmetadata', onMeta);
      video.removeEventListener('durationchange', onMeta);
      video.removeEventListener('timeupdate', onTime);
    };
  }, [videoRef, active, mediaKey]);

  function seekAt(clientX: number) {
    const video = videoRef.current;
    const box = area.current?.getBoundingClientRect();
    if (!video || !box || !duration) return;
    const fraction = Math.min(1, Math.max(0, (clientX - box.left) / box.width));
    video.currentTime = fraction * duration;
    setNow(video.currentTime);
    if (fill.current) fill.current.style.transform = `scaleX(${fraction})`;
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    event.stopPropagation();
    if (!duration) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setSeeking(true);
    seekAt(event.clientX);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const video = videoRef.current;
    if (!video || !duration) return;
    const step = event.key === 'ArrowRight' ? 5 : event.key === 'ArrowLeft' ? -5 : 0;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    video.currentTime = Math.min(duration, Math.max(0, video.currentTime + step));
  }

  const loading = !duration;
  return (
    <div
      ref={area}
      role="slider"
      tabIndex={0}
      aria-label="Reel progress"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(now)}
      aria-valuetext={loading ? 'Loading' : `${formatDuration(now)} of ${formatDuration(duration)}`}
      aria-busy={loading}
      data-reel-progress
      onPointerDown={onPointerDown}
      onPointerMove={(event) => seeking && seekAt(event.clientX)}
      onPointerUp={() => setSeeking(false)}
      onPointerCancel={() => setSeeking(false)}
      onKeyDown={onKeyDown}
      onClick={(event) => event.stopPropagation()}
      className="group absolute inset-x-3 bottom-1 z-20 flex h-6 cursor-pointer touch-none items-end pb-2 focus-visible:outline-none"
    >
      {seeking && !loading && (
        <span className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-2 py-0.5 font-label text-label-sm tabular-nums text-white">
          {formatDuration(now)} / {formatDuration(duration)}
        </span>
      )}
      <div
        className={`relative w-full overflow-hidden rounded-full bg-white/30 transition-[height] duration-150 group-focus-visible:ring-2 group-focus-visible:ring-white ${seeking ? 'h-[5px]' : 'h-[3px]'} ${loading ? 'animate-pulse' : ''}`}
      >
        <div ref={fill} className="absolute inset-0 origin-left rounded-full bg-white will-change-transform" style={{ transform: 'scaleX(0)' }} />
      </div>
    </div>
  );
}
