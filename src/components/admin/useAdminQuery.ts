import { useEffect, useRef, useState } from 'react';
import { adminErrorText } from '../../services/admin';

export interface AdminQuery<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

/** Loads admin data; keeps the last good result on screen while it refreshes. */
export function useAdminQuery<T>(load: () => Promise<T>, deps: unknown[]): AdminQuery<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  const loader = useRef(load);
  loader.current = load;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    loader
      .current()
      .then((result) => {
        if (!active) return;
        setData(result);
        setLoading(false);
      })
      .catch((problem) => {
        console.error('Admin data failed to load', problem);
        if (!active) return;
        setError(adminErrorText(problem));
        setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);

  return { data, error, loading, reload: () => setNonce((value) => value + 1) };
}
