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

/**
 * Native <dialog>: focus trap, Esc to close and an accessible backdrop come built in.
 * On phones it is an iOS-style sheet: it slides up from the bottom and has a grab handle.
 */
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
      className={`mx-0 mb-0 mt-auto max-h-[92dvh] w-full max-w-full overflow-y-auto rounded-t-[14px] border-0 bg-surface p-0 text-on-surface shadow-xl open:animate-sheet-in sm:m-auto sm:max-h-[90vh] sm:w-[calc(100%-2rem)] sm:rounded-xl sm:border sm:border-outline-variant sm:open:animate-surface-in ${
        size === 'md' ? 'sm:max-w-md' : 'sm:max-w-lg'
      }`}
    >
      <div aria-hidden="true" className="flex justify-center pt-2 sm:hidden">
        <span className="h-[5px] w-9 rounded-full bg-outline" />
      </div>
      <div className="flex flex-col gap-md px-lg pb-lg pt-3 sm:pt-lg" style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom, 0px))' }}>
        <div className="flex items-center justify-between gap-md">
          <h2 id={titleId} className="font-headline text-title-lg sm:text-headline-md">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={locked}
            aria-label="Close"
            className="icon-btn h-8 w-8 shrink-0 bg-surface-secondary text-on-surface sm:h-10 sm:w-10 sm:bg-transparent sm:text-on-surface-variant"
          >
            <Icon name="close" className="text-[17px] sm:text-[20px]" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
