import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { getUserRoleConfig } from './constants/roles.js';
import { ROUTES } from './constants/routes.js';
import { AuthProvider } from './context/AuthContext.jsx';
import { useAuth } from './hooks/useAuth.js';
import { fields } from './model.js';
import { AuthCallbackPage } from './pages/AuthCallbackPage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { SignupPage } from './pages/SignupPage.jsx';
import { UnauthorizedPage } from './pages/UnauthorizedPage.jsx';
import { ProtectedRoute } from './routes/ProtectedRoute.jsx';
import { PublicRoute } from './routes/PublicRoute.jsx';
import School from './School.jsx';
import LearnerPortal from './feature/learner/LearnerPortal.jsx';

const validModules = Object.keys(fields).concat('Reports');

function normalizeModule(rawModule) {
  if (!rawModule) return 'Dashboard';
  const target = rawModule.toLowerCase();
  return validModules.find((name) => name.toLowerCase() === target) || 'Dashboard';
}

function RoleRedirect() {
  const { user } = useAuth();
  const { module } = useParams();
  const roleConfig = getUserRoleConfig(user);
  if (!roleConfig) {
    return <Navigate to={ROUTES.UNAUTHORIZED} replace />;
  }
  return <Navigate to={`/${roleConfig.slug}/${normalizeModule(module)}`} replace />;
}

function RoleWorkspace() {
  const { user } = useAuth();
  return getUserRoleConfig(user)?.code === 'learner' ? <LearnerPortal key={user.id} /> : <School />;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<PublicRoute />}>
            <Route path={ROUTES.LOGIN} element={<LoginPage />} />
            <Route path={ROUTES.SIGNUP} element={<SignupPage />} />
          </Route>
          <Route path={ROUTES.AUTH_CALLBACK} element={<AuthCallbackPage />} />
          <Route path={ROUTES.UNAUTHORIZED} element={<UnauthorizedPage />} />
          <Route element={<ProtectedRoute />}>
            <Route path="/:roleSlug/:module?" element={<RoleWorkspace />} />
            <Route path="/:module?" element={<RoleRedirect />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
