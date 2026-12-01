import { useEffect, useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useMessages } from '../../context/MessagesContext';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { chatError, startConversation } from '../../services/messages';
import { searchProfiles } from '../../services/profiles';
import type { ProfileSummary } from '../../types/models';
import { Avatar } from '../ui/Avatar';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { VerifiedBadge } from '../ui/VerifiedBadge';

/** Pick someone to message: opens your existing chat with them, or starts a new one. */
export function NewMessageModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useAuth();
  const { refresh } = useMessages();
  const navigate = useNavigate();
  const ids = useId();
  const [input, setInput] = useState('');
  const query = useDebouncedValue(input.trim(), 250);
  const [results, setResults] = useState<ProfileSummary[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready'>('idle');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setInput('');
      setResults([]);
      setError(null);
    }
  }, [open]);

  useEffect(() => {
    if (!query) {
      setResults([]);
      setStatus('idle');
      return;
    }
    let active = true;
    setStatus('loading');
    searchProfiles(query, 15)
      .then((list) => active && (setResults(list.filter((person) => person.id !== user?.id)), setStatus('ready')))
      .catch(() => active && setStatus('ready'));
    return () => {
      active = false;
    };
  }, [query, user?.id]);

  async function choose(person: ProfileSummary) {
    setBusyId(person.id);
    setError(null);
    try {
      const id = await startConversation(person.id);
      refresh();
      onClose();
      navigate(`/messages/${id}`);
    } catch (failure) {
      setError(chatError(failure, 'That chat couldn’t be opened.'));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="New message">
      <div className="flex flex-col gap-md">
        <div className="relative flex items-center">
          <label htmlFor={`${ids}-to`} className="sr-only">
            Search people
          </label>
          <Icon name="search" className="input-icon" />
          <input
            id={`${ids}-to`}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Search by name or @handle"
            autoComplete="off"
            autoFocus
            className="input rounded-full bg-surface-secondary py-2.5 pl-10 focus:bg-surface"
          />
        </div>
        {error && (
          <p role="alert" className="font-body text-body-md text-error">
            {error}
          </p>
        )}
        <div className="min-h-[8rem]">
          {status === 'idle' && <p className="py-lg text-center font-body text-body-md text-on-surface-variant">Type a name to find someone.</p>}
          {status === 'loading' && <p className="py-lg text-center font-body text-body-md text-on-surface-variant">Searching…</p>}
          {status === 'ready' && results.length === 0 && <p className="py-lg text-center font-body text-body-md text-on-surface-variant">No one matches “{query}”.</p>}
          {results.length > 0 && (
            <ul className="-mx-sm flex flex-col">
              {results.map((person) => (
                <li key={person.id}>
                  <button
                    type="button"
                    onClick={() => choose(person)}
                    disabled={busyId !== null}
                    className="flex w-full items-center gap-sm rounded-md px-sm py-2 text-left hover:bg-surface-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
                  >
                    <Avatar name={person.displayName} url={person.avatarUrl} className="h-11 w-11" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1 font-label text-label-lg text-on-surface">
                        <span className="truncate">{person.displayName}</span>
                      </span>
                      <span className="flex items-center gap-1 font-body text-body-sm text-on-surface-variant">
                <span className="truncate">@{person.handle}</span>
                {person.isVerified && <VerifiedBadge />}
              </span>
                    </span>
                    {busyId === person.id && <Icon name="progress_activity" className="animate-spin text-[18px]" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  );
}
