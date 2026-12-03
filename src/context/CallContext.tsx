import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CallOverlay } from '../components/calls/CallOverlay';
import { playHangupTone, playRingback, playRingtone, primeAudio, stopTone } from '../lib/callTones';
import { inAndroidApp } from '../lib/androidApp';
import { closeCallNotification, notifyPush } from '../lib/push';
import { supabase } from '../lib/supabase';
import {
  answerCall,
  callErrorText,
  declineCall,
  endCall,
  endCallOnUnload,
  fetchCaller,
  iceServers,
  pingCall,
  sendSignal,
  startCall,
  type CallKind,
  type CallRow,
  type CallSignalRow,
} from '../services/calls';
import type { ProfileSummary } from '../types/models';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

// One-to-one voice / video calls (WebRTC). Supabase passes the ring, answer and connection-setup
// notes (Realtime + the calls SQL); the sound and video go directly between the two devices.

export type CallPhase = 'outgoing' | 'incoming' | 'connecting' | 'connected' | 'reconnecting' | 'ended';

export interface ActiveCall {
  callId: string | null;
  conversationId: string | null;
  role: 'caller' | 'callee';
  kind: CallKind;
  peer: ProfileSummary | null;
  phase: CallPhase;
  muted: boolean;
  cameraOff: boolean;
  remoteMuted: boolean;
  remoteCameraOff: boolean;
  facing: 'user' | 'environment';
  canSwitchCamera: boolean;
  connectedAt: number | null;
  endedText: string | null;
  /** Why the call couldn't start / connect. The "ended" screen then stays open with Close / Try again. */
  problem: string | null;
  /** A short note shown on the call screen (e.g. "Couldn’t switch the camera."). */
  notice: string | null;
}

interface CallContextValue {
  active: ActiveCall | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  start: (conversationId: string, peer: ProfileSummary, kind: CallKind) => Promise<void>;
  accept: () => Promise<void>;
  decline: () => Promise<void>;
  hangup: () => void;
  dismiss: () => void;
  retry: () => void;
  toggleMute: () => void;
  toggleCamera: () => void;
  switchCamera: () => Promise<void>;
}

const CallContext = createContext<CallContextValue | null>(null);
const RING_SECONDS = 45;
const CONNECT_TIMEOUT_MS = 30_000;
const RECONNECT_GRACE_MS = 12_000;
const PING_MS = 20_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A call opened from a notification (?call=…&answer=1), read once when the app starts. */
function callFromAddress(): { id: string; answer: boolean } | null {
  const params = new URLSearchParams(window.location.search);
  const id = params.get('call');
  if (!id || !UUID.test(id)) return null;
  const answer = params.get('answer') === '1';
  params.delete('call');
  params.delete('answer');
  const rest = params.toString();
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
  return { id, answer };
}

interface Session {
  call: CallRow | null;
  pc: RTCPeerConnection | null;
  local: MediaStream | null;
  remoteCandidates: RTCIceCandidateInit[];
  outgoingCandidates: RTCIceCandidateInit[];
  early: CallSignalRow[];
  timers: number[];
  flushTimer: number;
  disconnectTimer: number;
  finished: boolean;
  wasConnected: boolean;
}

const freshSession = (): Session => ({
  call: null,
  pc: null,
  local: null,
  remoteCandidates: [],
  outgoingCandidates: [],
  early: [],
  timers: [],
  flushTimer: 0,
  disconnectTimer: 0,
  finished: false,
  wasConnected: false,
});

function mediaError(error: unknown, kind: CallKind) {
  const name = (error as { name?: string } | null)?.name;
  const what = kind === 'video' ? 'camera and microphone' : 'microphone';
  if (!navigator.mediaDevices?.getUserMedia) return 'Calls need a secure (https) page and a browser that supports them.';
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return `Your ${what} ${kind === 'video' ? 'are' : 'is'} blocked for Realfeed. Tap the 🔒 (or ⓘ) next to the website address → Permissions → allow ${kind === 'video' ? 'Camera and Microphone' : 'Microphone'}, then tap Try again.`;
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return `No ${what} found on this device.`;
  if (name === 'NotReadableError') return `Your ${what} is being used by another app. Close it and try again.`;
  return `Couldn’t start your ${what}.`;
}

async function getMedia(kind: CallKind, facing: 'user' | 'environment' = 'user') {
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    video: kind === 'video' ? { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } } : false,
  });
}

export function CallProvider({ children }: { children: ReactNode }) {
  const { user, session: auth } = useAuth();
  const { toast } = useToast();
  const me = user?.id ?? null;
  const [active, setActive] = useState<ActiveCall | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const session = useRef<Session>(freshSession());
  const activeRef = useRef<ActiveCall | null>(null);
  const tokenRef = useRef<string | null>(null);
  tokenRef.current = auth?.access_token ?? null;

  const update = useCallback((changes: Partial<ActiveCall> | null) => {
    setActive((current) => {
      const next = changes === null ? null : current ? { ...current, ...changes } : null;
      activeRef.current = next;
      return next;
    });
  }, []);

  useEffect(() => primeAudio(), []);

  // ------------------------------------------------------------------ finishing

  const finish = useCallback(
    (text: string, problem: string | null = null) => {
      const s = session.current;
      if (s.finished) return;
      s.finished = true;
      stopTone();
      if (s.call) void closeCallNotification(s.call.id);
      s.timers.forEach((timer) => window.clearTimeout(timer));
      window.clearTimeout(s.flushTimer);
      window.clearTimeout(s.disconnectTimer);
      try {
        s.pc?.close();
      } catch {
        /* ignore */
      }
      s.local?.getTracks().forEach((track) => track.stop());
      setLocalStream(null);
      setRemoteStream(null);
      if (activeRef.current) {
        playHangupTone();
        update({ phase: 'ended', endedText: text, problem, notice: null });
        if (problem) return; // stays open until Close / Try again
        window.setTimeout(() => {
          if (session.current === s) {
            session.current = freshSession();
            update(null);
          }
        }, 1800);
      } else {
        session.current = freshSession();
      }
    },
    [update],
  );

  const endedText = useCallback((row: CallRow, role: 'caller' | 'callee') => {
    switch (row.status) {
      case 'declined':
        return role === 'caller' ? 'Call declined' : 'Call declined';
      case 'missed':
        return role === 'caller' ? 'No answer' : 'Missed call';
      case 'failed':
        return 'Couldn’t connect';
      default:
        return 'Call ended';
    }
  }, []);

  const hangup = useCallback(
    (reason: 'hangup' | 'failed' | 'timeout' = 'hangup', text?: string) => {
      const s = session.current;
      const callId = s.call?.id;
      const role = activeRef.current?.role ?? 'caller';
      const phase = activeRef.current?.phase;
      if (callId) {
        endCall(callId, reason)
          .then((row) => {
            // Rang but nobody answered: their phone shows "Missed call" instead of ringing on.
            if (row?.status === 'missed' && role === 'caller') notifyPush('call', callId);
            if (row && !s.finished) finish(text ?? endedText(row, role));
          })
          .catch(() => undefined);
      }
      if (reason === 'failed') {
        finish(text ?? 'Couldn’t connect', s.wasConnected ? null : 'The call couldn’t connect. Make sure both phones have good internet (try Wi-Fi), then try again.');
        return;
      }
      finish(text ?? (phase === 'outgoing' ? (reason === 'timeout' ? 'No answer' : 'Call cancelled') : 'Call ended'));
    },
    [endedText, finish],
  );

  // ------------------------------------------------------------------ WebRTC

  const flushCandidates = useCallback(() => {
    const s = session.current;
    window.clearTimeout(s.flushTimer);
    s.flushTimer = 0;
    if (!s.call || !s.outgoingCandidates.length) return;
    const batch = s.outgoingCandidates.splice(0);
    void sendSignal(s.call.id, 'candidates', { candidates: batch }).catch(() => undefined);
  }, []);

  const createPeer = useCallback(() => {
    const s = session.current;
    const pc = new RTCPeerConnection({ iceServers: iceServers() });
    s.pc = pc;
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        s.outgoingCandidates.push(event.candidate.toJSON());
        if (!s.flushTimer) s.flushTimer = window.setTimeout(flushCandidates, 150);
      } else {
        flushCandidates();
      }
    };
    pc.ontrack = (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      setRemoteStream(stream);
    };
    pc.onconnectionstatechange = () => {
      if (s.finished) return;
      const state = pc.connectionState;
      if (state === 'connected') {
        window.clearTimeout(s.disconnectTimer);
        s.wasConnected = true;
        update({ phase: 'connected', connectedAt: activeRef.current?.connectedAt ?? Date.now() });
      } else if (state === 'disconnected') {
        update({ phase: 'reconnecting' });
        window.clearTimeout(s.disconnectTimer);
        s.disconnectTimer = window.setTimeout(() => !s.finished && pc.connectionState !== 'connected' && hangup('failed', 'Connection lost'), RECONNECT_GRACE_MS);
      } else if (state === 'failed') {
        hangup('failed', s.wasConnected ? 'Connection lost' : 'Couldn’t connect');
      }
    };
    s.local?.getTracks().forEach((track) => pc.addTrack(track, s.local!));
    s.timers.push(
      window.setTimeout(() => {
        if (!s.finished && !s.wasConnected) hangup('failed', 'Couldn’t connect');
      }, CONNECT_TIMEOUT_MS),
    );
    return pc;
  }, [flushCandidates, hangup, update]);

  const addRemoteCandidates = useCallback(async () => {
    const s = session.current;
    if (!s.pc?.remoteDescription) return;
    for (const candidate of s.remoteCandidates.splice(0)) {
      await s.pc.addIceCandidate(candidate).catch(() => undefined);
    }
  }, []);

  const handleSignal = useCallback(
    async (signal: CallSignalRow) => {
      const s = session.current;
      if (s.finished || !s.call || signal.call_id !== s.call.id) return;
      if (!s.pc && signal.kind !== 'state') {
        s.early.push(signal);
        return;
      }
      try {
        if (signal.kind === 'offer' && s.pc) {
          await s.pc.setRemoteDescription(signal.payload as unknown as RTCSessionDescriptionInit);
          await addRemoteCandidates();
          const answer = await s.pc.createAnswer();
          await s.pc.setLocalDescription(answer);
          await sendSignal(s.call.id, 'answer', { type: answer.type, sdp: answer.sdp ?? '' });
        } else if (signal.kind === 'answer' && s.pc) {
          await s.pc.setRemoteDescription(signal.payload as unknown as RTCSessionDescriptionInit);
          await addRemoteCandidates();
        } else if (signal.kind === 'candidates') {
          s.remoteCandidates.push(...((signal.payload.candidates as RTCIceCandidateInit[]) ?? []));
          await addRemoteCandidates();
        } else if (signal.kind === 'state') {
          update({ remoteMuted: Boolean(signal.payload.muted), remoteCameraOff: Boolean(signal.payload.cameraOff) });
        }
      } catch (error) {
        console.error('Call setup problem', error);
        hangup('failed', 'Couldn’t connect');
      }
    },
    [addRemoteCandidates, hangup, update],
  );

  const drainEarly = useCallback(async () => {
    const s = session.current;
    for (const signal of s.early.splice(0)) await handleSignal(signal);
  }, [handleSignal]);

  const detectCameras = useCallback(async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      update({ canSwitchCamera: devices.filter((device) => device.kind === 'videoinput').length > 1 });
    } catch {
      /* ignore */
    }
  }, [update]);

  // ------------------------------------------------------------------ calling out

  const start = useCallback(
    async (conversationId: string, peer: ProfileSummary, kind: CallKind) => {
      if (activeRef.current && activeRef.current.phase !== 'ended') {
        toast('You’re already in a call.');
        return;
      }
      session.current = freshSession();
      const s = session.current;
      setActive(() => {
        const next: ActiveCall = { callId: null, conversationId, role: 'caller', kind, peer, phase: 'outgoing', muted: false, cameraOff: false, remoteMuted: false, remoteCameraOff: false, facing: 'user', canSwitchCamera: false, connectedAt: null, endedText: null, problem: null, notice: null };
        activeRef.current = next;
        return next;
      });
      try {
        s.local = await getMedia(kind);
      } catch (error) {
        console.warn('Call: camera / microphone problem', error);
        finish('Call not started', mediaError(error, kind));
        return;
      }
      if (s.finished) {
        s.local.getTracks().forEach((track) => track.stop());
        return;
      }
      setLocalStream(s.local);
      if (kind === 'video') void detectCameras();
      try {
        s.call = await startCall(conversationId, kind);
      } catch (error) {
        console.warn('Call: start_call failed', error);
        finish('Call not started', callErrorText(error));
        return;
      }
      if (s.finished) {
        void endCall(s.call.id).catch(() => undefined);
        return;
      }
      update({ callId: s.call.id });
      notifyPush('call', s.call.id); // rings their phone even if Realfeed is closed there
      playRingback();
      s.timers.push(window.setTimeout(() => activeRef.current?.phase === 'outgoing' && hangup('timeout', 'No answer'), RING_SECONDS * 1000));
    },
    [detectCameras, finish, hangup, toast, update],
  );

  const onCallUpdate = useCallback(
    async (row: CallRow) => {
      const s = session.current;
      if (!s.call || row.id !== s.call.id || s.finished) return;
      s.call = row;
      const current = activeRef.current;
      if (!current) return;
      if (row.status === 'accepted' && current.role === 'caller' && current.phase === 'outgoing') {
        stopTone();
        update({ phase: 'connecting' });
        try {
          const pc = createPeer();
          await drainEarly();
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          await sendSignal(row.id, 'offer', { type: offer.type, sdp: offer.sdp ?? '' });
        } catch (error) {
          console.error('Call setup problem', error);
          hangup('failed', 'Couldn’t connect');
        }
      } else if (['ended', 'missed', 'declined', 'failed'].includes(row.status)) {
        finish(endedText(row, current.role));
      }
    },
    [createPeer, drainEarly, endedText, finish, hangup, update],
  );

  // ------------------------------------------------------------------ calls coming in

  const onIncoming = useCallback(
    async (row: CallRow) => {
      if (row.status !== 'ringing' || row.callee_id !== me) return;
      const age = (Date.now() - Date.parse(row.created_at)) / 1000;
      if (age > RING_SECONDS) return;
      if (activeRef.current && activeRef.current.phase !== 'ended') return; // busy (the server stops most of these)
      session.current = freshSession();
      const s = session.current;
      s.call = row;
      setActive(() => {
        const next: ActiveCall = { callId: row.id, conversationId: row.conversation_id, role: 'callee', kind: row.kind, peer: null, phase: 'incoming', muted: false, cameraOff: false, remoteMuted: false, remoteCameraOff: false, facing: 'user', canSwitchCamera: false, connectedAt: null, endedText: null, problem: null, notice: null };
        activeRef.current = next;
        return next;
      });
      // In the Android app with Realfeed in the background, the phone itself rings (full screen).
      if (!(inAndroidApp() && document.visibilityState === 'hidden')) playRingtone();
      s.timers.push(window.setTimeout(() => activeRef.current?.phase === 'incoming' && finish('Missed call'), Math.max(1, RING_SECONDS - age) * 1000));
      const caller = await fetchCaller(row.caller_id).catch(() => null);
      if (session.current === s && !s.finished) update({ peer: caller });
    },
    [finish, me, update],
  );

  const accept = useCallback(async () => {
    const s = session.current;
    const current = activeRef.current;
    if (!s.call || !current || current.phase !== 'incoming') return;
    stopTone();
    void closeCallNotification(s.call.id);
    update({ phase: 'connecting' });
    try {
      s.local = await getMedia(current.kind);
    } catch (error) {
      console.warn('Call: camera / microphone problem', error);
      void declineCall(s.call.id).catch(() => undefined);
      finish('Call not answered', mediaError(error, current.kind).replace(', then tap Try again', ', then ask them to call again'));
      return;
    }
    setLocalStream(s.local);
    if (current.kind === 'video') void detectCameras();
    try {
      const row = await answerCall(s.call.id);
      s.call = row;
      if (row.status !== 'accepted') {
        finish(endedText(row, 'callee'));
        return;
      }
      createPeer();
      await drainEarly();
    } catch (error) {
      console.warn('Call: answer_call failed', error);
      finish('Call ended', callErrorText(error, 'Couldn’t answer the call.'));
    }
  }, [createPeer, detectCameras, drainEarly, endedText, finish, update]);

  const decline = useCallback(async () => {
    const s = session.current;
    if (!s.call) return;
    const id = s.call.id;
    finish('Call declined');
    await declineCall(id).catch(() => undefined);
  }, [finish]);

  // ------------------------------------------------------------------ in-call controls

  const sendState = useCallback((muted: boolean, cameraOff: boolean) => {
    const s = session.current;
    if (s.call && !s.finished) void sendSignal(s.call.id, 'state', { muted, cameraOff }).catch(() => undefined);
  }, []);

  const toggleMute = useCallback(() => {
    const current = activeRef.current;
    if (!current) return;
    const muted = !current.muted;
    session.current.local?.getAudioTracks().forEach((track) => (track.enabled = !muted));
    update({ muted });
    sendState(muted, current.cameraOff);
  }, [sendState, update]);

  const toggleCamera = useCallback(() => {
    const current = activeRef.current;
    if (!current || current.kind !== 'video') return;
    const cameraOff = !current.cameraOff;
    session.current.local?.getVideoTracks().forEach((track) => (track.enabled = !cameraOff));
    update({ cameraOff });
    sendState(current.muted, cameraOff);
  }, [sendState, update]);

  const switching = useRef(false);
  const switchCamera = useCallback(async () => {
    const s = session.current;
    const current = activeRef.current;
    if (!current || current.kind !== 'video' || !s.local || switching.current) return;
    switching.current = true;
    const want = current.facing === 'user' ? 'environment' : 'user';
    const size = { width: { ideal: 1280 }, height: { ideal: 720 } };
    const old = s.local.getVideoTracks()[0] ?? null;
    const oldDevice = old?.getSettings().deviceId;
    const sender = s.pc?.getSenders().find((item) => item.track?.kind === 'video');
    // Most phones can't open the second camera while the first is still on, so stop it first.
    if (old) {
      old.stop();
      s.local.removeTrack(old);
    }
    const open = async (video: MediaTrackConstraints) => (await navigator.mediaDevices.getUserMedia({ video })).getVideoTracks()[0] ?? null;
    let track: MediaStreamTrack | null = null;
    try {
      track = await open({ facingMode: { exact: want }, ...size });
    } catch {
      // No "front/back" info (e.g. a laptop with two webcams): go to the next camera instead.
      try {
        const cams = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === 'videoinput' && device.deviceId);
        const next = cams.length > 1 ? cams[(cams.findIndex((cam) => cam.deviceId === oldDevice) + 1) % cams.length] : null;
        if (next && next.deviceId !== oldDevice) track = await open({ deviceId: { exact: next.deviceId }, ...size });
      } catch {
        track = null;
      }
    }
    let switched = Boolean(track);
    if (!track) {
      // Couldn't switch: turn the camera we had back on.
      track = await open(oldDevice ? { deviceId: { exact: oldDevice }, ...size } : { facingMode: current.facing, ...size }).catch(() => null);
      switched = false;
    }
    switching.current = false;
    if (s.finished) {
      track?.stop();
      return;
    }
    if (!track) {
      update({ notice: 'Your camera stopped. Turn it off and on again.' });
      return;
    }
    track.enabled = !activeRef.current?.cameraOff;
    await sender?.replaceTrack(track).catch(() => undefined);
    s.local.addTrack(track);
    setLocalStream(new MediaStream(s.local.getTracks()));
    const facingNow = track.getSettings().facingMode;
    const facing = facingNow === 'environment' || facingNow === 'user' ? facingNow : switched ? want : current.facing;
    update(switched ? { facing } : { facing, notice: 'Couldn’t switch the camera.' });
  }, [update]);

  // ------------------------------------------------------------------ closing the "ended" screen

  const dismiss = useCallback(() => {
    if (activeRef.current?.phase !== 'ended') return;
    session.current = freshSession();
    update(null);
  }, [update]);

  const retry = useCallback(() => {
    const current = activeRef.current;
    if (!current || current.phase !== 'ended' || !current.conversationId || !current.peer) return;
    void start(current.conversationId, current.peer, current.kind);
  }, [start]);

  // ------------------------------------------------------------------ "still here" pings

  const callId = active?.callId ?? null;
  const live = active?.phase === 'connecting' || active?.phase === 'connected' || active?.phase === 'reconnecting';
  useEffect(() => {
    if (!callId || !live) return;
    const ping = () => {
      pingCall(callId)
        .then((alive) => {
          const s = session.current;
          const phase = activeRef.current?.phase;
          // The other side hung up but this phone missed the message.
          if (!alive && s.call?.id === callId && (phase === 'connected' || phase === 'reconnecting')) finish('Call ended');
        })
        .catch(() => undefined);
    };
    ping();
    const timer = window.setInterval(ping, PING_MS);
    return () => window.clearInterval(timer);
  }, [callId, live, finish]);

  const notice = active?.notice ?? null;
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => update({ notice: null }), 4000);
    return () => window.clearTimeout(timer);
  }, [notice, update]);

  // ------------------------------------------------------------------ opened from a notification

  const [fromAddress] = useState(callFromAddress);
  const pending = useRef<{ id: string; answer: boolean } | null>(fromAddress);

  const checkPending = useCallback(async () => {
    const want = pending.current;
    if (!want || !me) return;
    const { data } = await supabase.from('calls').select('*').eq('id', want.id).maybeSingle();
    const row = data as CallRow | null;
    if (row && row.status === 'ringing' && row.callee_id === me) {
      void handlers.current.onIncoming(row);
    } else if (pending.current === want) {
      pending.current = null;
      if (want.answer) toast(row?.status === 'accepted' ? 'This call was answered on another device.' : 'That call has ended.');
    }
  }, [me, toast]);

  // Answer once the ringing screen for that call is up.
  useEffect(() => {
    const want = pending.current;
    if (!want || active?.phase !== 'incoming' || active.callId !== want.id) return;
    pending.current = null;
    if (want.answer) void accept();
  }, [active?.phase, active?.callId, accept]);

  // Realfeed already open: the service worker passes the tap on the notification.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const message = event.data as { type?: string; action?: string; callId?: string } | null;
      if (message?.type !== 'realfeed-call' || !message.callId || !UUID.test(message.callId)) return;
      const answer = message.action === 'answer';
      const current = activeRef.current;
      if (current?.callId === message.callId && current.phase === 'incoming') {
        if (answer) void accept();
        return;
      }
      pending.current = { id: message.callId, answer };
      void checkPending();
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [accept, checkPending]);

  // ------------------------------------------------------------------ realtime

  const handlers = useRef({ onIncoming, onCallUpdate, handleSignal });
  handlers.current = { onIncoming, onCallUpdate, handleSignal };

  useEffect(() => {
    if (!me) return;
    const channel = supabase
      .channel(`calls-${me}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'calls', filter: `callee_id=eq.${me}` }, (payload) => void handlers.current.onIncoming(payload.new as CallRow))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'calls' }, (payload) => void handlers.current.onCallUpdate(payload.new as CallRow))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'call_signals', filter: `recipient_id=eq.${me}` }, (payload) =>
        void handlers.current.handleSignal(payload.new as CallSignalRow),
      )
      .subscribe((state) => {
        if (state !== 'SUBSCRIBED') return;
        void checkPending();
        // A call that started ringing just before this page opened.
        void supabase
          .from('calls')
          .select('*')
          .eq('callee_id', me)
          .eq('status', 'ringing')
          .gte('created_at', new Date(Date.now() - RING_SECONDS * 1000).toISOString())
          .order('created_at', { ascending: false })
          .limit(1)
          .then(({ data }) => {
            const row = (data ?? [])[0] as CallRow | undefined;
            if (row) void handlers.current.onIncoming(row);
          });
      });
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [me]); // eslint-disable-line react-hooks/exhaustive-deps

  // Hang up if the page is closed mid-call; flash the tab title while it rings.
  useEffect(() => {
    const onHide = () => {
      const s = session.current;
      if (s.call && !s.finished && activeRef.current && activeRef.current.phase !== 'incoming') endCallOnUnload(s.call.id, tokenRef.current);
    };
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, []);

  useEffect(() => {
    if (active?.phase !== 'incoming') return;
    const original = document.title;
    let flip = false;
    const timer = window.setInterval(() => {
      flip = !flip;
      document.title = flip ? `📞 ${active.peer?.displayName ?? 'Someone'} is calling…` : original;
    }, 1000);
    return () => {
      window.clearInterval(timer);
      document.title = original;
    };
  }, [active?.phase, active?.peer?.displayName]);

  const value = useMemo<CallContextValue>(
    () => ({ active, localStream, remoteStream, start, accept, decline, hangup: () => hangup('hangup'), dismiss, retry, toggleMute, toggleCamera, switchCamera }),
    [accept, active, decline, dismiss, hangup, localStream, remoteStream, retry, start, switchCamera, toggleCamera, toggleMute],
  );

  return (
    <CallContext.Provider value={value}>
      {children}
      <CallOverlay />
    </CallContext.Provider>
  );
}

export function useCalls() {
  const value = useContext(CallContext);
  if (!value) throw new Error('useCalls must be used inside CallProvider');
  return value;
}

/** For components that may render outside the provider (returns null there). */
export function useOptionalCalls() {
  return useContext(CallContext);
}
