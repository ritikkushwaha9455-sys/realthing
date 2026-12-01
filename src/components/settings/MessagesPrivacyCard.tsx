import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { errorMessage } from '../../lib/errors';
import { fetchMessageSettings, updateMessageSettings, type MessageSettings } from '../../services/messages';
import type { MessagePrivacy } from '../../types/models';
import { Toggle } from '../ui/Toggle';

const OPTIONS: { value: MessagePrivacy; label: string; hint: string }[] = [
  { value: 'everyone', label: 'Everyone', hint: 'Anyone on realfeed can start a chat with you.' },
  { value: 'following', label: 'People I follow', hint: 'Only people you follow can start a chat.' },
  { value: 'nobody', label: 'Nobody', hint: 'No new chats. Existing ones keep working.' },
];

export function MessagesPrivacyCard() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [settings, setSettings] = useState<MessageSettings | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (!user) return;
    fetchMessageSettings(user.id)
      .then(setSettings)
      .catch(() => setUnavailable(true));
  }, [user]);

  async function save(changes: Partial<MessageSettings>) {
    if (!user || !settings) return;
    const previous = settings;
    setSettings({ ...settings, ...changes });
    try {
      await updateMessageSettings(user.id, changes);
      toast('Message settings saved');
    } catch (failure) {
      setSettings(previous);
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
        <>
          <div role="radiogroup" aria-labelledby="messages-privacy-heading" className="flex flex-col gap-xs">
            {OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={settings?.privacy === option.value}
                disabled={!settings}
                onClick={() => settings?.privacy !== option.value && save({ privacy: option.value })}
                className="flex items-start gap-sm rounded border border-outline-variant px-md py-sm text-left transition-colors duration-state-change hover:bg-surface-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary aria-checked:border-primary"
              >
                <span aria-hidden="true" className={`mt-1 h-4 w-4 shrink-0 rounded-full border-2 ${settings?.privacy === option.value ? 'border-primary bg-primary shadow-[inset_0_0_0_3px_rgb(var(--c-surface))]' : 'border-outline'}`} />
                <span>
                  <span className="block font-label text-label-lg text-on-surface">{option.label}</span>
                  <span className="block font-body text-body-sm text-on-surface-variant">{option.hint}</span>
                </span>
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between gap-md border-t border-outline-variant pt-md">
            <div>
              <p id="read-receipts-label" className="font-label text-label-lg text-on-surface">
                Read receipts
              </p>
              <p id="read-receipts-hint" className="font-body text-body-sm text-on-surface-variant">
                When this is off, people won’t see “Seen” after you open their messages.
              </p>
            </div>
            <Toggle
              checked={settings?.readReceipts ?? true}
              onChange={(value) => save({ readReceipts: value })}
              labelledBy="read-receipts-label"
              describedBy="read-receipts-hint"
              disabled={!settings}
            />
          </div>
        </>
      )}
    </section>
  );
}
