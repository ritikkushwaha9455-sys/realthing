import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Prevent closing (e.g. while an upload is running). */
  locked?: boolean;
  size?: 'md' | 'lg';
}

/** Native <dialog>: focus trap, Esc to close and an accessible backdrop come built in. */
export function Modal({ open, onClose, title, children, locked = false, size = 'lg' }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!locked) onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current && !locked) onClose();
      }}
      className={`m-auto max-h-[90vh] w-[calc(100%-2rem)] ${
        size === 'md' ? 'max-w-md' : 'max-w-lg'
      } overflow-y-auto rounded-xl border border-outline-variant bg-surface p-0 text-on-surface shadow-xl open:animate-surface-in`}
    >
      <div className="flex flex-col gap-md p-lg">
        <div className="flex items-center justify-between gap-md">
          <h2 id={titleId} className="font-headline text-headline-md">
            {title}
          </h2>
          <button type="button" onClick={onClose} disabled={locked} aria-label="Close" className="icon-btn h-8 w-8">
            <Icon name="close" className="text-[20px]" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
