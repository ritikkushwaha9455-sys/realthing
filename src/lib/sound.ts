// Sound preference for autoplaying videos (feed and Reels), kept for this browser session.
// "on" (the default) means: try to play with sound; if the browser blocks that, play muted instead.
const KEY = 'realfeed.sound';
const EVENT = 'realfeed:sound';

export type SoundPref = 'on' | 'off';

export function soundPref(): SoundPref {
  try {
    return sessionStorage.getItem(KEY) === 'off' ? 'off' : 'on';
  } catch {
    return 'on';
  }
}

/** Only call this for a choice the person made (tapping mute / unmute). */
export function setSoundPref(pref: SoundPref) {
  try {
    sessionStorage.setItem(KEY, pref);
  } catch {
    /* private mode: remembered until reload */
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: pref }));
}

export function onSoundPrefChange(listener: (pref: SoundPref) => void) {
  const handler = (event: Event) => listener((event as CustomEvent<SoundPref>).detail);
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}

/** Data Saver on: don't start videos by themselves. */
export function saveDataOn() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(connection?.saveData);
}
