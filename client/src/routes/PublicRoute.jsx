import { Navigate, Outlet } from 'react-router-dom';
import { LoadingState } from '../components/feedback/LoadingState.jsx';
import { getRoleHomePath } from '../constants/roles.js';
import { useAuth } from '../hooks/useAuth.js';

export function PublicRoute() {
  const { user, isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <LoadingState label="Checking session..." />
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to={getRoleHomePath(user)} replace />;
  }

  return <Outlet />;
}
