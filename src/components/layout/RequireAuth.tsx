import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { LoadingCard, StatusCard } from '../ui/StatusCard';

/** Pages inside this route need a logged-in user with a loaded profile. */
export function RequireAuth({ loginPath = '/login' }: { loginPath?: string }) {
  const { user, loading, profileError, reloadProfile } = useAuth();
  const location = useLocation();

  if (loading) return <LoadingCard />;
  if (!user) {
    return <Navigate to={`${loginPath}?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`} replace />;
  }
  if (profileError) {
    return (
      <StatusCard
        icon="cloud_off"
        title="Your profile didn’t load."
        text="Check your connection, then try again."
        action={
          <button type="button" onClick={() => void reloadProfile()} className="btn-secondary px-md py-2">
            Try again
          </button>
        }
      />
    );
  }
  return <Outlet />;
}
