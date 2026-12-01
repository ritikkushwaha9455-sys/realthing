import { useEffect, useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { UPLOAD_RULES, acceptFor, fileProblem, type UploadKind } from '../../lib/media';
import { createPost } from '../../services/posts';
import type { Post, PostType } from '../../types/models';
import { FormAlert } from '../auth/FormAlert';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';

const TYPES: { value: PostType; label: string }[] = [
  { value: 'thought', label: 'Thought' },
  { value: 'photo', label: 'Photo moment' },
  { value: 'reel', label: 'Reel' },
  { value: 'song', label: 'Song' },
  { value: 'poll', label: 'Poll' },
];

const MAIN_FILE: Partial<Record<PostType, UploadKind>> = { photo: 'image', reel: 'video', song: 'audio' };
const BODY_LIMIT = 500;
const POLL_QUESTION_LIMIT = 200;
const MAX_POLL_OPTIONS = 4;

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

export function Composer({ open, onClose, onCreated }: ComposerProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const ids = useId();

  const [type, setType] = useState<PostType>('thought');
  const [body, setBody] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [cover, setCover] = useState<File | null>(null);
  const [songTitle, setSongTitle] = useState('');
  const [songArtist, setSongArtist] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const filePreview = usePreviewUrl(type === 'song' ? null : file);
  const coverPreview = usePreviewUrl(cover);
  const fileKind = MAIN_FILE[type];

  function reset() {
    setType('thought');
    setBody('');
    setFile(null);
    setCover(null);
    setSongTitle('');
    setSongArtist('');
    setOptions(['', '']);
    setError(null);
  }

  useEffect(() => {
    if (open) reset();
  }, [open]);

  function changeType(next: PostType) {
    setType(next);
    setFile(null);
    setCover(null);
    setError(null);
  }

  function pickFile(kind: UploadKind, picked: File | null, apply: (file: File | null) => void) {
    const problem = fileProblem(kind, picked);
    if (problem) {
      setError(problem);
      apply(null);
      return;
    }
    setError(null);
    apply(picked);
    if (kind === 'audio' && picked && !songTitle) setSongTitle(picked.name.replace(/\.mp3$/i, '').slice(0, 100));
  }

  function validate(): string | null {
    const text = body.trim();
    if (type === 'poll') {
      if (!text) return 'Write the question for your poll.';
      const filled = options.map((option) => option.trim());
      if (filled.some((option) => !option)) return 'Fill in every poll option, or remove the empty ones.';
      if (new Set(filled.map((option) => option.toLowerCase())).size !== filled.length) return 'Each poll option needs to be different.';
      return null;
    }
    if (fileKind && !file) return type === 'song' ? 'Choose an MP3 file to share.' : `Choose a ${type === 'reel' ? 'video' : 'photo'} to share.`;
    if (type === 'song' && !songTitle.trim()) return 'Add the song title.';
    // Captions are optional for photos, reels and songs; a thought needs words.
    if (type === 'thought' && !text) return 'Write something to share.';
    return null;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!user) return;
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const post = await createPost({
        userId: user.id,
        type,
        body: body.trim(),
        file,
        cover,
        songTitle,
        songArtist,
        options: options.map((option) => option.trim()),
      });
      onCreated(post);
      onClose();
      toast('Posted to your feed');
    } catch (failure) {
      setError(errorMessage(failure, 'Your post didn’t go through. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  const limit = type === 'poll' ? POLL_QUESTION_LIMIT : BODY_LIMIT;
  const placeholder =
    type === 'thought'
      ? 'What’s actually on your mind right now?'
      : type === 'poll'
        ? 'Ask your people something…'
        : 'Add a caption (optional)…';

  return (
    <Modal open={open} onClose={onClose} title="Share a real moment" locked={busy}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-md">
        <fieldset className="flex flex-wrap items-center gap-x-md gap-y-sm" disabled={busy}>
          <legend className="sr-only">What are you sharing?</legend>
          {TYPES.map((option) => (
            <label key={option.value} className="inline-flex cursor-pointer items-center gap-xs font-label text-label-lg">
              <input
                type="radio"
                name="post-type"
                value={option.value}
                checked={type === option.value}
                onChange={() => changeType(option.value)}
                className="text-primary focus:ring-primary"
              />
              {option.label}
            </label>
          ))}
        </fieldset>

        <div className="field">
          <label htmlFor={`${ids}-body`} className={type === 'poll' ? 'field-label' : 'sr-only'}>
            {type === 'poll' ? 'Question' : type === 'thought' ? 'Your thought' : 'Caption'}
          </label>
          <textarea
            id={`${ids}-body`}
            rows={type === 'thought' ? 4 : 3}
            maxLength={limit}
            value={body}
            disabled={busy}
            onChange={(event) => setBody(event.target.value)}
            placeholder={placeholder}
            className="input resize-y bg-surface-secondary p-md focus:bg-surface"
          />
          <p className="text-right font-body text-body-sm tabular-nums text-on-surface-variant">
            {body.length}/{limit}
          </p>
        </div>

        {fileKind && (
          <div className="field">
            <label htmlFor={`${ids}-file`} className="field-label">
              {type === 'song' ? 'MP3 file' : type === 'reel' ? 'Video' : 'Photo'}
            </label>
            <input
              id={`${ids}-file`}
              key={`${type}-file`}
              type="file"
              accept={acceptFor(fileKind)}
              disabled={busy}
              onChange={(event) => pickFile(fileKind, event.target.files?.[0] ?? null, setFile)}
              aria-describedby={`${ids}-file-hint`}
              className="block w-full font-body text-body-sm text-on-surface-variant file:mr-md file:cursor-pointer file:rounded-full file:border-0 file:bg-surface-secondary file:px-md file:py-2 file:font-label file:text-label-lg file:text-on-surface hover:file:bg-outline-variant/50"
            />
            <p id={`${ids}-file-hint`} className="field-hint">
              {UPLOAD_RULES[fileKind].hint}
            </p>
            {filePreview && type === 'photo' && (
              <img src={filePreview} alt="Preview of your photo" className="max-h-64 w-full rounded-md border border-outline-variant object-cover" />
            )}
            {filePreview && type === 'reel' && (
              <video src={filePreview} controls muted playsInline className="max-h-64 w-full rounded-md bg-primary object-contain" />
            )}
            {type === 'song' && file && (
              <p className="inline-flex items-center gap-xs font-body text-body-sm text-on-surface">
                <Icon name="music_note" className="text-[16px]" />
                {file.name}
              </p>
            )}
          </div>
        )}

        {type === 'song' && (
          <>
            <div className="grid grid-cols-1 gap-sm sm:grid-cols-2">
              <div className="field">
                <label htmlFor={`${ids}-title`} className="field-label">
                  Song title
                </label>
                <input
                  id={`${ids}-title`}
                  value={songTitle}
                  maxLength={100}
                  disabled={busy}
                  onChange={(event) => setSongTitle(event.target.value)}
                  placeholder="Late Night Vinyl"
                  className="input"
                />
              </div>
              <div className="field">
                <label htmlFor={`${ids}-artist`} className="field-label">
                  Artist <span className="font-body text-body-sm text-on-surface-variant">(optional)</span>
                </label>
                <input
                  id={`${ids}-artist`}
                  value={songArtist}
                  maxLength={100}
                  disabled={busy}
                  onChange={(event) => setSongArtist(event.target.value)}
                  placeholder="Analog Dreams"
                  className="input"
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor={`${ids}-cover`} className="field-label">
                Cover image <span className="font-body text-body-sm text-on-surface-variant">(optional)</span>
              </label>
              <input
                id={`${ids}-cover`}
                type="file"
                accept={acceptFor('image')}
                disabled={busy}
                onChange={(event) => pickFile('image', event.target.files?.[0] ?? null, setCover)}
                className="block w-full font-body text-body-sm text-on-surface-variant file:mr-md file:cursor-pointer file:rounded-full file:border-0 file:bg-surface-secondary file:px-md file:py-2 file:font-label file:text-label-lg file:text-on-surface hover:file:bg-outline-variant/50"
              />
              {coverPreview && <img src={coverPreview} alt="Cover preview" className="h-16 w-16 rounded-sm object-cover" />}
            </div>
            <p className="rounded bg-surface-secondary px-md py-sm font-body text-body-sm text-on-surface-variant">
              Only share music you made or have the rights to share. See the{' '}
              <Link to="/guidelines" className="link-accent" onClick={onClose}>
                community guidelines
              </Link>
              .
            </p>
          </>
        )}

        {type === 'poll' && (
          <fieldset className="flex flex-col gap-sm" disabled={busy}>
            <legend className="field-label mb-xs">Options</legend>
            {options.map((option, index) => (
              <div key={index} className="flex items-center gap-sm">
                <label htmlFor={`${ids}-option-${index}`} className="sr-only">
                  Option {index + 1}
                </label>
                <input
                  id={`${ids}-option-${index}`}
                  value={option}
                  maxLength={80}
                  onChange={(event) => setOptions((list) => list.map((item, i) => (i === index ? event.target.value : item)))}
                  placeholder={`Option ${index + 1}`}
                  className="input"
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setOptions((list) => list.filter((_, i) => i !== index))}
                    aria-label={`Remove option ${index + 1}`}
                    className="icon-btn shrink-0"
                  >
                    <Icon name="close" className="text-[18px]" />
                  </button>
                )}
              </div>
            ))}
            {options.length < MAX_POLL_OPTIONS && (
              <button type="button" onClick={() => setOptions((list) => [...list, ''])} className="pill-outline w-fit">
                <Icon name="add" className="text-[16px]" />
                Add option
              </button>
            )}
          </fieldset>
        )}

        <FormAlert message={error} />

        <div className="flex items-center justify-end gap-sm">
          <button type="button" onClick={onClose} disabled={busy} className="btn-secondary px-md py-2.5">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="btn-primary py-2.5">
            {busy ? (fileKind ? 'Uploading…' : 'Posting…') : 'Post to feed'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
