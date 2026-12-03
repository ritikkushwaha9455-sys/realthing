// Call sounds made in the browser (no audio files): the ring you hear while calling,
// the ringtone for an incoming call, and a short tone when a call ends.
let context: AudioContext | null = null;
let stopCurrent: (() => void) | null = null;

function audio(): AudioContext | null {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    context ??= new Ctx();
    if (context.state === 'suspended') void context.resume().catch(() => undefined);
    return context;
  } catch {
    return null;
  }
}

function beep(ctx: AudioContext, frequencies: number[], start: number, length: number, volume: number) {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.02);
  gain.gain.setValueAtTime(volume, start + length - 0.04);
  gain.gain.linearRampToValueAtTime(0, start + length);
  gain.connect(ctx.destination);
  for (const frequency of frequencies) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    osc.connect(gain);
    osc.start(start);
    osc.stop(start + length);
  }
}

function loop(pattern: (ctx: AudioContext, at: number) => void, every: number, vibrate?: number[]) {
  stopTone();
  const ctx = audio();
  let timer = 0;
  const play = () => {
    if (ctx) pattern(ctx, ctx.currentTime + 0.05);
    if (vibrate && 'vibrate' in navigator) navigator.vibrate(vibrate);
  };
  play();
  timer = window.setInterval(play, every);
  stopCurrent = () => {
    window.clearInterval(timer);
    if (vibrate && 'vibrate' in navigator) navigator.vibrate(0);
  };
}

/** Caller side: "tring… tring…" while it rings. */
export const playRingback = () => loop((ctx, at) => {
  beep(ctx, [440, 480], at, 1.2, 0.06);
}, 3500);

/** Callee side: a friendly two-note ringtone, with vibration on phones. */
export const playRingtone = () => loop((ctx, at) => {
  for (let i = 0; i < 3; i += 1) {
    beep(ctx, [880], at + i * 0.36, 0.16, 0.14);
    beep(ctx, [1175], at + i * 0.36 + 0.17, 0.16, 0.14);
  }
}, 2600, [400, 200, 400, 1600]);

export function playHangupTone() {
  stopTone();
  const ctx = audio();
  if (ctx) {
    beep(ctx, [480], ctx.currentTime + 0.02, 0.18, 0.08);
    beep(ctx, [360], ctx.currentTime + 0.24, 0.26, 0.08);
  }
}

export function stopTone() {
  stopCurrent?.();
  stopCurrent = null;
}

/** Unlock sound on the first tap anywhere (browsers block sound until the person interacts). */
export function primeAudio() {
  const unlock = () => {
    audio();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
}
