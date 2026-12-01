import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { fetchMessagePrivacy, updateMessagePrivacy } from '../../services/messages';
import type { MessagePrivacy } from '../../types/models';

const OPTIONS: { value: MessagePrivacy; label: string; hint: string }[] = [
  { value: 'everyone', label: 'Everyone', hint: 'Anyone on realfeed can start a chat with you.' },
  { value: 'following', label: 'People I follow', hint: 'Only people you follow can start a chat.' },
  { value: 'nobody', label: 'Nobody', hint: 'No new chats. Existing ones keep working.' },
];

export function MessagesPrivacyCard() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [value, setValue] = useState<MessagePrivacy | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (!user) return;
    fetchMessagePrivacy(user.id)
      .then(setValue)
      .catch(() => setUnavailable(true));
  }, [user]);

  async function choose(next: MessagePrivacy) {
    if (!user || next === value) return;
    const previous = value;
    setValue(next);
    try {
      await updateMessagePrivacy(user.id, next);
      toast('Message settings saved');
    } catch (failure) {
      setValue(previous);
      toast(errorMessage(failure, 'That didn’t save. Try again.'));
    }
  }

  return (
    <section aria-labelledby="messages-privacy-heading" className="card-section">
      <div>
        <h2 id="messages-privacy-heading" className="font-title text-title-lg text-on-surface">
          Messages
        </h2>
        <p className="font-body text-body-sm text-on-surface-variant">Who can start a chat with you. Blocked people can never message you.</p>
      </div>
      {unavailable ? (
        <p className="font-body text-body-md text-on-surface-variant">Messages aren’t switched on yet.</p>
      ) : (
        <div role="radiogroup" aria-labelledby="messages-privacy-heading" className="flex flex-col gap-xs">
          {OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={value === option.value}
              disabled={value === null}
              onClick={() => choose(option.value)}
              className="flex items-start gap-sm rounded border border-outline-variant px-md py-sm text-left transition-colors duration-state-change hover:bg-surface-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary aria-checked:border-primary"
            >
              <span aria-hidden="true" className={`mt-1 h-4 w-4 shrink-0 rounded-full border-2 ${value === option.value ? 'border-primary bg-primary shadow-[inset_0_0_0_3px_rgb(var(--c-surface))]' : 'border-outline'}`} />
              <span>
                <span className="block font-label text-label-lg text-on-surface">{option.label}</span>
                <span className="block font-body text-body-sm text-on-surface-variant">{option.hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
