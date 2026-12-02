import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Icon } from '../ui/Icon';

type CameraState = 'starting' | 'live' | 'denied' | 'nocamera' | 'busy' | 'unsupported' | 'insecure' | 'error';
type Facing = 'user' | 'environment';
type Mode = 'photo' | 'video';

interface StoryCameraProps {
  maxSeconds: number;
  onClose: () => void;
  /** A photo taken with the camera (front-camera photos are already mirrored like the preview). */
  onPhoto: (file: File) => void;
  /** A recorded video; mirror = show it flipped, like the front-camera preview. */
  onVideo: (file: File, seconds: number, mirror: boolean) => void;
  /** A photo or video picked from the gallery. */
  onGallery: (file: File) => void;
  onText: () => void;
  error?: string | null;
}

const HOLD_MS = 280;
const RING = 2 * Math.PI * 34;
const GALLERY_TYPES = 'image/jpeg,image/png,image/webp,video/mp4,video/webm';

function pickRecorderType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const options = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return options.find((type) => MediaRecorder.isTypeSupported?.(type));
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** Full-screen story camera: tap to take a photo, hold to record, gallery bottom-left, switch camera bottom-right. */
export function StoryCamera({ maxSeconds, onClose, onPhoto, onVideo, onGallery, onText, error }: StoryCameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const audio = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const holdTimer = useRef<number | null>(null);
  const pressing = useRef(false);
  const heldToRecord = useRef(false);
  const galleryInput = useRef<HTMLInputElement>(null);

  const [state, setState] = useState<CameraState>('starting');
  const [facing, setFacing] = useState<Facing>('user');
  const [canSwitch, setCanSwitch] = useState(false);
  const [mode, setMode] = useState<Mode>('photo');
  const [micOn, setMicOn] = useState(true);
  const [recording, setRecording] = useState(false);
  const [starting, setStarting] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [flash, setFlash] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const stopTracks = useCallback((media: MediaStream | null) => media?.getTracks().forEach((track) => track.stop()), []);

  // Start (or restart) the camera. Old tracks are stopped first so the device is released.
  const start = useCallback(
    async (wanted: Facing) => {
      stopTracks(stream.current);
      stream.current = null;
      if (!window.isSecureContext) return setState('insecure');
      if (!navigator.mediaDevices?.getUserMedia) return setState('unsupported');
      setState('starting');
      try {
        const media = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: wanted }, width: { ideal: 1080 }, height: { ideal: 1920 } },
          audio: false,
        });
        stream.current = media;
        const settings = media.getVideoTracks()[0]?.getSettings?.() ?? {};
        setFacing((settings.facingMode as Facing | undefined) ?? wanted);
        const element = videoRef.current;
        if (element) {
          element.srcObject = media;
          await element.play().catch(() => undefined);
        }
        setState('live');
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        setCanSwitch(devices.filter((device) => device.kind === 'videoinput').length > 1);
      } catch (problem) {
        const name = (problem as DOMException)?.name;
        setState(
          name === 'NotAllowedError' || name === 'SecurityError'
            ? 'denied'
            : name === 'NotFoundError' || name === 'OverconstrainedError'
              ? 'nocamera'
              : name === 'NotReadableError' || name === 'AbortError'
                ? 'busy'
                : 'error',
        );
      }
    },
    [stopTracks],
  );

  useEffect(() => {
    void start('user');
    return () => {
      if (recorder.current && recorder.current.state !== 'inactive') {
        recorder.current.onstop = null;
        recorder.current.stop();
      }
      stopTracks(stream.current);
      stopTracks(audio.current);
      stream.current = null;
      audio.current = null;
      if (holdTimer.current) window.clearTimeout(holdTimer.current);
    };
  }, [start, stopTracks]);

  // ---- photo ----
  function takePhoto() {
    const element = videoRef.current;
    if (!element || state !== 'live' || !element.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = element.videoWidth;
    canvas.height = element.videoHeight;
    const context = canvas.getContext('2d');
    if (!context) return;
    if (facing === 'user') {
      context.translate(canvas.width, 0);
      context.scale(-1, 1);
    }
    context.drawImage(element, 0, 0, canvas.width, canvas.height);
    setFlash(true);
    window.setTimeout(() => setFlash(false), 160);
    canvas.toBlob(
      (blob) => {
        if (blob) onPhoto(new File([blob], `story-${Date.now()}.jpg`, { type: 'image/jpeg' }));
      },
      'image/jpeg',
      0.92,
    );
  }

  // ---- video ----
  const stopRecording = useCallback(() => {
    const active = recorder.current;
    if (active && active.state !== 'inactive') active.stop();
  }, []);

  async function startRecording() {
    if (recording || starting || state !== 'live' || !stream.current) return;
    const type = pickRecorderType();
    if (typeof MediaRecorder === 'undefined') {
      setNotice('This browser can’t record video here. Pick a video from your gallery instead.');
      return;
    }
    const viaHold = heldToRecord.current;
    setStarting(true);
    setNotice(null);
    let audioTracks: MediaStreamTrack[] = [];
    if (micOn) {
      try {
        // The microphone is only asked for the first time you record.
        if (!audio.current || audio.current.getAudioTracks().every((track) => track.readyState === 'ended')) {
          audio.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        }
        audioTracks = audio.current.getAudioTracks();
      } catch {
        setMicOn(false);
        setNotice('Microphone is blocked, so this video has no sound. Allow it in your browser settings to record sound.');
      }
    }
    // The permission prompt can interrupt a hold: only record if the finger is still down (or in tap mode).
    if (viaHold && !pressing.current) {
      heldToRecord.current = false;
      setStarting(false);
      setNotice('Ready — hold the button again to record.');
      return;
    }
    const media = new MediaStream([...stream.current.getVideoTracks(), ...audioTracks]);
    let next: MediaRecorder;
    try {
      next = new MediaRecorder(media, type ? { mimeType: type, videoBitsPerSecond: 2_500_000 } : undefined);
    } catch {
      setStarting(false);
      setNotice('Recording isn’t supported here. Pick a video from your gallery instead.');
      return;
    }
    chunks.current = [];
    const mirror = facing === 'user';
    next.ondataavailable = (event) => {
      if (event.data.size) chunks.current.push(event.data);
    };
    next.onstop = () => {
      const seconds = Math.min(maxSeconds, (performance.now() - startedAt.current) / 1000);
      setRecording(false);
      setElapsed(0);
      const baseType = (next.mimeType || type || 'video/webm').split(';')[0] === 'video/mp4' ? 'video/mp4' : 'video/webm';
      const blob = new Blob(chunks.current, { type: baseType });
      chunks.current = [];
      if (seconds < 0.6 || !blob.size) {
        setNotice('Too short — hold the button a little longer.');
        return;
      }
      onVideo(new File([blob], `story-${Date.now()}.${baseType === 'video/mp4' ? 'mp4' : 'webm'}`, { type: baseType }), seconds, mirror);
    };
    recorder.current = next;
    next.start(250);
    startedAt.current = performance.now();
    setStarting(false);
    setRecording(true);
  }

  // Recording timer + automatic stop at the limit.
  useEffect(() => {
    if (!recording) return;
    let frame = 0;
    const tick = () => {
      const seconds = (performance.now() - startedAt.current) / 1000;
      setElapsed(seconds);
      if (seconds >= maxSeconds) {
        stopRecording();
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    const onHide = () => document.hidden && stopRecording();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [recording, maxSeconds, stopRecording]);

  // ---- shutter: tap = photo (or start/stop in Video mode), hold = record ----
  function onShutterDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || state !== 'live') return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    pressing.current = true;
    heldToRecord.current = false;
    if (mode === 'video' || recording) return;
    holdTimer.current = window.setTimeout(() => {
      holdTimer.current = null;
      if (!pressing.current) return;
      heldToRecord.current = true;
      void startRecording();
    }, HOLD_MS);
  }

  function onShutterUp() {
    if (!pressing.current) return;
    pressing.current = false;
    if (holdTimer.current) {
      window.clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
    if (heldToRecord.current) {
      heldToRecord.current = false;
      stopRecording();
    }
  }

  // Click covers taps, Enter and Space (keyboard users never need to hold).
  function onShutterClick() {
    if (state !== 'live' || starting) return;
    if (recording) {
      if (mode === 'video') stopRecording();
      return;
    }
    if (mode === 'video') {
      heldToRecord.current = false;
      void startRecording();
    } else if (!heldToRecord.current && holdTimer.current === null) {
      takePhoto();
    }
  }

  function flip() {
    if (recording || !canSwitch) return;
    void start(facing === 'user' ? 'environment' : 'user');
  }

  const help: Partial<Record<CameraState, { title: string; text: string; retry?: boolean }>> = {
    denied: {
      title: 'Camera is blocked',
      text: 'Allow camera access for this site in your browser’s site settings (the lock or “aA” icon next to the address), then try again. You can still pick from your gallery.',
      retry: true,
    },
    nocamera: { title: 'No camera found', text: 'Pick a photo or video from your gallery, or write a text story.' },
    busy: { title: 'Camera is in use', text: 'Close other apps or tabs using the camera, then try again.', retry: true },
    unsupported: { title: 'Camera not supported', text: 'This browser can’t open the camera here. Pick from your gallery instead.' },
    insecure: { title: 'Camera needs a secure page', text: 'Open the site with https:// to use the camera.' },
    error: { title: 'Camera didn’t start', text: 'Try again, or pick from your gallery.', retry: true },
  };
  const problem = help[state];
  const progress = Math.min(1, elapsed / maxSeconds);

  return (
    <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden">
      {/* Top bar */}
      <div className="absolute inset-x-0 top-0 z-20 flex items-center justify-between p-sm">
        <button type="button" onClick={onClose} disabled={recording} aria-label="Close camera" className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-[22px] text-white backdrop-blur">
          <Icon name="close" />
        </button>
        {recording ? (
          <span role="status" className="flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1.5 font-label text-label-md text-white">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#FF3B30]" />
            Recording {clock(elapsed)} / {clock(maxSeconds)}
          </span>
        ) : (
          <span className="font-title text-title-md text-white drop-shadow">Add to story</span>
        )}
        <button
          type="button"
          onClick={() => {
            setMicOn((value) => !value);
            setNotice(null);
          }}
          disabled={recording}
          aria-pressed={micOn}
          aria-label={micOn ? 'Record with sound (on)' : 'Record with sound (off)'}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-[20px] text-white backdrop-blur"
        >
          <Icon name={micOn ? 'mic' : 'mic_off'} />
        </button>
      </div>

      {/* 9:16 preview */}
      <div className="relative h-[min(72dvh,calc((100vw-1rem)*16/9))] max-h-[860px] aspect-[9/16] overflow-hidden rounded-2xl bg-[#111]">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          aria-label="Camera preview"
          className={`absolute inset-0 h-full w-full object-cover ${state === 'live' ? '' : 'invisible'}`}
          style={{ transform: facing === 'user' ? 'scaleX(-1)' : undefined }}
        />
        {flash && <span aria-hidden="true" className="absolute inset-0 bg-white/80" />}
        {state === 'starting' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-sm text-white/80">
            <Icon name="progress_activity" className="animate-spin text-[28px]" />
            <span className="font-body text-body-sm">Opening camera…</span>
          </div>
        )}
        {problem && (
          <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-sm p-lg text-center text-white">
            <Icon name="camera" className="text-[34px] text-white/70" />
            <p className="font-title text-title-md">{problem.title}</p>
            <p className="font-body text-body-sm text-white/75">{problem.text}</p>
            {problem.retry && (
              <button type="button" onClick={() => void start(facing)} className="mt-xs rounded-full bg-white px-4 py-2 font-label text-label-lg text-black">
                Try again
              </button>
            )}
          </div>
        )}
        {recording && (
          <div className="absolute inset-x-0 top-0 h-1 bg-white/25" aria-hidden="true">
            <div className="h-full bg-[#FF3B30]" style={{ width: `${progress * 100}%` }} />
          </div>
        )}
      </div>

      {(notice || error) && (
        <p role="status" className="mt-sm max-w-sm rounded-lg bg-white/10 px-3 py-2 text-center font-body text-body-sm text-white">
          {error || notice}
        </p>
      )}

      {/* Bottom controls: gallery · shutter · switch camera */}
      <div className="mt-sm flex w-full max-w-sm flex-col items-center gap-sm px-lg">
        <div className="grid w-full grid-cols-3 items-center">
          <button
            type="button"
            onClick={() => galleryInput.current?.click()}
            disabled={recording}
            aria-label="Open gallery"
            className="flex h-12 w-12 items-center justify-center justify-self-start overflow-hidden rounded-lg border-2 border-white/80 bg-white/10 text-[22px] text-white disabled:opacity-40"
          >
            <Icon name="photo_library" />
          </button>
          <button
            type="button"
            onPointerDown={onShutterDown}
            onPointerUp={onShutterUp}
            onPointerLeave={onShutterUp}
            onPointerCancel={onShutterUp}
            onClick={onShutterClick}
            onContextMenu={(event) => event.preventDefault()}
            disabled={state !== 'live'}
            aria-busy={starting}
            aria-label={recording ? 'Stop recording' : mode === 'video' ? 'Start recording' : 'Take photo (hold to record video)'}
            className="relative flex h-[84px] w-[84px] touch-none select-none items-center justify-center justify-self-center rounded-full disabled:opacity-40"
          >
            <svg viewBox="0 0 76 76" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
              <circle cx="38" cy="38" r="34" fill="none" stroke="white" strokeWidth="5" opacity={recording ? 0.35 : 1} />
              {recording && <circle cx="38" cy="38" r="34" fill="none" stroke="#FF3B30" strokeWidth="5" strokeLinecap="round" strokeDasharray={RING} strokeDashoffset={RING * (1 - progress)} />}
            </svg>
            <span className={`block transition-all ${recording ? 'h-8 w-8 rounded-lg bg-[#FF3B30]' : mode === 'video' ? 'h-[60px] w-[60px] rounded-full bg-[#FF3B30]' : 'h-[64px] w-[64px] rounded-full bg-white'}`} />
          </button>
          <button
            type="button"
            onClick={flip}
            disabled={!canSwitch || recording || state !== 'live'}
            aria-label={facing === 'user' ? 'Switch to back camera' : 'Switch to front camera'}
            title={canSwitch ? 'Switch camera' : 'Only one camera found'}
            className="flex h-12 w-12 items-center justify-center justify-self-end rounded-full bg-white/10 text-[24px] text-white disabled:opacity-35"
          >
            <Icon name="switch_camera" />
          </button>
        </div>
        <div role="group" aria-label="Camera mode" className="flex items-center gap-1 rounded-full bg-white/10 p-1 font-label text-label-md">
          <button type="button" onClick={onText} disabled={recording} className="rounded-full px-3 py-1 text-white/75 hover:text-white">
            Text
          </button>
          {(['photo', 'video'] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              disabled={recording}
              onClick={() => setMode(value)}
              className="rounded-full px-3 py-1 text-white/75 aria-pressed:bg-white aria-pressed:text-black"
            >
              {value === 'photo' ? 'Photo' : 'Video'}
            </button>
          ))}
        </div>
        <p className="text-center font-body text-[12px] text-white/55">
          {mode === 'photo' ? 'Tap for a photo · hold to record' : `Tap to start and stop · up to ${maxSeconds}s`}
        </p>
      </div>
      <input
        ref={galleryInput}
        type="file"
        accept={GALLERY_TYPES}
        className="hidden"
        aria-label="Choose a photo or video"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) onGallery(file);
        }}
      />
    </div>
  );
}
