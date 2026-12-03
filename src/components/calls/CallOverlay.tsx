import { useCallback, useEffect, useRef, useState } from 'react';
import { useCalls } from '../../context/CallContext';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { UserName } from '../ui/UserName';

type Size = { w: number; h: number };

/**
 * Attaches a camera / microphone stream to whichever <video>/<audio> element is on screen, and
 * reports the picture's real shape (portrait phone, landscape laptop) as it changes.
 */
function useStream(stream: MediaStream | null, onSoundBlocked?: () => void) {
  const [size, setSize] = useState<Size | null>(null);
  const detach = useRef<(() => void) | null>(null);
  const ref = useCallback(
    (el: HTMLMediaElement | null) => {
      detach.current?.();
      detach.current = null;
      if (!el) return;
      if (el.srcObject !== stream) el.srcObject = stream;
      if (stream)
        void el.play().catch((error: { name?: string }) => {
          if (error?.name === 'NotAllowedError' && !el.muted) onSoundBlocked?.();
        });
      if (el instanceof HTMLVideoElement) {
        const read = () => {
          const w = el.videoWidth;
          const h = el.videoHeight;
          if (w && h) setSize((old) => (old && old.w === w && old.h === h ? old : { w, h }));
        };
        el.addEventListener('resize', read);
        el.addEventListener('loadedmetadata', read);
        read();
        detach.current = () => {
          el.removeEventListener('resize', read);
          el.removeEventListener('loadedmetadata', read);
        };
      }
    },
    [stream, onSoundBlocked],
  );
  return [ref, size] as const;
}

function useViewport(on: boolean) {
  const [size, setSize] = useState<Size>(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    if (!on) return;
    const read = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    read();
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, [on]);
  return size;
}

const pad = (n: number) => String(n).padStart(2, '0');
function duration(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return h ? `${h}:${pad(m)}:${pad(total % 60)}` : `${m}:${pad(total % 60)}`;
}

function RoundButton({ label, icon, onClick, tone = 'glass', pressed, size = 'md', autoFocus }: {
  label: string;
  icon: string;
  onClick: () => void;
  tone?: 'glass' | 'on' | 'red' | 'green';
  pressed?: boolean;
  size?: 'md' | 'lg';
  autoFocus?: boolean;
}) {
  const colors = {
    glass: 'bg-white/15 text-white hover:bg-white/25',
    on: 'bg-white text-[#0B0F14] hover:bg-white/90',
    red: 'bg-[#E5484D] text-white hover:bg-[#D93D42]',
    green: 'bg-[#16A34A] text-white hover:bg-[#15803D]',
  }[tone];
  return (
    <div className="flex w-[76px] flex-col items-center gap-1.5">
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        aria-pressed={pressed}
        autoFocus={autoFocus}
        className={`flex items-center justify-center rounded-full transition-[background-color,transform] duration-100 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0F14] ${colors} ${
          size === 'lg' ? 'h-16 w-16 text-[28px]' : 'h-14 w-14 text-[24px]'
        }`}
      >
        <Icon name={icon} />
      </button>
      <span aria-hidden="true" className="text-center font-body text-[12px] leading-4 text-white/80">
        {label.split(' (')[0]}
      </span>
    </div>
  );
}

/** Full-screen call screen: incoming ring, calling, connecting, the call itself, and "call ended". */
export function CallOverlay() {
  const { active, localStream, remoteStream, accept, decline, hangup, dismiss, retry, toggleMute, toggleCamera, switchCamera } = useCalls();
  const [now, setNow] = useState(Date.now());
  const [soundBlocked, setSoundBlocked] = useState(false);
  const onSoundBlocked = useCallback(() => setSoundBlocked(true), []);
  const [local, localSize] = useStream(localStream);
  const [remoteVideo, remoteSize] = useStream(active?.kind === 'video' ? remoteStream : null, onSoundBlocked);
  const [remoteAudio] = useStream(active?.kind === 'voice' ? remoteStream : null, onSoundBlocked);
  const screen = useViewport(Boolean(active));

  useEffect(() => {
    if (!active) setSoundBlocked(false);
  }, [active]);

  const turnOnSound = () => {
    document.querySelectorAll<HTMLMediaElement>('[data-call-phase] video, [data-call-phase] audio').forEach((el) => {
      if (!el.muted) void el.play().catch(() => undefined);
    });
    setSoundBlocked(false);
  };

  useEffect(() => {
    if (active?.phase !== 'connected') return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active?.phase]);

  useEffect(() => {
    if (!active) return;
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [Boolean(active)]); // eslint-disable-line react-hooks/exhaustive-deps

  const ended = active?.phase === 'ended';
  useEffect(() => {
    if (!ended) return;
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && dismiss();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ended, dismiss]);

  if (!active) return null;
  const { phase, kind, peer } = active;
  const video = kind === 'video';
  const name = peer?.displayName ?? 'Someone';
  const handle = peer ? `@${peer.handle}` : '';
  const showRemoteVideo = video && Boolean(remoteStream) && (phase === 'connected' || phase === 'reconnecting') && !active.remoteCameraOff;
  const showLocalFull = video && Boolean(localStream) && !showRemoteVideo && phase !== 'incoming' && phase !== 'ended' && !active.cameraOff;
  const showLocalPip = video && Boolean(localStream) && showRemoteVideo;
  const mirror = active.facing === 'user';
  // Same shape as the screen (phone ↔ phone): fill it. Different shape (laptop's wide picture on a
  // phone, a phone's tall picture on a laptop): show the whole picture with dark bars, nothing cut off.
  const remoteWide = remoteSize ? remoteSize.w >= remoteSize.h : null;
  const screenWide = screen.w >= screen.h;
  const remoteFit = remoteWide === null || remoteWide === screenWide ? 'object-cover' : 'object-contain';
  // Your own small picture takes the shape of your camera (wide on a laptop, tall on a phone).
  const localWide = localSize ? localSize.w > localSize.h * 1.05 : false;
  const pipStyle = localSize ? { aspectRatio: `${localSize.w} / ${localSize.h}` } : undefined;

  const status =
    phase === 'incoming'
      ? `Incoming ${video ? 'video' : 'voice'} call`
      : phase === 'outgoing'
        ? active.callId
          ? 'Ringing…'
          : 'Calling…'
        : phase === 'connecting'
          ? 'Connecting…'
          : phase === 'reconnecting'
            ? 'Reconnecting…'
            : phase === 'connected'
              ? duration(now - (active.connectedAt ?? now))
              : active.endedText ?? 'Call ended';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${video ? 'Video' : 'Voice'} call with ${handle || name}`}
      data-call-phase={phase}
      className="fixed inset-0 z-[90] flex flex-col overflow-hidden bg-[#0B0F14] text-white"
    >
      {/* Remote video (or a soft backdrop) */}
      {video && (
        <video
          ref={remoteVideo}
          autoPlay
          playsInline
          aria-label={`${name}’s video`}
          data-fit={remoteFit === 'object-cover' ? 'fill' : 'fit'}
          className={`absolute inset-0 h-full w-full bg-black ${remoteFit} ${showRemoteVideo ? '' : 'hidden'}`}
        />
      )}
      {!video && <audio ref={remoteAudio} autoPlay aria-hidden="true" />}
      {showLocalFull && (
        <video ref={local} autoPlay playsInline muted aria-label="Your camera" className={`absolute inset-0 h-full w-full object-cover opacity-60 ${mirror ? '-scale-x-100' : ''}`} />
      )}
      {!showRemoteVideo && !showLocalFull && (
        <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(circle_at_50%_30%,#1F2937_0%,#0B0F14_65%)]" />
      )}

      {/* Top: who and status */}
      <div className="relative z-10 flex flex-col items-center gap-3 px-md pt-[calc(env(safe-area-inset-top,0px)+2.5rem)] text-center">
        <p className="inline-flex items-center gap-1 font-body text-[12px] text-white/70">
          <Icon name="lock" className="text-[12px]" /> Encrypted {video ? 'video' : 'voice'} call
        </p>
        {!showRemoteVideo && (
          <span className={`rounded-full p-1 ${phase === 'incoming' || phase === 'outgoing' ? 'animate-[call-pulse_1.6s_ease-out_infinite]' : ''}`}>
            {peer ? <Avatar name={peer.displayName} url={peer.avatarUrl} className="h-28 w-28 ring-4 ring-white/10" textClassName="text-[40px]" /> : <span className="block h-28 w-28 animate-pulse rounded-full bg-white/10" />}
          </span>
        )}
        <div className="flex max-w-full flex-col items-center gap-0.5">
          <h2 className="max-w-full truncate font-title text-[24px] font-semibold leading-tight [text-shadow:0_1px_8px_rgba(0,0,0,0.5)]">{name}</h2>
          {peer && <UserName user={peer} at className="justify-center font-body text-[14px] text-white/75" badgeClassName="h-4 w-4" />}
        </div>
        <p role="status" aria-live="polite" className={`font-body text-[15px] [text-shadow:0_1px_6px_rgba(0,0,0,0.5)] ${phase === 'ended' ? 'text-white' : 'text-white/80'}`}>
          {status}
        </p>
        {(phase === 'connected' || phase === 'reconnecting') && (active.remoteMuted || (video && active.remoteCameraOff)) && (
          <p className="rounded-full bg-black/40 px-3 py-1 font-body text-[13px] text-white/90">
            {active.remoteMuted && 'Muted'}
            {active.remoteMuted && video && active.remoteCameraOff && ' · '}
            {video && active.remoteCameraOff && 'Camera off'}
          </p>
        )}
        {active.notice && <p className="rounded-full bg-black/50 px-3 py-1 font-body text-[13px] text-white">{active.notice}</p>}
        {soundBlocked && (phase === 'connected' || phase === 'reconnecting') && (
          <button type="button" onClick={turnOnSound} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-4 font-label text-[14px] font-semibold text-[#0B0F14]">
            <Icon name="volume_up" className="text-[18px]" /> Tap to turn on sound
          </button>
        )}
      </div>

      {/* Your camera (small, while connected) */}
      {showLocalPip && (
        <div
          data-pip={localWide ? 'wide' : 'tall'}
          style={pipStyle}
          className={`absolute right-3 top-[calc(env(safe-area-inset-top,0px)+0.75rem)] z-20 overflow-hidden rounded-2xl border border-white/20 bg-black shadow-lg ${
            localWide ? 'w-[150px] sm:w-[220px]' : 'w-[100px] sm:w-[128px]'
          } ${pipStyle ? '' : 'h-[148px] sm:h-[180px]'}`}
        >
          {active.cameraOff ? (
            <span className="flex h-full w-full items-center justify-center text-[24px] text-white/70">
              <Icon name="videocam_off" />
            </span>
          ) : (
            <video ref={local} autoPlay playsInline muted aria-label="Your camera" className={`h-full w-full object-cover ${mirror ? '-scale-x-100' : ''}`} />
          )}
        </div>
      )}

      {/* Controls */}
      <div className="relative z-10 mt-auto flex justify-center px-md pb-[calc(env(safe-area-inset-bottom,0px)+2rem)] pt-md">
        {phase === 'incoming' ? (
          <div className="flex w-full max-w-xs justify-between">
            <RoundButton label="Decline" icon="phone_off" tone="red" size="lg" onClick={() => void decline()} />
            <RoundButton label="Accept" icon={video ? 'video_call' : 'phone'} tone="green" size="lg" onClick={() => void accept()} autoFocus />
          </div>
        ) : phase === 'ended' && active.problem ? (
          <div className="flex w-full max-w-sm flex-col items-center gap-md">
            <p role="alert" className="w-full rounded-2xl bg-white/10 px-md py-3 text-center font-body text-[15px] leading-snug text-white">
              {active.problem}
            </p>
            <div className="flex w-full max-w-xs justify-between">
              <RoundButton label="Close" icon="close" onClick={dismiss} />
              {active.conversationId && peer && (
                <RoundButton label={active.role === 'callee' ? 'Call back' : 'Try again'} icon={video ? 'video_call' : 'phone'} tone="green" onClick={retry} autoFocus />
              )}
            </div>
          </div>
        ) : phase === 'ended' ? (
          <div className="h-[88px]" />
        ) : (
          <div className="flex flex-wrap items-start justify-center gap-x-3 gap-y-4 rounded-[28px] bg-black/35 px-3 py-3 backdrop-blur-md">
            <RoundButton label={active.muted ? 'Unmute' : 'Mute'} icon={active.muted ? 'mic_off' : 'mic'} tone={active.muted ? 'on' : 'glass'} pressed={active.muted} onClick={toggleMute} />
            {video && (
              <RoundButton
                label={active.cameraOff ? 'Camera on' : 'Camera off'}
                icon={active.cameraOff ? 'videocam_off' : 'video_call'}
                tone={active.cameraOff ? 'on' : 'glass'}
                pressed={active.cameraOff}
                onClick={toggleCamera}
              />
            )}
            {video && active.canSwitchCamera && <RoundButton label="Flip" icon="switch_camera" onClick={() => void switchCamera()} />}
            <RoundButton label="End call" icon="phone_off" tone="red" onClick={hangup} autoFocus />
          </div>
        )}
      </div>
    </div>
  );
}
