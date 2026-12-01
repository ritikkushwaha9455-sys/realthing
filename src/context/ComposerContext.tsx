import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Composer } from '../components/posts/Composer';
import { useRequireUser } from '../hooks/useRequireUser';
import type { Post } from '../types/models';

type Listener = (post: Post) => void;

interface ComposerContextValue {
  openComposer: () => void;
  /** Subscribe to newly created posts. Returns an unsubscribe function. */
  onPostCreated: (listener: Listener) => () => void;
}

const ComposerContext = createContext<ComposerContextValue | null>(null);

export function ComposerProvider({ children }: { children: ReactNode }) {
  const requireUser = useRequireUser();
  const [open, setOpen] = useState(false);
  const listeners = useRef(new Set<Listener>());

  const openComposer = useCallback(() => {
    if (requireUser()) setOpen(true);
  }, [requireUser]);

  const onPostCreated = useCallback((listener: Listener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  const handleCreated = useCallback((post: Post) => {
    listeners.current.forEach((listener) => listener(post));
  }, []);

  const value = useMemo(() => ({ openComposer, onPostCreated }), [openComposer, onPostCreated]);

  return (
    <ComposerContext.Provider value={value}>
      {children}
      <Composer open={open} onClose={() => setOpen(false)} onCreated={handleCreated} />
    </ComposerContext.Provider>
  );
}

export function useComposer() {
  const context = useContext(ComposerContext);
  if (!context) throw new Error('useComposer must be used inside <ComposerProvider>');
  return context;
}
