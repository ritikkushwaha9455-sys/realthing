import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

/** Returns the signed-in user's id, or sends them to log in and returns null. */
export function useRequireUser() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  return useCallback((): string | null => {
    if (user) return user.id;
    navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
    return null;
  }, [user, navigate, location.pathname, location.search]);
}
