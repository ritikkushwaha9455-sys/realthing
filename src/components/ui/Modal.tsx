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
      className={`mx-0 mb-0 mt-auto max-h-[92dvh] w-full max-w-full overflow-y-auto rounded-t-2xl border border-b-0 border-outline-variant bg-surface p-0 text-on-surface shadow-xl open:animate-surface-in sm:m-auto sm:max-h-[90vh] sm:w-[calc(100%-2rem)] sm:rounded-xl sm:border-b ${
        size === 'md' ? 'sm:max-w-md' : 'sm:max-w-lg'
      }`}
    >
      <div className="flex flex-col gap-md p-lg" style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom, 0px))' }}>
        <div className="flex items-center justify-between gap-md">
          <h2 id={titleId} className="font-headline text-headline-md">
            {title}
          </h2>
          <button type="button" onClick={onClose} disabled={locked} aria-label="Close" className="icon-btn h-10 w-10 shrink-0">
            <Icon name="close" className="text-[20px]" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
