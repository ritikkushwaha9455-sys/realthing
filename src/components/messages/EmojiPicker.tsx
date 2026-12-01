import { useEffect, useRef } from 'react';

const EMOJIS = ['😀', '😂', '🥹', '😍', '🥰', '😎', '🤔', '😅', '😭', '😡', '👍', '👎', '🙏', '👏', '🔥', '❤️', '💯', '🎉', '✨', '🙌', '😴', '🤝', '👀', '🫶'];

/** A small emoji grid. The phone/computer emoji keyboard works in the message box too. */
export function EmojiPicker({ onPick, onClose }: { onPick: (emoji: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector('button')?.focus();
    const onPointer = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    const id = window.setTimeout(() => document.addEventListener('pointerdown', onPointer), 0);
    document.addEventListener('keydown', onKey, true);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [onClose]);

  return (
    <div ref={ref} role="dialog" aria-label="Pick an emoji" className="absolute bottom-full left-0 z-30 mb-2 grid w-64 grid-cols-6 gap-1 rounded-md border border-outline-variant bg-surface p-sm shadow-lg">
      {EMOJIS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          onClick={() => onPick(emoji)}
          aria-label={`Insert ${emoji}`}
          className="flex h-9 w-9 items-center justify-center rounded-sm text-[20px] hover:bg-surface-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}
