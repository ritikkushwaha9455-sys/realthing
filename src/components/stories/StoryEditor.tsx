import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { errorMessage } from '../../lib/errors';
import { uuid } from '../../lib/uuid';
import { searchProfiles } from '../../services/profiles';
import { defaultScheduleTime, formatScheduleTimeInline, scheduleProblem, scheduleStory } from '../../services/scheduled';
import {
  STORY_MAX_VIDEO_SECONDS,
  preparePhoto,
  publishStory,
  type Story,
  type StoryElement,
  type StoryKind,
  type StoryLayout,
} from '../../services/stories';
import type { ProfileSummary } from '../../types/models';
import { ScheduleControl } from '../posts/ScheduleControl';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Icon } from '../ui/Icon';
import { UserName } from '../ui/UserName';
import { StoryCamera } from './StoryCamera';
import { StoryCanvas } from './StoryCanvas';
import { BACKGROUNDS, COLORS, DECOR, FONTS, QUICK_EMOJIS, STICKER_EMOJIS } from './stickers';

interface Snapshot {
  background: string;
  layout: StoryLayout;
  elements: StoryElement[];
}
type Panel = null | 'text' | 'stickers' | 'emoji' | 'media';
type Form = null | 'mention' | 'poll' | 'question' | 'countdown' | 'hashtag' | 'link';
type Drag =
  | { kind: 'move'; id: string; startX: number; startY: number; x0: number; y0: number; before: Snapshot; moved: boolean }
  | { kind: 'transform'; id: string; cx: number; cy: number; d0: number; a0: number; s0: number; r0: number; before: Snapshot; moved: boolean }
  | { kind: 'media'; startX: number; startY: number; ox0: number; oy0: number; before: Snapshot; moved: boolean };

const EMPTY: Snapshot = { background: BACKGROUNDS[0], layout: { fit: 'fill', zoom: 1, offsetX: 0, offsetY: 0 }, elements: [] };
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const HISTORY_LIMIT = 50;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function readVideoDuration(url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () => resolve(Number.isFinite(video.duration) ? video.duration : 0);
    video.onerror = () => reject(new Error('This video could not be opened. Try an MP4 file.'));
    video.src = url;
  });
}

interface StoryEditorProps {
  open: boolean;
  onClose: () => void;
  onPublished: (story: Story) => void;
}

export function StoryEditor({ open, onClose, onPublished }: StoryEditorProps) {
  const { user } = useAuth();
  const { toast } = useToast();

  const [step, setStep] = useState<'choose' | 'edit' | 'preview'>('choose');
  const [kind, setKind] = useState<StoryKind>('text');
  const [file, setFile] = useState<File | null>(null);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  // Free the local preview when the editor is closed (it is unmounted then).
  const fileUrlRef = useRef<string | null>(null);
  fileUrlRef.current = fileUrl;
  useEffect(
    () => () => {
      if (fileUrlRef.current) URL.revokeObjectURL(fileUrlRef.current);
    },
    [],
  );
  const [duration, setDuration] = useState(0);
  const [snap, setSnap] = useState<Snapshot>(EMPTY);
  const [past, setPast] = useState<Snapshot[]>([]);
  const [future, setFuture] = useState<Snapshot[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [stickerTab, setStickerTab] = useState<'emoji' | 'decor' | 'interactive'>('emoji');
  const [form, setForm] = useState<Form>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [people, setPeople] = useState<ProfileSummary[]>([]);
  const [busy, setBusy] = useState<null | 'preparing' | 'uploading' | 'saving'>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const [scheduleAt, setScheduleAt] = useState<Date>(() => defaultScheduleTime());
  const [source, setSource] = useState<'camera' | 'gallery' | 'text'>('gallery');

  const canvasBox = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const previewVideo = useRef<HTMLVideoElement>(null);
  const drag = useRef<Drag | null>(null);
  const panelBefore = useRef<Snapshot | null>(null);
  const snapRef = useRef(snap);
  snapRef.current = snap;

  const mentionQuery = useDebouncedValue(form === 'mention' ? (fields.handle ?? '').replace(/^@/, '').trim() : '', 250);
  useEffect(() => {
    if (!mentionQuery) {
      setPeople([]);
      return;
    }
    let cancelled = false;
    searchProfiles(mentionQuery, 6)
      .then((found) => !cancelled && setPeople(found))
      .catch(() => !cancelled && setPeople([]));
    return () => {
      cancelled = true;
    };
  }, [mentionQuery]);

  // Start fresh every time the editor opens; free the local preview link when it closes.
  useEffect(() => {
    if (open) return;
    setStep('choose');
    setKind('text');
    setFile(null);
    setDuration(0);
    setSnap(EMPTY);
    setPast([]);
    setFuture([]);
    setSelectedId(null);
    setPanel(null);
    setForm(null);
    setFields({});
    setBusy(null);
    setError(null);
    setConfirmClose(false);
    setFileUrl((url) => {
      if (url) URL.revokeObjectURL(url);
      return null;
    });
  }, [open]);

  // ---- history ----
  const commit = useCallback((next: Snapshot, before: Snapshot = snapRef.current) => {
    setPast((items) => [...items, before].slice(-HISTORY_LIMIT));
    setFuture([]);
    setSnap(next);
  }, []);

  function undo() {
    if (!past.length) return;
    setFuture([snap, ...future].slice(0, HISTORY_LIMIT));
    setPast(past.slice(0, -1));
    setSnap(past[past.length - 1]);
    setSelectedId(null);
  }

  function redo() {
    if (!future.length) return;
    setPast([...past, snap].slice(-HISTORY_LIMIT));
    setFuture(future.slice(1));
    setSnap(future[0]);
    setSelectedId(null);
  }

  /** Live change without a history entry (drags and open panels record one entry when they finish). */
  const updateElement = useCallback((id: string, changes: Partial<StoryElement>) => {
    setSnap((current) => ({ ...current, elements: current.elements.map((element) => (element.id === id ? { ...element, ...changes } : element)) }));
  }, []);

  function addElement(partial: Omit<StoryElement, 'id' | 'x' | 'y' | 'scale' | 'rotation'> & Partial<StoryElement>) {
    const n = snap.elements.length;
    const element: StoryElement = {
      id: uuid().slice(0, 8),
      x: 0.5 + ((n % 3) - 1) * 0.12,
      y: 0.28 + ((n * 0.17) % 0.5),
      scale: 1,
      rotation: 0,
      ...partial,
    };
    commit({ ...snap, elements: [...snap.elements, element] });
    setSelectedId(element.id);
    return element;
  }

  const selected = snap.elements.find((element) => element.id === selectedId) ?? null;

  function openText(existing?: StoryElement) {
    if (panel) closePanel();
    panelBefore.current = snapRef.current;
    if (existing) {
      setSelectedId(existing.id);
    } else {
      const element: StoryElement = {
        id: uuid().slice(0, 8),
        type: 'text',
        text: '',
        color: '#FFFFFF',
        font: 'sans',
        size: 8,
        align: 'center',
        x: 0.5,
        y: 0.4,
        scale: 1,
        rotation: 0,
      };
      setSnap((current) => ({ ...current, elements: [...current.elements, element] }));
      setSelectedId(element.id);
    }
    setPanel('text');
  }

  function openPanel(next: Panel) {
    if (panel === next) {
      closePanel();
      return;
    }
    if (panel) closePanel();
    panelBefore.current = snapRef.current;
    setForm(null);
    setPanel(next);
  }

  function closePanel() {
    const before = panelBefore.current;
    panelBefore.current = null;
    const current = snapRef.current;
    const empty = current.elements.find((element) => element.type === 'text' && !(element.text ?? '').trim());
    if (empty) {
      const cleaned = { ...current, elements: current.elements.filter((element) => element.id !== empty.id) };
      setSnap(cleaned);
      if (selectedId === empty.id) setSelectedId(null);
      if (before && JSON.stringify(before) !== JSON.stringify(cleaned)) commit(cleaned, before);
    } else if (before && JSON.stringify(before) !== JSON.stringify(current)) {
      commit(current, before);
    }
    setPanel(null);
    setForm(null);
  }

  function removeSelected() {
    if (!selectedId) return;
    commit({ ...snap, elements: snap.elements.filter((element) => element.id !== selectedId) });
    setSelectedId(null);
  }

  function moveLayer(direction: 1 | -1) {
    const index = snap.elements.findIndex((element) => element.id === selectedId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= snap.elements.length) return;
    const elements = [...snap.elements];
    [elements[index], elements[target]] = [elements[target], elements[index]];
    commit({ ...snap, elements });
  }

  // ---- pointer gestures ----
  function onElementPointerDown(event: ReactPointerEvent, element: StoryElement) {
    if (panel === 'media') return;
    event.stopPropagation();
    if (panel) closePanel();
    setSelectedId(element.id);
    drag.current = { kind: 'move', id: element.id, startX: event.clientX, startY: event.clientY, x0: element.x, y0: element.y, before: snap, moved: false };
  }

  function onHandlePointerDown(event: ReactPointerEvent, element: StoryElement) {
    const box = canvasBox.current?.getBoundingClientRect();
    if (!box) return;
    const cx = box.left + element.x * box.width;
    const cy = box.top + element.y * box.height;
    drag.current = {
      kind: 'transform',
      id: element.id,
      cx,
      cy,
      d0: Math.max(1, Math.hypot(event.clientX - cx, event.clientY - cy)),
      a0: Math.atan2(event.clientY - cy, event.clientX - cx),
      s0: element.scale,
      r0: element.rotation,
      before: snap,
      moved: false,
    };
  }

  function onBackgroundPointerDown(event: ReactPointerEvent) {
    if (panel === 'media') {
      drag.current = { kind: 'media', startX: event.clientX, startY: event.clientY, ox0: snap.layout.offsetX ?? 0, oy0: snap.layout.offsetY ?? 0, before: snap, moved: false };
      return;
    }
    if (!panel) setSelectedId(null);
  }

  useEffect(() => {
    if (!open) return;
    function move(event: PointerEvent) {
      const current = drag.current;
      const box = canvasBox.current?.getBoundingClientRect();
      if (!current || !box) return;
      current.moved = true;
      if (current.kind === 'move') {
        updateElement(current.id, {
          x: clamp(current.x0 + (event.clientX - current.startX) / box.width, 0.02, 0.98),
          y: clamp(current.y0 + (event.clientY - current.startY) / box.height, 0.02, 0.98),
        });
      } else if (current.kind === 'transform') {
        const distance = Math.hypot(event.clientX - current.cx, event.clientY - current.cy);
        const angle = Math.atan2(event.clientY - current.cy, event.clientX - current.cx);
        updateElement(current.id, {
          scale: clamp(current.s0 * (distance / current.d0), 0.3, 5),
          rotation: Math.round(current.r0 + ((angle - current.a0) * 180) / Math.PI),
        });
      } else {
        setSnap((snapshot) => ({
          ...snapshot,
          layout: {
            ...snapshot.layout,
            offsetX: clamp(current.ox0 + (event.clientX - current.startX) / box.width, -0.6, 0.6),
            offsetY: clamp(current.oy0 + (event.clientY - current.startY) / box.height, -0.6, 0.6),
          },
        }));
      }
    }
    function up() {
      const current = drag.current;
      drag.current = null;
      if (current?.moved && current.kind !== 'media') commit(snapRef.current, current.before);
    }
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [open, updateElement, commit]);

  // ---- video playback within the trim window ----
  useEffect(() => {
    const video = step === 'preview' ? previewVideo.current : videoRef.current;
    if (!video || kind !== 'video') return;
    const start = snap.layout.trimStart ?? 0;
    const end = snap.layout.trimEnd ?? duration;
    const loop = () => {
      if (video.currentTime < start || video.currentTime >= end) video.currentTime = start;
    };
    video.addEventListener('timeupdate', loop);
    video.currentTime = start;
    void video.play().catch(() => undefined);
    return () => video.removeEventListener('timeupdate', loop);
  }, [kind, step, fileUrl, snap.layout.trimStart, snap.layout.trimEnd, duration]);

  // ---- choosing media ----
  async function chooseFile(next: 'photo' | 'video', chosen: File | undefined, options: { seconds?: number; mirror?: boolean; from?: 'camera' | 'gallery' } = {}) {
    setError(null);
    if (!chosen) return;
    if (next === 'photo' && !['image/jpeg', 'image/png', 'image/webp'].includes(chosen.type)) {
      setError('Choose a JPG, PNG or WebP photo.');
      return;
    }
    if (next === 'video') {
      if (!['video/mp4', 'video/webm'].includes(chosen.type)) {
        setError('Choose an MP4 or WebM video.');
        return;
      }
      if (chosen.size > MAX_VIDEO_BYTES) {
        setError('Videos can be up to 50 MB.');
        return;
      }
    }
    const url = URL.createObjectURL(chosen);
    let layout: StoryLayout = { ...EMPTY.layout };
    if (next === 'video') {
      try {
        // Recorded clips (WebM) often report no length, so use the time we measured while recording.
        const measured = await readVideoDuration(url).catch((problem) => {
          if (options.seconds) return 0;
          throw problem;
        });
        const seconds = measured > 0 ? measured : options.seconds ?? 0;
        setDuration(seconds);
        layout = { ...layout, trimStart: 0, trimEnd: Math.min(seconds || STORY_MAX_VIDEO_SECONDS, STORY_MAX_VIDEO_SECONDS), muted: false };
      } catch (problem) {
        URL.revokeObjectURL(url);
        setError(errorMessage(problem));
        return;
      }
    }
    setFileUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return url;
    });
    if (options.mirror) layout = { ...layout, mirror: true };
    setSource(options.from ?? 'gallery');
    setFile(chosen);
    setKind(next);
    setSnap({ ...EMPTY, layout });
    setPast([]);
    setFuture([]);
    setStep('edit');
  }

  function startText() {
    setSource('text');
    setKind('text');
    setFile(null);
    setSnap(EMPTY);
    setPast([]);
    setFuture([]);
    setStep('edit');
    panelBefore.current = EMPTY;
    const element: StoryElement = { id: uuid().slice(0, 8), type: 'text', text: '', color: '#FFFFFF', font: 'sans', size: 8, align: 'center', x: 0.5, y: 0.4, scale: 1, rotation: 0 };
    setSnap({ ...EMPTY, elements: [element] });
    setSelectedId(element.id);
    setPanel('text');
  }

  // ---- interactive stickers ----
  const field = (name: string) => fields[name] ?? '';
  const setField = (name: string, value: string) => setFields((current) => ({ ...current, [name]: value }));

  function openForm(next: Form) {
    setError(null);
    setFields(next === 'question' ? { question: 'Ask me anything' } : {});
    setForm(next);
  }

  function addInteractive() {
    setError(null);
    if (form === 'poll') {
      const question = field('question').trim();
      const a = field('a').trim();
      const b = field('b').trim();
      if (!question || !a || !b) return setError('Add a question and both answers.');
      if (question.length > 80 || a.length > 30 || b.length > 30) return setError('Keep the question under 80 characters and answers under 30.');
      addElement({ type: 'poll', question, options: [a, b] });
    } else if (form === 'question') {
      addElement({ type: 'question', question: field('question').trim().slice(0, 80) || 'Ask me anything' });
    } else if (form === 'countdown') {
      const title = field('title').trim();
      const ends = new Date(field('endsAt'));
      if (!title || !field('endsAt')) return setError('Add a name and an end time.');
      if (!(ends.getTime() > Date.now())) return setError('Pick a time in the future.');
      addElement({ type: 'countdown', title: title.slice(0, 40), endsAt: ends.toISOString() });
    } else if (form === 'hashtag') {
      const tag = field('tag').trim().replace(/^#/, '');
      if (!/^[\p{L}\p{N}_]{1,30}$/u.test(tag)) return setError('Use letters, numbers or _ (up to 30).');
      addElement({ type: 'hashtag', tag });
    } else if (form === 'link') {
      let url: URL;
      try {
        url = new URL(field('url').trim());
      } catch {
        return setError('Enter a full link, like https://example.com');
      }
      if (url.protocol !== 'https:') return setError('Only secure https:// links can be added.');
      addElement({ type: 'link', url: url.toString(), label: field('label').trim().slice(0, 40) || url.hostname });
    } else {
      return;
    }
    setForm(null);
    closePanelAfterAdd();
  }

  function addMention(person: ProfileSummary) {
    addElement({ type: 'mention', handle: person.handle });
    setForm(null);
    closePanelAfterAdd();
  }

  function closePanelAfterAdd() {
    panelBefore.current = null;
    setPanel(null);
  }

  function addSimple(partial: Omit<StoryElement, 'id' | 'x' | 'y' | 'scale' | 'rotation'>) {
    addElement(partial);
    closePanelAfterAdd();
  }

  // ---- share ----
  function storyElements() {
    return snap.elements.filter((element) => element.type !== 'text' || (element.text ?? '').trim());
  }

  function openSchedule() {
    if (busy) return;
    setError(null);
    if (kind === 'text' && !storyElements().length) {
      setError('Write something or add a sticker first.');
      return;
    }
    if (scheduleProblem(scheduleAt)) setScheduleAt(defaultScheduleTime());
    setSelectedId(null);
    setScheduling(true);
  }

  async function scheduleShare() {
    if (busy || !user) return;
    const problem = scheduleProblem(scheduleAt);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    try {
      let blob: Blob | null = file;
      if (kind === 'photo' && file) {
        setBusy('preparing');
        blob = await preparePhoto(file);
      }
      await scheduleStory(
        { userId: user.id, kind, file: blob, fileType: file?.type, background: snap.background, layout: snap.layout, elements: storyElements() },
        scheduleAt,
        (next) => setBusy(next),
      );
      toast(`Story scheduled for ${formatScheduleTimeInline(scheduleAt)}`);
      setScheduling(false);
      onClose();
    } catch (problem) {
      setError(errorMessage(problem, 'Your story couldn’t be scheduled. Try again.'));
      setBusy(null);
    }
  }

  async function share() {
    if (busy || !user) return;
    setError(null);
    const elements = storyElements();
    if (kind === 'text' && !elements.length) {
      setError('Write something or add a sticker first.');
      return;
    }
    try {
      let blob: Blob | null = file;
      if (kind === 'photo' && file) {
        setBusy('preparing');
        blob = await preparePhoto(file);
      }
      const story = await publishStory(
        { userId: user.id, kind, file: blob, fileType: file?.type, background: snap.background, layout: snap.layout, elements },
        (next) => setBusy(next),
      );
      toast('Added to your story');
      onPublished(story);
      onClose();
    } catch (problem) {
      setError(errorMessage(problem, 'Your story could not be shared. Try again.'));
      setBusy(null);
    }
  }

  /** Back to the camera, dropping the photo or video. */
  function retake() {
    if (busy) return;
    setFileUrl((url) => {
      if (url) URL.revokeObjectURL(url);
      return null;
    });
    setFile(null);
    setDuration(0);
    setSnap(EMPTY);
    setPast([]);
    setFuture([]);
    setSelectedId(null);
    setPanel(null);
    setError(null);
    setStep('choose');
  }

  function requestClose() {
    if (busy) return;
    if (file || snap.elements.some((element) => element.type !== 'text' || (element.text ?? '').trim())) setConfirmClose(true);
    else onClose();
  }

  // ---- keyboard ----
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      const typing = event.target instanceof HTMLElement && event.target.closest('input, textarea, select');
      if (event.key === 'Escape') {
        if (confirmClose) return;
        event.preventDefault();
        if (scheduling) {
          if (!busy) setScheduling(false);
          return;
        }
        if (panel) closePanel();
        else if (step === 'preview') setStep('edit');
        else requestClose();
        return;
      }
      if (typing || step !== 'edit') return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId) {
        event.preventDefault();
        removeSelected();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!open) return null;

  const canvasStory = { kind, mediaUrl: fileUrl, background: snap.background, layout: snap.layout, elements: snap.elements };
  const shareLabel = busy === 'uploading' ? 'Uploading…' : busy === 'saving' ? 'Posting…' : busy === 'preparing' ? 'Preparing…' : 'Share to Story';
  const toolButton = 'flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-[22px] text-white backdrop-blur transition hover:bg-black/65 disabled:opacity-35 aria-pressed:bg-white aria-pressed:text-black';
  const sheet = 'absolute inset-x-0 bottom-0 z-20 max-h-[62%] overflow-y-auto rounded-t-2xl bg-[#161616]/95 p-md text-white backdrop-blur';
  const chip = 'rounded-full border border-white/20 px-3 py-1.5 text-sm font-semibold transition hover:bg-white/10 aria-pressed:border-white aria-pressed:bg-white aria-pressed:text-black';
  const input = 'w-full rounded-lg border border-white/15 bg-white/10 px-3 py-2.5 text-[16px] text-white outline-none placeholder:text-white/40 focus:border-white/50';
  const label = 'mb-1 block text-sm font-semibold text-white/80';
  const errorLine = error && <p role="alert" className="rounded-lg bg-[#ff3b5c]/15 px-3 py-2 text-sm font-semibold text-[#ff8aa0]">{error}</p>;

  return (
    <div role="dialog" aria-modal="true" aria-label="Create a story" className="fixed inset-0 z-[70] flex flex-col bg-black text-white" style={{ paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
      {step === 'choose' && (
        <StoryCamera
          maxSeconds={STORY_MAX_VIDEO_SECONDS}
          maxVideoBytes={MAX_VIDEO_BYTES}
          error={error}
          onClose={onClose}
          onContinue={({ file: picked, kind: pickedKind, seconds, from }) => void chooseFile(pickedKind, picked, { seconds, from })}
          onText={startText}
        />
      )}

      {step === 'edit' && (
        <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden">
          <div className="absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 p-sm">
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={requestClose} aria-label="Close editor" className={toolButton}>
                <Icon name="close" />
              </button>
              {source !== 'text' && (
                <button type="button" onClick={retake} className="rounded-full bg-black/45 px-3 py-2.5 text-sm font-bold text-white backdrop-blur hover:bg-black/65">
                  {source === 'camera' ? 'Retake' : 'Back'}
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => openText()} aria-label="Add text" className={toolButton}><Icon name="text_fields" /></button>
              <button type="button" onClick={() => openPanel('stickers')} aria-label="Stickers" aria-pressed={panel === 'stickers'} className={toolButton}><Icon name="sticker" /></button>
              <button type="button" onClick={() => openPanel('emoji')} aria-label="Emoji" aria-pressed={panel === 'emoji'} className={toolButton}><Icon name="emoji" /></button>
              {kind !== 'text' && (
                <button type="button" onClick={() => openPanel('media')} aria-label="Adjust photo or video" aria-pressed={panel === 'media'} className={toolButton}><Icon name="tune" /></button>
              )}
              <button type="button" onClick={undo} disabled={!past.length} aria-label="Undo" className={toolButton}><Icon name="undo" /></button>
              <button type="button" onClick={redo} disabled={!future.length} aria-label="Redo" className={toolButton}><Icon name="redo" /></button>
            </div>
          </div>

          <div ref={canvasBox} className="relative aspect-[9/16] w-[min(100vw,calc((100dvh-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))*9/16))] max-w-[480px] overflow-hidden md:w-[min(100vw,calc((100dvh-2rem)*9/16))] md:rounded-2xl">
            <StoryCanvas
              story={canvasStory}
              mode="edit"
              selectedId={panel === 'media' ? null : selectedId}
              videoRef={videoRef}
              videoMuted
              onElementPointerDown={onElementPointerDown}
              onHandlePointerDown={onHandlePointerDown}
              onBackgroundPointerDown={onBackgroundPointerDown}
              onElementDoubleClick={(element) => element.type === 'text' && openText(element)}
              className="h-full w-full"
            />
          </div>

          {selected && !panel && (
            <div role="toolbar" aria-label="Selected item" className="absolute bottom-20 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/60 p-1.5 backdrop-blur">
              {selected.type === 'text' && (
                <button type="button" onClick={() => openText(selected)} aria-label="Edit text" className={toolButton}><Icon name="edit" /></button>
              )}
              <button type="button" onClick={() => moveLayer(1)} aria-label="Bring forward" className={toolButton}><Icon name="bring_forward" /></button>
              <button type="button" onClick={() => moveLayer(-1)} aria-label="Send backward" className={toolButton}><Icon name="send_backward" /></button>
              <button type="button" onClick={removeSelected} aria-label="Delete" className={toolButton}><Icon name="delete" /></button>
            </div>
          )}

          {!panel && (
            <div className="absolute inset-x-0 bottom-0 z-20 flex flex-col gap-2 p-sm">
              {errorLine}
              <div className="flex items-center justify-end gap-2">
                <button type="button" onClick={() => { setSelectedId(null); setStep('preview'); }} className="rounded-full bg-white/15 px-4 py-2.5 text-sm font-bold backdrop-blur hover:bg-white/25">
                  Preview
                </button>
                <button type="button" onClick={openSchedule} disabled={Boolean(busy)} aria-label="Schedule story" title="Schedule" className="flex h-[42px] w-[42px] items-center justify-center rounded-full bg-white/15 backdrop-blur hover:bg-white/25 disabled:opacity-60">
                  <Icon name="schedule" className="text-[20px]" />
                </button>
                <button type="button" onClick={share} disabled={Boolean(busy)} className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-black hover:bg-white/90 disabled:opacity-60">
                  {shareLabel}
                </button>
              </div>
            </div>
          )}

          {panel === 'text' && selected?.type === 'text' && (
            <div className={sheet}>
              <label htmlFor="story-text" className={label}>Story text</label>
              <textarea
                id="story-text"
                autoFocus
                rows={2}
                maxLength={300}
                value={selected.text ?? ''}
                onChange={(event) => updateElement(selected.id, { text: event.target.value })}
                placeholder="Start typing…"
                className={`${input} resize-none`}
              />
              <div className="mt-3 flex flex-wrap gap-1.5">
                {(Object.keys(FONTS) as (keyof typeof FONTS)[]).map((key) => (
                  <button key={key} type="button" aria-pressed={(selected.font ?? 'sans') === key} onClick={() => updateElement(selected.id, { font: key })} className={chip} style={{ fontFamily: FONTS[key].family, fontWeight: FONTS[key].weight }}>
                    {FONTS[key].label}
                  </button>
                ))}
              </div>
              <div className="mt-3 flex items-center gap-3">
                <label htmlFor="story-size" className="text-sm font-semibold text-white/80">Size</label>
                <input id="story-size" type="range" min={4} max={16} step={0.5} value={selected.size ?? 8} onChange={(event) => updateElement(selected.id, { size: Number(event.target.value) })} className="flex-1 accent-white" />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {(['left', 'center', 'right'] as const).map((align) => (
                  <button key={align} type="button" aria-label={`Align ${align}`} aria-pressed={(selected.align ?? 'center') === align} onClick={() => updateElement(selected.id, { align })} className={`${chip} text-[18px]`}>
                    <Icon name={`align_${align}`} />
                  </button>
                ))}
                <button type="button" aria-label="Text background" aria-pressed={Boolean(selected.boxed)} onClick={() => updateElement(selected.id, { boxed: !selected.boxed })} className={`${chip} font-black`}>
                  A
                </button>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {COLORS.map((color) => (
                  <button key={color} type="button" aria-label={`Text colour ${color}`} aria-pressed={(selected.color ?? '#FFFFFF') === color} onClick={() => updateElement(selected.id, { color })} className="h-8 w-8 rounded-full border-2 border-white/30 aria-pressed:border-white aria-pressed:ring-2 aria-pressed:ring-white/60" style={{ background: color }} />
                ))}
              </div>
              {kind === 'text' && (
                <div className="mt-3">
                  <p className={label}>Background</p>
                  <div className="flex flex-wrap gap-2">
                    {BACKGROUNDS.map((color) => (
                      <button key={color} type="button" aria-label={`Background ${color}`} aria-pressed={snap.background === color} onClick={() => setSnap((current) => ({ ...current, background: color }))} className="h-8 w-8 rounded-lg border-2 border-white/30 aria-pressed:border-white" style={{ background: color }} />
                    ))}
                  </div>
                </div>
              )}
              <button type="button" onClick={closePanel} className="mt-4 w-full rounded-full bg-white py-2.5 font-bold text-black">Done</button>
            </div>
          )}

          {panel === 'emoji' && (
            <div className={sheet}>
              <div className="mb-2 flex items-center justify-between">
                <p className="font-bold">Emoji</p>
                <button type="button" onClick={closePanel} aria-label="Close emoji" className="text-[22px]"><Icon name="close" /></button>
              </div>
              <div className="grid grid-cols-6 gap-1">
                {QUICK_EMOJIS.map((emoji) => (
                  <button key={emoji} type="button" aria-label={`Add ${emoji}`} onClick={() => addSimple({ type: 'emoji', emoji })} className="rounded-lg py-2 text-[30px] hover:bg-white/10">
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          )}

          {panel === 'stickers' && (
            <div className={sheet}>
              <div className="mb-3 flex items-center justify-between">
                <div role="tablist" aria-label="Sticker types" className="flex gap-1.5">
                  {([['emoji', 'Emoji'], ['decor', 'Decorative'], ['interactive', 'Interactive']] as const).map(([value, text]) => (
                    <button key={value} type="button" role="tab" aria-selected={stickerTab === value} aria-pressed={stickerTab === value} onClick={() => { setStickerTab(value); setForm(null); setError(null); }} className={chip}>
                      {text}
                    </button>
                  ))}
                </div>
                <button type="button" onClick={closePanel} aria-label="Close stickers" className="text-[22px]"><Icon name="close" /></button>
              </div>

              {stickerTab === 'emoji' && (
                <div className="grid grid-cols-5 gap-1">
                  {STICKER_EMOJIS.map((emoji) => (
                    <button key={emoji} type="button" aria-label={`Add ${emoji} sticker`} onClick={() => addSimple({ type: 'emoji', emoji })} className="rounded-lg py-2 text-[36px] hover:bg-white/10">
                      {emoji}
                    </button>
                  ))}
                </div>
              )}

              {stickerTab === 'decor' && (
                <div className="grid grid-cols-4 gap-2">
                  {Object.entries(DECOR).map(([key, decor]) => (
                    <button key={key} type="button" aria-label={`Add ${decor.label} sticker`} onClick={() => addSimple({ type: 'sticker', sticker: key })} className="flex aspect-square items-center justify-center rounded-xl bg-white/5 p-2 hover:bg-white/10 [&>svg]:h-auto [&>svg]:w-full">
                      {decor.svg}
                    </button>
                  ))}
                </div>
              )}

              {stickerTab === 'interactive' && !form && (
                <div>
                  <div className="grid grid-cols-3 gap-2">
                    {([
                      ['mention', 'Mention', 'mention'],
                      ['poll', 'Poll', 'add_poll'],
                      ['question', 'Questions', 'question'],
                      ['countdown', 'Countdown', 'countdown'],
                      ['hashtag', 'Hashtag', 'hashtag'],
                      ['link', 'Link', 'link'],
                    ] as const).map(([value, text, icon]) => (
                      <button key={value} type="button" onClick={() => openForm(value)} className="flex flex-col items-center gap-1 rounded-xl bg-white/10 px-2 py-3 text-sm font-bold hover:bg-white/15">
                        <Icon name={icon} className="text-[22px]" />
                        {text}
                      </button>
                    ))}
                  </div>
                  <p className="mt-3 text-xs text-white/50">Music needs a licensed music library, so it isn’t available yet.</p>
                </div>
              )}

              {stickerTab === 'interactive' && form && (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    addInteractive();
                  }}
                  className="flex flex-col gap-3"
                >
                  {form === 'mention' && (
                    <div>
                      <label htmlFor="sticker-mention" className={label}>Mention someone</label>
                      <input id="sticker-mention" autoFocus autoComplete="off" value={field('handle')} onChange={(event) => setField('handle', event.target.value)} placeholder="Search username" className={input} />
                      <ul className="mt-2 flex flex-col gap-1">
                        {people.map((person) => (
                          <li key={person.id}>
                            <button type="button" onClick={() => addMention(person)} className="flex w-full flex-col items-start rounded-lg px-2 py-1.5 text-left hover:bg-white/10">
                              <UserName user={person} className="font-bold" />
                              <span className="text-sm text-white/60">{person.displayName}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {form === 'poll' && (
                    <>
                      <div>
                        <label htmlFor="sticker-poll-q" className={label}>Poll question</label>
                        <input id="sticker-poll-q" autoFocus maxLength={80} value={field('question')} onChange={(event) => setField('question', event.target.value)} className={input} />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label htmlFor="sticker-poll-a" className={label}>Answer 1</label>
                          <input id="sticker-poll-a" maxLength={30} value={field('a')} onChange={(event) => setField('a', event.target.value)} placeholder="Yes" className={input} />
                        </div>
                        <div>
                          <label htmlFor="sticker-poll-b" className={label}>Answer 2</label>
                          <input id="sticker-poll-b" maxLength={30} value={field('b')} onChange={(event) => setField('b', event.target.value)} placeholder="No" className={input} />
                        </div>
                      </div>
                    </>
                  )}
                  {form === 'question' && (
                    <div>
                      <label htmlFor="sticker-question" className={label}>Question</label>
                      <input id="sticker-question" autoFocus maxLength={80} value={field('question')} onChange={(event) => setField('question', event.target.value)} className={input} />
                    </div>
                  )}
                  {form === 'countdown' && (
                    <>
                      <div>
                        <label htmlFor="sticker-countdown-title" className={label}>Event</label>
                        <input id="sticker-countdown-title" autoFocus maxLength={40} value={field('title')} onChange={(event) => setField('title', event.target.value)} placeholder="Party starts" className={input} />
                      </div>
                      <div>
                        <label htmlFor="sticker-countdown-end" className={label}>Ends on</label>
                        <input id="sticker-countdown-end" type="datetime-local" value={field('endsAt')} onChange={(event) => setField('endsAt', event.target.value)} className={`${input} [color-scheme:dark]`} />
                      </div>
                    </>
                  )}
                  {form === 'hashtag' && (
                    <div>
                      <label htmlFor="sticker-hashtag" className={label}>Hashtag</label>
                      <input id="sticker-hashtag" autoFocus maxLength={31} value={field('tag')} onChange={(event) => setField('tag', event.target.value)} placeholder="#weekend" className={input} />
                    </div>
                  )}
                  {form === 'link' && (
                    <>
                      <div>
                        <label htmlFor="sticker-link" className={label}>Link</label>
                        <input id="sticker-link" autoFocus type="url" inputMode="url" value={field('url')} onChange={(event) => setField('url', event.target.value)} placeholder="https://" className={input} />
                      </div>
                      <div>
                        <label htmlFor="sticker-link-label" className={label}>Label (optional)</label>
                        <input id="sticker-link-label" maxLength={40} value={field('label')} onChange={(event) => setField('label', event.target.value)} className={input} />
                      </div>
                    </>
                  )}
                  {errorLine}
                  <div className="flex gap-2">
                    <button type="button" onClick={() => { setForm(null); setError(null); }} className="flex-1 rounded-full bg-white/15 py-2.5 font-bold hover:bg-white/25">Back</button>
                    {form !== 'mention' && <button type="submit" className="flex-1 rounded-full bg-white py-2.5 font-bold text-black">Add sticker</button>}
                  </div>
                </form>
              )}
            </div>
          )}

          {panel === 'media' && (
            <div className={sheet}>
              <p className="mb-2 text-sm text-white/60">Drag the picture to move it.</p>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" aria-pressed={snap.layout.fit !== 'fit'} onClick={() => setSnap((current) => ({ ...current, layout: { ...current.layout, fit: 'fill' } }))} className={chip}>Fill</button>
                <button type="button" aria-pressed={snap.layout.fit === 'fit'} onClick={() => setSnap((current) => ({ ...current, layout: { ...current.layout, fit: 'fit' } }))} className={chip}>Fit</button>
                <button type="button" onClick={() => setSnap((current) => ({ ...current, layout: { ...current.layout, fit: 'fill', zoom: 1, offsetX: 0, offsetY: 0 } }))} className={chip}>Reset</button>
              </div>
              <div className="mt-3 flex items-center gap-3">
                <label htmlFor="zoom" className="text-sm font-semibold text-white/80">Zoom</label>
                <input id="zoom" type="range" min={1} max={3} step={0.05} value={snap.layout.zoom ?? 1} onChange={(event) => setSnap((current) => ({ ...current, layout: { ...current.layout, zoom: Number(event.target.value) } }))} className="flex-1 accent-white" />
              </div>
              {kind === 'video' && duration > 0 && (
                <div className="mt-3 flex flex-col gap-2">
                  <div className="flex items-center gap-3">
                    <label htmlFor="trim-start" className="w-10 text-sm font-semibold text-white/80">Start</label>
                    <input
                      id="trim-start"
                      type="range"
                      min={0}
                      max={Math.max(0, duration - 1)}
                      step={0.1}
                      value={snap.layout.trimStart ?? 0}
                      onChange={(event) => {
                        const start = Number(event.target.value);
                        setSnap((current) => {
                          const end = current.layout.trimEnd ?? duration;
                          return { ...current, layout: { ...current.layout, trimStart: start, trimEnd: clamp(end, start + 1, Math.min(duration, start + STORY_MAX_VIDEO_SECONDS)) } };
                        });
                      }}
                      className="flex-1 accent-white"
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <label htmlFor="trim-end" className="w-10 text-sm font-semibold text-white/80">End</label>
                    <input
                      id="trim-end"
                      type="range"
                      min={1}
                      max={duration}
                      step={0.1}
                      value={snap.layout.trimEnd ?? duration}
                      onChange={(event) => {
                        const end = Number(event.target.value);
                        setSnap((current) => {
                          const start = current.layout.trimStart ?? 0;
                          return { ...current, layout: { ...current.layout, trimEnd: end, trimStart: clamp(start, Math.max(0, end - STORY_MAX_VIDEO_SECONDS), end - 1) } };
                        });
                      }}
                      className="flex-1 accent-white"
                    />
                  </div>
                  <p className="text-sm text-white/60">
                    Shows {Math.round((snap.layout.trimEnd ?? duration) - (snap.layout.trimStart ?? 0))}s of {Math.round(duration)}s
                  </p>
                  <button type="button" aria-pressed={!snap.layout.muted} onClick={() => setSnap((current) => ({ ...current, layout: { ...current.layout, muted: !current.layout.muted } }))} className={`${chip} self-start`}>
                    <span className="inline-flex items-center gap-1.5">
                      <Icon name={snap.layout.muted ? 'volume_off' : 'volume_up'} />
                      {snap.layout.muted ? 'Original sound off' : 'Original sound on'}
                    </span>
                  </button>
                </div>
              )}
              <button type="button" onClick={closePanel} className="mt-4 w-full rounded-full bg-white py-2.5 font-bold text-black">Done</button>
            </div>
          )}
        </div>
      )}

      {step === 'preview' && (
        <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden">
          <div className="relative aspect-[9/16] w-[min(100vw,calc((100dvh-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))*9/16))] max-w-[480px] overflow-hidden md:w-[min(100vw,calc((100dvh-2rem)*9/16))] md:rounded-2xl">
            <StoryCanvas story={canvasStory} mode="view" videoRef={previewVideo} videoMuted={snap.layout.muted ?? false} className="h-full w-full" />
          </div>
          <div className="absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2 bg-gradient-to-t from-black/50 to-transparent p-sm pt-lg">
            {errorLine}
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setStep('edit')} disabled={Boolean(busy)} className="min-h-[44px] rounded-full bg-white/15 px-4 text-sm font-bold backdrop-blur hover:bg-white/25">
                Back to edit
              </button>
              <button type="button" onClick={openSchedule} disabled={Boolean(busy)} aria-label="Schedule story" title="Schedule" className="flex h-[44px] w-[44px] items-center justify-center rounded-full bg-white/15 backdrop-blur hover:bg-white/25 disabled:opacity-60">
                <Icon name="schedule" className="text-[20px]" />
              </button>
              <button type="button" onClick={share} disabled={Boolean(busy)} className="min-h-[44px] rounded-full bg-white px-5 text-sm font-bold text-black disabled:opacity-60">
                {shareLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {scheduling && (
        <div className="absolute inset-0 z-40 flex items-end justify-center bg-black/55 backdrop-blur-[2px] md:items-center" role="dialog" aria-modal="true" aria-labelledby="schedule-story-title">
          <button type="button" aria-label="Close" className="absolute inset-0 cursor-default" onClick={() => !busy && setScheduling(false)} />
          <div className="relative w-full max-w-[440px] animate-sheet-in rounded-t-[20px] bg-[#1C1C1E] p-md pb-[max(1rem,env(safe-area-inset-bottom))] text-white shadow-2xl md:rounded-[20px] md:animate-surface-in">
            <span aria-hidden="true" className="mx-auto mb-sm block h-[5px] w-9 rounded-full bg-white/30 md:hidden" />
            <div className="mb-md flex items-center justify-between gap-sm">
              <button type="button" onClick={() => setScheduling(false)} disabled={Boolean(busy)} className="min-h-[44px] px-1 text-[17px] text-[#0A84FF] disabled:opacity-50">
                Cancel
              </button>
              <h2 id="schedule-story-title" className="text-[17px] font-semibold">Schedule story</h2>
              <button type="button" onClick={scheduleShare} disabled={Boolean(busy) || Boolean(scheduleProblem(scheduleAt))} className="min-h-[44px] px-1 text-[17px] font-semibold text-[#0A84FF] disabled:opacity-40">
                {busy ? (busy === 'uploading' ? 'Uploading…' : 'Saving…') : 'Schedule'}
              </button>
            </div>
            <ScheduleControl dark value={scheduleAt} onChange={setScheduleAt} disabled={Boolean(busy)} label="Share to your story" showLink={false} />
            {error && <p role="alert" className="mt-sm rounded-lg bg-[#ff3b5c]/15 px-3 py-2 text-sm font-semibold text-[#ff8aa0]">{error}</p>}
            <p className="mt-sm px-sm text-[13px] leading-snug text-white/60">Your story goes live at this time and stays up for 24 hours from then.</p>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmClose}
        title="Discard this story?"
        message="Your edits will be lost."
        confirmLabel="Discard"
        danger
        onConfirm={() => {
          setConfirmClose(false);
          onClose();
        }}
        onClose={() => setConfirmClose(false)}
      />
    </div>
  );
}
