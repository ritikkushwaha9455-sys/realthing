import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { UPLOAD_RULES, acceptFor, fileProblem, inspectVideo, type UploadKind } from '../../lib/media';
import { createPost } from '../../services/posts';
import { defaultScheduleTime, formatScheduleTimeInline, schedulePost, scheduleProblem } from '../../services/scheduled';
import type { Post, PostType } from '../../types/models';
import { FormAlert } from '../auth/FormAlert';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { ScheduleControl } from './ScheduleControl';

const LIMIT = 500;
const MAX_POLL_OPTIONS = 4;

type Attachment = { kind: 'image' | 'video' | 'audio'; file: File } | null;

interface ComposerProps {
  open: boolean;
  onClose: () => void;
  onCreated: (post: Post) => void;
}

function usePreviewUrl(file: File | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) {
      setUrl(null);
      return;
    }
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}

/** "Share a real moment": write first, then optionally add a photo, video, song or poll. */
export function Composer({ open, onClose, onCreated }: ComposerProps) {
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const ids = useId();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const fileInputs = {
    image: useRef<HTMLInputElement>(null),
    video: useRef<HTMLInputElement>(null),
    audio: useRef<HTMLInputElement>(null),
  };
  const coverInput = useRef<HTMLInputElement>(null);

  const [body, setBody] = useState('');
  const [attachment, setAttachment] = useState<Attachment>(null);
  const [cover, setCover] = useState<File | null>(null);
  const [songTitle, setSongTitle] = useState('');
  const [songArtist, setSongArtist] = useState('');
  const [pollOptions, setPollOptions] = useState<string[] | null>(null);
  const [poster, setPoster] = useState<Blob | null>(null);
  const [checkingVideo, setCheckingVideo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scheduleOn, setScheduleOn] = useState(false);
  const [scheduleAt, setScheduleAt] = useState<Date>(() => defaultScheduleTime());

  const preview = usePreviewUrl(attachment && attachment.kind !== 'audio' ? attachment.file : null);
  const coverPreview = usePreviewUrl(cover);

  useEffect(() => {
    if (!open) return;
    setBody('');
    setAttachment(null);
    setCover(null);
    setSongTitle('');
    setSongArtist('');
    setPollOptions(null);
    setPoster(null);
    setError(null);
    setScheduleOn(false);
    setScheduleAt(defaultScheduleTime());
    requestAnimationFrame(() => textRef.current?.focus());
  }, [open]);

  const type: PostType = pollOptions
    ? 'poll'
    : attachment?.kind === 'image'
      ? 'photo'
      : attachment?.kind === 'video'
        ? 'reel'
        : attachment?.kind === 'audio'
          ? 'song'
          : 'thought';

  async function pick(kind: 'image' | 'video' | 'audio', file: File | null) {
    if (!file) return;
    const problem = fileProblem(kind, file);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setPollOptions(null);
    setPoster(null);
    if (kind === 'video') {
      // Check length and size, and grab a poster frame, before it can be posted.
      setCheckingVideo(true);
      const check = await inspectVideo(file);
      setCheckingVideo(false);
      if (check.problem) {
        setError(check.problem);
        return;
      }
      setPoster(check.poster);
    }
    setAttachment({ kind, file });
    if (kind === 'audio' && !songTitle) setSongTitle(file.name.replace(/\.mp3$/i, '').slice(0, 100));
  }

  function pickCover(file: File | null) {
    if (!file) return;
    const problem = fileProblem('image', file);
    if (problem) return setError(problem);
    setError(null);
    setCover(file);
  }

  function removeAttachment() {
    setAttachment(null);
    setPoster(null);
    setCover(null);
    setSongTitle('');
    setSongArtist('');
  }

  function togglePoll() {
    if (pollOptions) {
      setPollOptions(null);
      return;
    }
    removeAttachment();
    setPollOptions(['', '']);
    setError(null);
  }

  function validate(): string | null {
    const text = body.trim();
    if (type === 'thought' && !text) return 'Write something, or add a photo or video.';
    if (type === 'poll') {
      if (!text) return 'Write your poll question in the box above.';
      const options = (pollOptions ?? []).map((option) => option.trim());
      if (options.some((option) => !option)) return 'Fill in every poll option, or remove the empty ones.';
      if (new Set(options.map((option) => option.toLowerCase())).size !== options.length) return 'Each poll option needs to be different.';
    }
    if (type === 'song' && !songTitle.trim()) return 'Add the song title.';
    if (scheduleOn) return scheduleProblem(scheduleAt);
    return null;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!user || busy) return; // busy guard prevents double posting
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    const input = {
      userId: user.id,
      type,
      body: body.trim(),
      file: attachment?.file ?? null,
      cover,
      poster: type === 'reel' ? poster : null,
      songTitle,
      songArtist,
      options: (pollOptions ?? []).map((option) => option.trim()),
    };
    try {
      if (scheduleOn) {
        await schedulePost(input, scheduleAt);
        onClose();
        toast(`${type === 'reel' ? 'Reel' : 'Post'} scheduled for ${formatScheduleTimeInline(scheduleAt)}`);
        return;
      }
      const post = await createPost(input);
      onCreated(post);
      onClose();
      toast('Posted');
    } catch (failure) {
      setError(errorMessage(failure, scheduleOn ? 'It couldn’t be scheduled. Try again.' : 'Your post didn’t go through. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  const canPost = !busy && !checkingVideo && (type !== 'thought' || body.trim().length > 0);
  const toolButton =
    'inline-flex h-9 w-9 items-center justify-center rounded-full text-on-surface-variant transition-colors duration-state-change hover:bg-surface-secondary hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40 aria-pressed:bg-surface-secondary aria-pressed:text-on-surface';

  return (
    <Modal open={open} onClose={onClose} title="Share a real moment" locked={busy}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-md">
        <div className="flex items-start gap-sm">
          {profile && <Avatar name={profile.displayName} url={profile.avatarUrl} className="h-10 w-10" />}
          <div className="min-w-0 flex-1">
            <label htmlFor={`${ids}-body`} className="sr-only">
              {type === 'poll' ? 'Poll question' : 'What’s on your mind'}
            </label>
            <textarea
              id={`${ids}-body`}
              ref={textRef}
              rows={4}
              maxLength={LIMIT}
              value={body}
              disabled={busy}
              onChange={(event) => setBody(event.target.value)}
              placeholder="What’s actually on your mind right now?"
              className="block w-full resize-none border-0 bg-transparent p-0 py-2 font-body text-body-lg text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-0"
            />
          </div>
        </div>

        {/* Photo / video preview */}
        {attachment && attachment.kind !== 'audio' && preview && (
          <div className="relative overflow-hidden rounded-md border border-outline-variant bg-black">
            {attachment.kind === 'image' ? (
              <img src={preview} alt="Preview of your photo" className="max-h-72 w-full object-contain" />
            ) : (
              <video src={preview} controls muted playsInline className="max-h-72 w-full object-contain" />
            )}
            <button
              type="button"
              onClick={removeAttachment}
              disabled={busy}
              aria-label={attachment.kind === 'image' ? 'Remove photo' : 'Remove video'}
              className="absolute right-2 top-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Icon name="close" className="text-[18px]" />
            </button>
          </div>
        )}

        {/* Song details */}
        {attachment?.kind === 'audio' && (
          <div className="flex flex-col gap-sm rounded-md border border-outline-variant p-md">
            <div className="flex items-center gap-sm">
              <button
                type="button"
                onClick={() => coverInput.current?.click()}
                disabled={busy}
                aria-label={cover ? 'Change cover image' : 'Add cover image (optional)'}
                className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-sm bg-surface-secondary text-on-surface-variant hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {coverPreview ? <img src={coverPreview} alt="" className="h-full w-full object-cover" /> : <Icon name="add_photo" className="text-[20px]" />}
              </button>
              <p className="min-w-0 flex-1 truncate font-body text-body-sm text-on-surface-variant">
                <Icon name="music_note" className="mr-1 text-[14px]" />
                {attachment.file.name}
              </p>
              <button type="button" onClick={removeAttachment} disabled={busy} aria-label="Remove song" className={toolButton}>
                <Icon name="close" className="text-[18px]" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-sm sm:grid-cols-2">
              <div className="field">
                <label htmlFor={`${ids}-title`} className="field-label">
                  Song title
                </label>
                <input id={`${ids}-title`} value={songTitle} maxLength={100} disabled={busy} onChange={(e) => setSongTitle(e.target.value)} className="input py-2" />
              </div>
              <div className="field">
                <label htmlFor={`${ids}-artist`} className="field-label">
                  Artist <span className="font-body text-body-sm text-on-surface-variant">(optional)</span>
                </label>
                <input id={`${ids}-artist`} value={songArtist} maxLength={100} disabled={busy} onChange={(e) => setSongArtist(e.target.value)} className="input py-2" />
              </div>
            </div>
            <p className="font-body text-body-sm text-on-surface-variant">
              Only share music you made or have the rights to share.{' '}
              <Link to="/guidelines" onClick={onClose} className="link-accent">
                Guidelines
              </Link>
            </p>
          </div>
        )}

        {/* Poll options */}
        {pollOptions && (
          <fieldset className="flex flex-col gap-sm rounded-md border border-outline-variant p-md" disabled={busy}>
            <legend className="px-xs font-label text-label-md text-on-surface-variant">Poll options</legend>
            {pollOptions.map((option, index) => (
              <div key={index} className="flex items-center gap-sm">
                <label htmlFor={`${ids}-option-${index}`} className="sr-only">
                  Option {index + 1}
                </label>
                <input
                  id={`${ids}-option-${index}`}
                  value={option}
                  maxLength={80}
                  onChange={(event) => setPollOptions((list) => (list ?? []).map((item, i) => (i === index ? event.target.value : item)))}
                  placeholder={`Option ${index + 1}`}
                  className="input py-2"
                />
                {pollOptions.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setPollOptions((list) => (list ?? []).filter((_, i) => i !== index))}
                    aria-label={`Remove option ${index + 1}`}
                    className={toolButton}
                  >
                    <Icon name="close" className="text-[18px]" />
                  </button>
                )}
              </div>
            ))}
            {pollOptions.length < MAX_POLL_OPTIONS && (
              <button type="button" onClick={() => setPollOptions((list) => [...(list ?? []), ''])} className="pill-outline w-fit py-1.5">
                <Icon name="add" className="text-[16px]" />
                Add option
              </button>
            )}
          </fieldset>
        )}

        {checkingVideo && (
          <p role="status" className="font-body text-body-sm text-on-surface-variant">
            Checking your video…
          </p>
        )}
        <FormAlert message={error} />

        {/* Toolbar + counter */}
        <div className="flex items-center justify-between gap-sm border-t border-outline-variant pt-sm">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => fileInputs.image.current?.click()}
              disabled={busy}
              aria-pressed={attachment?.kind === 'image'}
              aria-label="Add a photo"
              title={`Photo · ${UPLOAD_RULES.image.hint}`}
              className={toolButton}
            >
              <Icon name="add_photo" className="text-[22px]" />
            </button>
            <button
              type="button"
              onClick={() => fileInputs.video.current?.click()}
              disabled={busy}
              aria-pressed={attachment?.kind === 'video'}
              aria-label="Add a video"
              title={`Video · ${UPLOAD_RULES.video.hint}`}
              className={toolButton}
            >
              <Icon name="add_video" className="text-[22px]" />
            </button>
            <button
              type="button"
              onClick={() => fileInputs.audio.current?.click()}
              disabled={busy}
              aria-pressed={attachment?.kind === 'audio'}
              aria-label="Add a song"
              title={`Song · ${UPLOAD_RULES.audio.hint}`}
              className={toolButton}
            >
              <Icon name="add_song" className="text-[22px]" />
            </button>
            <button type="button" onClick={togglePoll} disabled={busy} aria-pressed={Boolean(pollOptions)} aria-label="Add a poll" title="Poll" className={toolButton}>
              <Icon name="add_poll" className="text-[22px]" />
            </button>
          </div>
          <span className={`font-body text-body-sm tabular-nums ${body.length > LIMIT - 50 ? 'text-error' : 'text-on-surface-variant'}`}>
            {body.length}/{LIMIT}
          </span>
        </div>

        {(['image', 'video', 'audio'] as const).map((kind) => (
          <input
            key={kind}
            ref={fileInputs[kind]}
            type="file"
            accept={acceptFor(kind as UploadKind)}
            className="hidden"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              void pick(kind, event.target.files?.[0] ?? null);
              event.target.value = '';
            }}
          />
        ))}
        <input
          ref={coverInput}
          type="file"
          accept={acceptFor('image')}
          className="hidden"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            pickCover(event.target.files?.[0] ?? null);
            event.target.value = '';
          }}
        />

        <ScheduleControl
          enabled={scheduleOn}
          onEnabledChange={(on) => {
            setScheduleOn(on);
            setError(null);
            if (on && scheduleProblem(scheduleAt)) setScheduleAt(defaultScheduleTime());
          }}
          value={scheduleAt}
          onChange={setScheduleAt}
          disabled={busy}
          label={type === 'reel' ? 'Schedule this reel' : 'Schedule this post'}
          onLink={onClose}
        />

        <div className="flex items-center justify-end gap-sm">
          <button type="button" onClick={onClose} disabled={busy} className="btn-secondary px-md py-2.5">
            Cancel
          </button>
          <button type="submit" disabled={!canPost || (scheduleOn && Boolean(scheduleProblem(scheduleAt)))} className="btn-primary min-w-[6rem] py-2.5">
            {scheduleOn && <Icon name="schedule" className="text-[18px]" />}
            {busy ? (attachment ? 'Uploading…' : scheduleOn ? 'Scheduling…' : 'Posting…') : scheduleOn ? 'Schedule' : 'Post'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
