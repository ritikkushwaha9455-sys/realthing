import { useEffect, type RefObject } from 'react';

const EVENT = 'realfeed:media-play';

/** Only one reel or song plays at a time: starting one pauses the others. */
export function useExclusivePlayback(ref: RefObject<HTMLMediaElement>) {
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const announce = () => window.dispatchEvent(new CustomEvent(EVENT, { detail: element }));
    const onOtherPlay = (event: Event) => {
      if ((event as CustomEvent<HTMLMediaElement>).detail !== element && !element.paused) element.pause();
    };
    element.addEventListener('play', announce);
    window.addEventListener(EVENT, onOtherPlay);
    return () => {
      element.removeEventListener('play', announce);
      window.removeEventListener(EVENT, onOtherPlay);
    };
  }, [ref]);
}

/** Shared play/time state for <audio> and <video>. */
export function mediaProgress(current: number, duration: number) {
  return duration > 0 ? `${Math.min(100, (current / duration) * 100)}%` : '0%';
}
