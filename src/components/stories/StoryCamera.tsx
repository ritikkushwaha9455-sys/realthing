import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Icon } from '../ui/Icon';

type CameraState = 'starting' | 'live' | 'denied' | 'nocamera' | 'busy' | 'unsupported' | 'insecure' | 'ended' | 'error';
type Facing = 'user' | 'environment';
type Mode = 'photo' | 'video';

interface Captured {
  file: File;
  url: string;
  kind: 'photo' | 'video';
  seconds?: number;
  from: 'camera' | 'gallery';
}

interface StoryCameraProps {
  maxSeconds: number;
  /** Largest video the app accepts (bytes). */
  maxVideoBytes: number;
  onClose: () => void;
  /** Photo/video the person chose to continue with (camera or gallery). */
  onContinue: (media: { file: File; kind: 'photo' | 'video'; seconds?: number; from: 'camera' | 'gallery' }) => void;
  onText: () => void;
  error?: string | null;
}

type TorchTrack = MediaStreamTrack & { getCapabilities?: () => MediaTrackCapabilities & { torch?: boolean; facingMode?: string[] } };
type PhotoCapture = { takePhoto: () => Promise<Blob> };
declare global {
  interface Window {
    ImageCapture?: new (track: MediaStreamTrack) => PhotoCapture;
  }
}

const HOLD_MS = 280;
const RING = 2 * Math.PI * 34;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const VIDEO_TYPES = ['video/mp4', 'video/webm'];
// Landscape numbers on purpose: camera sensors report landscape modes; phones rotate the stream themselves.
const QUALITY = { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 30 } };

function pickRecorderType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const options = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return options.find((type) => MediaRecorder.isTypeSupported?.(type));
}

// Small preview of the last photo, kept while the app is open (the web can't read the phone's gallery).
let sessionThumb: string | null = null;

async function makeThumb(file: Blob): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const size = 96;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const scale = Math.max(size / bitmap.width, size / bitmap.height);
    const w = bitmap.width * scale;
    const h = bitmap.height * scale;
    canvas.getContext('2d')?.drawImage(bitmap, (size - w) / 2, (size - h) / 2, w, h);
    bitmap.close?.();
    return canvas.toDataURL('image/jpeg', 0.7);
  } catch {
    return null;
  }
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

function facingOf(track: MediaStreamTrack | undefined, label = ''): Facing | null {
  if (!track) return null;
  const settings = track.getSettings?.() ?? {};
  if (settings.facingMode === 'user' || settings.facingMode === 'environment') return settings.facingMode;
  const capability = (track as TorchTrack).getCapabilities?.()?.facingMode?.[0];
  if (capability === 'user' || capability === 'environment') return capability;
  const name = (label || track.label).toLowerCase();
  if (/front|user|face|selfie/.test(name)) return 'user';
  if (/back|rear|environment|world/.test(name)) return 'environment';
  return null;
}

/**
 * Full-screen story camera (real device camera only).
 * Front/back switching asks for the exact camera (facingMode "exact"), falls back to the other
 * camera's deviceId when a browser ignores facingMode, and never reports a switch that didn't happen.
 */
export function StoryCamera({ maxSeconds, maxVideoBytes, onClose, onContinue, onText, error }: StoryCameraProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const audio = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const holdTimer = useRef<number | null>(null);
  const pressing = useRef(false);
  const heldToRecord = useRef(false);
  const request = useRef(0);
  const galleryInput = useRef<HTMLInputElement>(null);

  const [state, setState] = useState<CameraState>('starting');
  const [facing, setFacing] = useState<Facing>('user');
  const [cameraCount, setCameraCount] = useState(0);
  const [switching, setSwitching] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [mode, setMode] = useState<Mode>('photo');
  const [micOn, setMicOn] = useState(true);
  const [recording, setRecording] = useState(false);
  const [starting, setStarting] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [flash, setFlash] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [resolution, setResolution] = useState('');
  const [captured, setCaptured] = useState<Captured | null>(null);
  const [lastThumb, setLastThumb] = useState<string | null>(sessionThumb);

  const stopStream = useCallback((media: MediaStream | null) => media?.getTracks().forEach((track) => track.stop()), []);

  const release = useCallback(() => {
    request.current += 1; // cancels any camera request still on its way
    stopStream(stream.current);
    stream.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setTorchOn(false);
  }, [stopStream]);

  /** Open a camera. `want` = the side we need; `avoidId` = the camera we must not get back (when switching). */
  const open = useCallback(
    async (want: Facing, avoidId?: string): Promise<boolean> => {
      const id = ++request.current;
      stopStream(stream.current); // old tracks first, so the device is free
      stream.current = null;
      if (!window.isSecureContext) return setState('insecure'), false;
      if (!navigator.mediaDevices?.getUserMedia) return setState('unsupported'), false;
      setState((current) => (current === 'live' ? current : 'starting'));

      const attempt = async (video: MediaTrackConstraints) => navigator.mediaDevices.getUserMedia({ video: { ...QUALITY, ...video }, audio: false });
      const otherDevice = async (): Promise<string | null> => {
        const devices = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter(
          (device) => device.kind === 'videoinput' && device.deviceId && device.deviceId !== avoidId,
        );
        const side = want === 'user' ? /front|user|face|selfie/i : /back|rear|environment|world/i;
        return (devices.find((device) => side.test(device.label)) ?? devices[0])?.deviceId ?? null;
      };

      let media: MediaStream | null = null;
      try {
        try {
          media = await attempt({ facingMode: { exact: want } });
        } catch (problem) {
          const name = (problem as DOMException)?.name;
          if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'NotReadableError') throw problem;
          media = await attempt({ facingMode: { ideal: want } }); // browsers without that camera (or without facingMode)
        }
        // The browser ignored facingMode and gave back the same camera: ask for the other device by id.
        const got = media.getVideoTracks()[0];
        const gotId = got?.getSettings?.().deviceId;
        if (avoidId && gotId === avoidId) {
          const other = await otherDevice();
          if (other) {
            stopStream(media);
            media = await attempt({ deviceId: { exact: other } });
          }
        }
      } catch (problem) {
        if (id !== request.current) return false;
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
        return false;
      }

      // A newer request (fast double tap, or the screen closed) wins: drop this stream.
      if (id !== request.current) {
        stopStream(media);
        return false;
      }
      stream.current = media;
      const track = media.getVideoTracks()[0] as TorchTrack | undefined;
      const settings = track?.getSettings?.() ?? {};
      setFacing(facingOf(track) ?? want);
      setResolution(settings.width && settings.height ? `${settings.width}×${settings.height}` : '');
      setTorchSupported(Boolean((track?.getCapabilities?.() as { torch?: boolean } | undefined)?.torch));
      setTorchOn(false);
      // Camera taken away (permission revoked, another app, unplugged).
      track?.addEventListener('ended', () => {
        if (stream.current === media) setState('ended');
      });
      const element = videoRef.current;
      if (element) {
        element.srcObject = media;
        await element.play().catch(() => undefined);
      }
      setState('live');
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      if (id === request.current) setCameraCount(devices.filter((device) => device.kind === 'videoinput').length);
      return true;
    },
    [stopStream],
  );

  useEffect(() => {
    void open('user');
    return () => {
      if (recorder.current && recorder.current.state !== 'inactive') {
        recorder.current.onstop = null;
        recorder.current.stop();
      }
      release();
      stopStream(audio.current);
      audio.current = null;
      if (holdTimer.current) window.clearTimeout(holdTimer.current);
    };
  }, [open, release, stopStream]);

  async function switchCamera() {
    if (switching || recording || cameraCount < 2) return;
    const current = stream.current?.getVideoTracks()[0];
    const currentId = current?.getSettings?.().deviceId;
    const wanted: Facing = facing === 'user' ? 'environment' : 'user';
    setSwitching(true);
    setNotice(null);
    const ok = await open(wanted, currentId);
    const now = stream.current?.getVideoTracks()[0]?.getSettings?.().deviceId;
    if (ok && currentId && now === currentId) setNotice('This browser only gives access to one camera.');
    if (!ok) {
      setNotice('Couldn’t switch camera. Going back to the one you had.');
      await open(facing);
    }
    setSwitching(false);
  }

  async function toggleTorch() {
    const track = stream.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torchOn } as MediaTrackConstraintSet] });
      setTorchOn(!torchOn);
    } catch {
      setTorchSupported(false);
    }
  }

  // ---- photo: full sensor photo where the browser supports it, otherwise a full-size video frame ----
  async function takePhoto() {
    const element = videoRef.current;
    const track = stream.current?.getVideoTracks()[0];
    if (!element || !track || state !== 'live' || !element.videoWidth) return;
    setFlash(true);
    window.setTimeout(() => setFlash(false), 140);
    let blob: Blob | null = null;
    if (window.ImageCapture && !torchOn) {
      try {
        blob = await new window.ImageCapture(track).takePhoto();
      } catch {
        blob = null;
      }
    }
    if (!blob) {
      const canvas = document.createElement('canvas');
      canvas.width = element.videoWidth;
      canvas.height = element.videoHeight;
      const context = canvas.getContext('2d');
      if (!context) return;
      context.drawImage(element, 0, 0, canvas.width, canvas.height); // not mirrored: saved as the camera sees it
      blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95));
    }
    if (!blob) return;
    const type = PHOTO_TYPES.includes(blob.type) ? blob.type : 'image/jpeg';
    review({ file: new File([blob], `story-${Date.now()}.${type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg'}`, { type }), kind: 'photo', from: 'camera' });
  }

  // ---- video ----
  const stopRecording = useCallback(() => {
    const active = recorder.current;
    if (active && active.state !== 'inactive') active.stop();
  }, []);

  async function startRecording() {
    if (recording || starting || state !== 'live' || !stream.current) return;
    if (typeof MediaRecorder === 'undefined') {
      setNotice('This browser can’t record video here. Pick a video from your gallery instead.');
      return;
    }
    const type = pickRecorderType();
    const viaHold = heldToRecord.current;
    setStarting(true);
    setNotice(null);
    let audioTracks: MediaStreamTrack[] = [];
    if (micOn) {
      try {
        // The microphone is only asked for when you record.
        if (!audio.current || audio.current.getAudioTracks().every((track) => track.readyState === 'ended')) {
          audio.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        }
        audioTracks = audio.current.getAudioTracks();
      } catch {
        setMicOn(false);
        setNotice('Microphone is blocked, so this video has no sound. Allow it in your browser settings to record sound.');
      }
    }
    if (viaHold && !pressing.current) {
      heldToRecord.current = false;
      setStarting(false);
      setNotice('Ready — hold the button again to record.');
      return;
    }
    if (!stream.current) {
      setStarting(false);
      return;
    }
    const media = new MediaStream([...stream.current.getVideoTracks(), ...audioTracks]);
    let next: MediaRecorder;
    try {
      next = new MediaRecorder(media, type ? { mimeType: type, videoBitsPerSecond: 5_000_000, audioBitsPerSecond: 128_000 } : undefined);
    } catch {
      setStarting(false);
      setNotice('Recording isn’t supported here. Pick a video from your gallery instead.');
      return;
    }
    chunks.current = [];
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
      if (blob.size > maxVideoBytes) {
        setNotice('That video is too big to share. Record a shorter one.');
        return;
      }
      review({ file: new File([blob], `story-${Date.now()}.${baseType === 'video/mp4' ? 'mp4' : 'webm'}`, { type: baseType }), kind: 'video', seconds, from: 'camera' });
    };
    recorder.current = next;
    next.start(250);
    startedAt.current = performance.now();
    setStarting(false);
    setRecording(true);
  }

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

  // ---- review: show what was captured / picked, camera off meanwhile ----
  function review(next: Omit<Captured, 'url'>) {
    const url = URL.createObjectURL(next.file);
    setCaptured({ ...next, url });
    if (next.kind === 'photo') {
      void makeThumb(next.file).then((thumb) => {
        if (!thumb) return;
        sessionThumb = thumb;
        setLastThumb(thumb);
      });
    }
    release(); // camera light goes off while you look at the result
  }

  function retake() {
    if (captured) URL.revokeObjectURL(captured.url);
    setCaptured(null);
    setNotice(null);
    setState('starting');
    void open(facing);
  }

  function continueToEditor() {
    if (!captured) return;
    const { file, kind, seconds, from } = captured;
    URL.revokeObjectURL(captured.url);
    setCaptured(null);
    onContinue({ file, kind, seconds, from });
  }

  function pickFromGallery(file: File) {
    if (PHOTO_TYPES.includes(file.type)) return review({ file, kind: 'photo', from: 'gallery' });
    if (VIDEO_TYPES.includes(file.type)) {
      if (file.size > maxVideoBytes) return setNotice(`Videos can be up to ${Math.round(maxVideoBytes / 1024 / 1024)} MB.`);
      return review({ file, kind: 'video', from: 'gallery' });
    }
    setNotice('Choose a JPG, PNG or WebP photo, or an MP4 or WebM video.');
  }

  // ---- shutter: tap = photo (or start/stop in Video mode), hold = record ----
  function onShutterDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || state !== 'live' || switching) return;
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

  function onShutterClick() {
    if (state !== 'live' || starting || switching) return;
    if (recording) {
      if (mode === 'video') stopRecording();
      return;
    }
    if (mode === 'video') {
      heldToRecord.current = false;
      void startRecording();
    } else if (!heldToRecord.current && holdTimer.current === null) {
      void takePhoto();
    }
  }

  const help: Partial<Record<CameraState, { title: string; text: string; retry?: boolean }>> = {
    denied: {
      title: 'Camera is blocked',
      text: 'Allow camera access for realfeed.sbs in your browser’s site settings (tap the lock or “aA” next to the address), then tap Try again. You can still use your gallery.',
      retry: true,
    },
    nocamera: { title: 'No camera found', text: 'Pick a photo or video from your gallery, or write a text story.' },
    busy: { title: 'Camera is in use', text: 'Close other apps or tabs that use the camera, then try again.', retry: true },
    ended: { title: 'Camera stopped', text: 'The camera was turned off or its permission was removed.', retry: true },
    unsupported: { title: 'Camera not supported', text: 'This browser can’t open the camera. Pick from your gallery instead.' },
    insecure: { title: 'Camera needs a secure page', text: 'Open the site with https:// to use the camera.' },
    error: { title: 'Camera didn’t start', text: 'Try again, or pick from your gallery.', retry: true },
  };
  const problem = help[state];
  const progress = Math.min(1, elapsed / maxSeconds);
  const canSwitch = cameraCount > 1;
  const overlayButton = 'flex h-11 w-11 items-center justify-center rounded-full bg-black/35 text-[22px] text-white backdrop-blur-sm transition hover:bg-black/55 disabled:opacity-40';
  const safeTop = { paddingTop: 'max(0.75rem, env(safe-area-inset-top, 0px))' };
  const safeBottom = { paddingBottom: 'max(1rem, env(safe-area-inset-bottom, 0px))' };

  // ---- review screen ----
  if (captured) {
    return (
      <div className="fixed inset-0 z-[72] bg-black text-white" role="region" aria-label="Review">
        {captured.kind === 'photo' ? (
          <img src={captured.url} alt="Your photo" className="absolute inset-0 h-full w-full object-contain" />
        ) : (
          <video src={captured.url} autoPlay loop playsInline controls={false} aria-label="Your video" className="absolute inset-0 h-full w-full object-contain" />
        )}
        <div className="absolute inset-x-0 top-0 flex items-center justify-between px-md" style={safeTop}>
          <button type="button" onClick={onClose} aria-label="Close camera" className={overlayButton}>
            <Icon name="close" />
          </button>
        </div>
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-md bg-gradient-to-t from-black/60 to-transparent px-lg pt-xl" style={safeBottom}>
          <button type="button" onClick={retake} className="rounded-full bg-white/15 px-5 py-3 font-label text-label-lg text-white backdrop-blur-sm hover:bg-white/25">
            {captured.from === 'camera' ? 'Retake' : 'Choose another'}
          </button>
          <button type="button" onClick={continueToEditor} className="inline-flex items-center gap-1.5 rounded-full bg-white px-5 py-3 font-label text-label-lg text-black hover:bg-white/90">
            Continue
            <Icon name="arrow_forward" className="text-[18px]" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[72] touch-none overflow-hidden bg-black text-white" role="region" aria-label="Story camera">
      {/* Live preview, edge to edge. Only the front camera preview is mirrored (like a mirror); photos and videos are saved unmirrored. */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        aria-label="Camera preview"
        data-facing={facing}
        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${state === 'live' && !switching ? 'opacity-100' : 'opacity-0'}`}
        style={{ transform: facing === 'user' ? 'scaleX(-1)' : undefined }}
      />
      {flash && <span aria-hidden="true" className="absolute inset-0 z-10 bg-white/80" />}
      {(state === 'starting' || switching) && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-sm text-white/80" role="status">
          <Icon name="progress_activity" className="animate-spin text-[30px]" />
          <span className="font-body text-body-sm">{switching ? 'Switching camera…' : 'Opening camera…'}</span>
        </div>
      )}
      {problem && (
        <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-sm px-xl text-center">
          <Icon name="camera" className="text-[36px] text-white/70" />
          <p className="font-title text-title-md">{problem.title}</p>
          <p className="max-w-sm font-body text-body-sm text-white/75">{problem.text}</p>
          {problem.retry && (
            <button type="button" onClick={() => void open(facing)} className="mt-xs rounded-full bg-white px-5 py-2.5 font-label text-label-lg text-black">
              Try again
            </button>
          )}
        </div>
      )}

      {/* Top overlay */}
      <div className="absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-sm bg-gradient-to-b from-black/35 to-transparent px-md pb-lg" style={safeTop}>
        <button type="button" onClick={onClose} disabled={recording} aria-label="Close camera" className={overlayButton}>
          <Icon name="close" />
        </button>
        {recording ? (
          <span role="status" className="mt-1.5 flex items-center gap-1.5 rounded-full bg-black/50 px-3 py-1.5 font-label text-label-md tabular-nums">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#FF3B30]" />
            {clock(elapsed)} / {clock(maxSeconds)}
          </span>
        ) : (
          <span className="sr-only">Story camera{resolution ? `, ${resolution}` : ''}</span>
        )}
        <div className="flex flex-col items-center gap-sm">
          {torchSupported && (
            <button type="button" onClick={() => void toggleTorch()} aria-pressed={torchOn} aria-label={torchOn ? 'Flash on' : 'Flash off'} className={`${overlayButton} aria-pressed:bg-white aria-pressed:text-black`}>
              <Icon name="zap" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMicOn((value) => !value);
              setNotice(null);
            }}
            disabled={recording}
            aria-pressed={micOn}
            aria-label={micOn ? 'Video sound on' : 'Video sound off'}
            className={overlayButton}
          >
            <Icon name={micOn ? 'mic' : 'mic_off'} />
          </button>
        </div>
      </div>

      {recording && (
        <div className="absolute inset-x-0 top-0 z-30 h-1 bg-white/25" aria-hidden="true">
          <div className="h-full bg-[#FF3B30]" style={{ width: `${progress * 100}%` }} />
        </div>
      )}

      {/* Bottom overlay: gallery · shutter · switch */}
      <div className="absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-sm bg-gradient-to-t from-black/45 to-transparent px-lg pt-xl" style={safeBottom}>
        {(notice || error) && (
          <p role="status" className="max-w-sm rounded-full bg-black/60 px-4 py-2 text-center font-body text-body-sm text-white">
            {error || notice}
          </p>
        )}
        <div className="grid w-full max-w-md grid-cols-3 items-center">
          <button
            type="button"
            onClick={() => galleryInput.current?.click()}
            disabled={recording}
            aria-label="Open gallery"
            className="flex h-12 w-12 items-center justify-center justify-self-start overflow-hidden rounded-xl border-2 border-white bg-black/30 text-[22px] text-white disabled:opacity-40"
          >
            {lastThumb ? <img src={lastThumb} alt="" className="h-full w-full object-cover" /> : <Icon name="photo_library" />}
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
            aria-busy={starting || switching}
            aria-label={recording ? 'Stop recording' : mode === 'video' ? 'Start recording' : 'Take photo (hold to record video)'}
            className="relative flex h-[84px] w-[84px] select-none items-center justify-center justify-self-center rounded-full disabled:opacity-40"
          >
            <svg viewBox="0 0 76 76" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
              <circle cx="38" cy="38" r="34" fill="none" stroke="white" strokeWidth="5" opacity={recording ? 0.35 : 1} />
              {recording && <circle cx="38" cy="38" r="34" fill="none" stroke="#FF3B30" strokeWidth="5" strokeLinecap="round" strokeDasharray={RING} strokeDashoffset={RING * (1 - progress)} />}
            </svg>
            <span className={`block transition-all ${recording ? 'h-8 w-8 rounded-lg bg-[#FF3B30]' : mode === 'video' ? 'h-[60px] w-[60px] rounded-full bg-[#FF3B30]' : 'h-[64px] w-[64px] rounded-full bg-white'}`} />
          </button>
          <button
            type="button"
            onClick={() => void switchCamera()}
            disabled={!canSwitch || recording || switching || state !== 'live'}
            aria-busy={switching}
            aria-label={facing === 'user' ? 'Switch to back camera' : 'Switch to front camera'}
            title={canSwitch ? 'Switch camera' : 'Only one camera found'}
            className={`${overlayButton} h-12 w-12 justify-self-end text-[24px]`}
          >
            <Icon name={switching ? 'progress_activity' : 'switch_camera'} className={switching ? 'animate-spin' : ''} />
          </button>
        </div>
        <div role="group" aria-label="Camera mode" className="flex items-center gap-1 rounded-full bg-black/35 p-1 font-label text-label-md backdrop-blur-sm">
          <button type="button" onClick={onText} disabled={recording} className="min-h-[36px] rounded-full px-3.5 text-white/80 hover:text-white">
            Text
          </button>
          {(['photo', 'video'] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              disabled={recording}
              onClick={() => setMode(value)}
              className="min-h-[36px] rounded-full px-3.5 text-white/80 aria-pressed:bg-white aria-pressed:text-black"
            >
              {value === 'photo' ? 'Photo' : 'Video'}
            </button>
          ))}
        </div>
        <p className="text-center font-body text-[12px] text-white/70">
          {mode === 'photo' ? 'Tap for photo · hold for video' : `Tap to start and stop · up to ${maxSeconds}s`}
        </p>
      </div>
      <input
        ref={galleryInput}
        type="file"
        accept={[...PHOTO_TYPES, ...VIDEO_TYPES].join(',')}
        className="hidden"
        aria-label="Choose a photo or video"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) pickFromGallery(file);
        }}
      />
    </div>
  );
}
