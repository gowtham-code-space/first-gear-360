import { Navigate, Outlet } from 'react-router-dom';
import { ROUTES } from '../constants/routes.js';
import { useAuth } from '../hooks/useAuth.js';

export function RoleRoute({ allowedRoles = [] }) {
  const { hasRole } = useAuth();

  if (!hasRole(...allowedRoles)) {
    return <Navigate to={ROUTES.UNAUTHORIZED} replace />;
  }

  return <Outlet />;
}
