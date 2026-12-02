// One coordinator for every video in the feed:
// - plays the most visible video that is at least 60% on screen, pauses the rest (one at a time);
// - keeps the current video playing while it stays ≥ 60% visible (no restarts on small scrolls);
// - respects a person's pause until that video leaves the screen;
// - pauses when the tab is hidden and resumes when it comes back;
// - tries sound first (if the sound preference is on) and falls back to muted when the browser says no.
import { saveDataOn, soundPref } from './sound';

const VISIBLE = 0.6;
const MEDIA_EVENT = 'realfeed:media-play'; // also sent by songs (useExclusivePlayback)

interface Entry {
  key: Element;
  video: HTMLVideoElement;
  ratio: number;
  userPaused: boolean;
  userPlayed: boolean;
  alive: boolean;
  onAutoMuted: (muted: boolean) => void;
}

const entries = new Map<Element, Entry>();
let current: Entry | null = null;
let other: HTMLMediaElement | null = null; // a song or a video outside the feed that the person started
let scheduled = 0;
let observer: IntersectionObserver | null = null;

function getObserver() {
  if (!observer && typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver(
      (records) => {
        for (const record of records) {
          const entry = entries.get(record.target);
          if (!entry) continue;
          entry.ratio = record.isIntersecting ? record.intersectionRatio : 0;
          if (entry.ratio < 0.2) {
            // Scrolled away: forget the person's pause/play, so the next visit behaves normally.
            entry.userPaused = false;
            entry.userPlayed = false;
          }
        }
        schedule();
      },
      {
        threshold: [0, 0.2, 0.4, 0.6, 0.75, 0.9, 1],
        // Don't count the parts hidden under the sticky header (64px) and, on phones, the bottom bar (56px).
        rootMargin: `-64px 0px -${window.matchMedia('(max-width: 1023px)').matches ? 56 : 0}px 0px`,
      },
    );
    document.addEventListener('visibilitychange', schedule);
    window.addEventListener(MEDIA_EVENT, (event) => {
      const element = (event as CustomEvent<HTMLMediaElement>).detail;
      if ([...entries.values()].some((entry) => entry.video === element)) return;
      other = element;
      schedule();
    });
  }
  return observer;
}

function schedule() {
  if (scheduled) return;
  scheduled = requestAnimationFrame(() => {
    scheduled = 0;
    pick();
  });
}

function stop(entry: Entry | null) {
  if (entry && !entry.video.paused) entry.video.pause();
}

function eligible(entry: Entry) {
  return entry.alive && (entry.ratio >= VISIBLE || (entry.userPlayed && entry.ratio >= 0.2));
}

function pick() {
  if (document.hidden || saveDataOn() || (other && !other.paused)) {
    stop(current);
    return;
  }
  // Keep the current video while it's still on screen (no restarts on small scrolls).
  if (current && eligible(current)) {
    if (!current.userPaused && current.video.paused) start(current);
    return;
  }
  let best: Entry | null = null;
  for (const entry of entries.values()) {
    if (entry.ratio >= VISIBLE && !entry.userPaused && (!best || entry.ratio > best.ratio)) best = entry;
  }
  if (best !== current) stop(current);
  current = best;
  if (best) start(best);
}

function start(entry: Entry) {
  const { video } = entry;
  video.preload = 'auto';
  video.muted = soundPref() !== 'on';
  video.play().then(
    () => entry.onAutoMuted(false),
    (error: DOMException) => {
      if (error?.name !== 'NotAllowedError' || video.muted) return;
      // Sound was blocked by the browser: play muted instead (sound is never forced).
      video.muted = true;
      entry.onAutoMuted(true);
      void video.play().catch(() => undefined);
    },
  );
}

/** Register a feed video. `key` is the wrapper element whose visibility is measured. */
export function registerFeedVideo(key: Element, video: HTMLVideoElement, onAutoMuted: (muted: boolean) => void) {
  const entry: Entry = { key, video, ratio: 0, userPaused: false, userPlayed: false, alive: true, onAutoMuted };
  entries.set(key, entry);
  getObserver()?.observe(key);
  return () => {
    entry.alive = false;
    getObserver()?.unobserve(key);
    entries.delete(key);
    if (current === entry) {
      stop(entry);
      current = null;
    }
  };
}

/** The person pressed pause (true) or play (false). Call video.play() yourself inside the tap for sound. */
export function setUserPaused(key: Element, paused: boolean) {
  const entry = entries.get(key);
  if (!entry) return;
  entry.userPaused = paused;
  entry.userPlayed = !paused;
  if (!paused) {
    if (current && current !== entry) stop(current);
    current = entry;
    other = null;
  }
  schedule();
}

/** Re-check after something changed outside the observer (e.g. Data Saver). */
export const recheckFeedVideos = schedule;
